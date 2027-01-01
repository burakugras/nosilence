# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.PollsTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Events, Messaging, Polls, Repo, Social}

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    :ok = join_fixture(owner, fixture.community, other)
    Map.merge(fixture, %{owner: owner, member: member, other: other})
  end

  # `iso` is `seconds` after a moment between `before` and now: a slow machine
  # cannot make it fail (ADR 0147). Stored times drop the fraction of a second.
  defp assert_between(iso, before, seconds) do
    {:ok, at, _} = DateTime.from_iso8601(iso)
    from = before |> DateTime.add(seconds) |> DateTime.truncate(:second)
    to = DateTime.utc_now() |> DateTime.add(seconds)
    assert DateTime.compare(at, from) != :lt and DateTime.compare(at, to) != :gt
    at
  end

  defp poll(ctx, by, poll) do
    {:ok, m} = send_text(by, ctx.text_channel.id, "Saturday or Sunday?", %{"poll" => poll})
    m
  end

  defp votes(user, ctx, m) do
    {:ok, page} = Messaging.list_messages(user, ctx.text_channel.id)
    page.poll_votes[m.id]
  end

  describe "making a poll" do
    test "keeps only its option count, kind and end", ctx do
      before = DateTime.utc_now()
      m = poll(ctx, ctx.owner, %{"options" => 3, "multiple" => true, "duration" => 3600})
      assert %{"options" => 3, "multiple" => true, "ends_at" => ends, "ended_at" => nil} = m.poll
      assert_between(ends, before, 3600)

      assert %{counts: [0, 0, 0], voters: 0, mine: []} = votes(ctx.member, ctx, m)
      assert %{poll: %{"options" => 3}, poll_votes: nil} = Messaging.to_payload(m)
    end

    test "refuses a wrong option count or duration", ctx do
      for bad <- [
            %{"options" => 1},
            %{"options" => 11},
            %{"options" => 2, "duration" => 60},
            %{"options" => 2, "multiple" => "yes"},
            "poll"
          ] do
        assert {:error, {:invalid, "poll"}} =
                 send_text(ctx.owner, ctx.text_channel.id, "q", %{"poll" => bad})
      end
    end

    test "a poll cannot be edited", ctx do
      m = poll(ctx, ctx.owner, %{"options" => 2})
      assert {:error, {:invalid, "poll"}} = edit_text(ctx.owner, m.id, "changed")
    end
  end

  describe "voting" do
    test "one choice, changed and taken back; everyone is told", ctx do
      m = poll(ctx, ctx.owner, %{"options" => 2})
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))
      member_id = ctx.member.id

      assert :ok = Messaging.vote(ctx.member, m.id, [0])

      assert_receive %Phoenix.Socket.Broadcast{
        event: "poll_changed",
        payload: %{counts: [1, 0], voters: 1, user_id: ^member_id, choices: [0]}
      }

      assert :ok = Messaging.vote(ctx.other, m.id, [0])
      assert :ok = Messaging.vote(ctx.member, m.id, [1])
      assert %{counts: [1, 1], voters: 2, mine: [1]} = votes(ctx.member, ctx, m)
      assert %{mine: []} = votes(ctx.owner, ctx, m)

      assert {:error, {:invalid, "choices"}} = Messaging.vote(ctx.member, m.id, [0, 1])
      assert {:error, {:invalid, "choices"}} = Messaging.vote(ctx.member, m.id, [2])
      assert {:error, {:invalid, "choices"}} = Messaging.vote(ctx.member, m.id, "0")

      assert :ok = Messaging.vote(ctx.member, m.id, [])
      assert %{counts: [1, 0], voters: 1, mine: []} = votes(ctx.member, ctx, m)

      assert {:ok, %{names: ["Other"], total: 1}} = Messaging.poll_voters(ctx.owner, m.id, "0")
    end

    test "several choices when the poll allows them", ctx do
      m = poll(ctx, ctx.owner, %{"options" => 3, "multiple" => true})
      assert :ok = Messaging.vote(ctx.member, m.id, [2, 0, 2])
      assert :ok = Messaging.vote(ctx.other, m.id, [0])
      assert %{counts: [2, 0, 1], voters: 2, mine: [0, 2]} = votes(ctx.member, ctx, m)
    end

    test "not on a message without a poll, nor by someone outside", ctx do
      {:ok, plain} = send_text(ctx.owner, ctx.text_channel.id, "hello")
      assert {:error, {:invalid, "poll"}} = Messaging.vote(ctx.member, plain.id, [0])

      m = poll(ctx, ctx.owner, %{"options" => 2})
      assert {:error, _} = Messaging.vote(confirmed_user_fixture(), m.id, [0])
    end

    test "deleting the message deletes its votes", ctx do
      m = poll(ctx, ctx.owner, %{"options" => 2})
      :ok = Messaging.vote(ctx.member, m.id, [1])
      :ok = Messaging.delete_message(ctx.owner, m.id)
      assert Repo.aggregate(Polls.ChannelVote, :count) == 0
    end
  end

  describe "ending" do
    test "the author or a moderator ends it early; then no one votes", ctx do
      m = poll(ctx, ctx.member, %{"options" => 2, "duration" => 86_400})
      assert {:error, :forbidden} = Messaging.end_poll(ctx.other, m.id)

      moderator = confirmed_user_fixture()
      :ok = join_fixture(ctx.owner, ctx.community, moderator)
      :ok = Communities.set_role(ctx.owner, ctx.community.id, moderator.id, "moderator")

      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))
      assert :ok = Messaging.end_poll(moderator, m.id)
      assert_receive %Phoenix.Socket.Broadcast{event: "poll_changed", payload: %{ended_at: at}}
      assert is_binary(at)

      assert {:error, :poll_ended} = Messaging.vote(ctx.other, m.id, [0])
      assert {:error, :poll_ended} = Messaging.end_poll(ctx.member, m.id)
      assert {:ok, page} = Messaging.list_messages(ctx.owner, ctx.text_channel.id)
      assert [%{poll: %{"ended_at" => ^at}}] = page.messages
    end

    test "a vote that arrives while the poll is being ended is too late (ADR 0205)", ctx do
      m = poll(ctx, ctx.owner, %{"options" => 2})
      :ok = Messaging.end_poll(ctx.owner, m.id)
      # `m` still shows it open, as the request read it.
      assert {:error, :poll_ended} = Nosilence.Polls.vote(:channel, m, ctx.member.id, [0])
      assert {:error, :poll_ended} = Nosilence.Polls.finish(m)
    end

    test "a poll whose time is up takes no votes", ctx do
      m = poll(ctx, ctx.owner, %{"options" => 2, "duration" => 3600})
      past = DateTime.utc_now() |> DateTime.add(-1, :second) |> DateTime.to_iso8601()
      poll = Map.put(m.poll, "ends_at", past)
      Repo.update_all(from(x in Messaging.Message, where: x.id == ^m.id), set: [poll: poll])
      assert {:error, :poll_ended} = Messaging.vote(ctx.member, m.id, [0])
    end
  end

  describe "group posts (ADR 0118)" do
    defp group(ctx, size, starts_at \\ nil) do
      {:ok, m} =
        send_text(ctx.owner, ctx.text_channel.id, "Stardew Valley", %{
          "poll" => %{"kind" => "lfg", "size" => size, "starts_at" => starts_at}
        })

      m
    end

    test "someone who leaves the community gives up their place (ADR 0205)", ctx do
      m = group(ctx, 2)
      :ok = Messaging.vote(ctx.member, m.id, [0])
      c = ctx.text_channel.community_id
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(c))
      :ok = Nosilence.Communities.leave_community(ctx.member, c)
      assert_receive %Phoenix.Socket.Broadcast{event: "poll_changed", payload: %{joined: []}}
    end

    test "keep their size, start and an end two hours later", ctx do
      before = DateTime.utc_now()
      m = group(ctx, 4)

      assert %{"kind" => "lfg", "size" => 4, "options" => 1, "starts_at" => starts} = m.poll
      at = assert_between(starts, before, 0)
      {:ok, ends, _} = DateTime.from_iso8601(m.poll["ends_at"])
      assert DateTime.diff(ends, at) == 7200

      later = DateTime.utc_now() |> DateTime.add(3600)
      assert %{"starts_at" => s} = group(ctx, 2, DateTime.to_iso8601(later)).poll
      {:ok, s, _} = DateTime.from_iso8601(s)
      # The asked start is kept (less its fraction of a second).
      assert DateTime.diff(later, s, :millisecond) in 0..999

      for bad <- [
            %{"kind" => "lfg", "size" => 1},
            %{"kind" => "lfg", "size" => 11},
            %{"kind" => "lfg", "size" => 3, "starts_at" => "soon"},
            %{"kind" => "lfg", "size" => 3, "starts_at" => "2020-01-01T00:00:00Z"},
            %{
              "kind" => "lfg",
              "size" => 3,
              "starts_at" =>
                DateTime.utc_now() |> DateTime.add(8 * 86_400) |> DateTime.to_iso8601()
            }
          ] do
        assert {:error, {:invalid, "poll"}} =
                 send_text(ctx.owner, ctx.text_channel.id, "g", %{"poll" => bad})
      end
    end

    test "people join up to the size, the author is in it; leaving frees a place", ctx do
      m = group(ctx, 2)
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))

      assert {:error, {:invalid, "choices"}} = Messaging.vote(ctx.owner, m.id, [0])
      assert :ok = Messaging.vote(ctx.member, m.id, [0])
      member_id = ctx.member.id
      assert_receive %{event: "poll_changed", payload: %{joined: [^member_id], counts: [1]}}

      assert {:error, :group_full} = Messaging.vote(ctx.other, m.id, [0])
      assert %{joined: [^member_id]} = votes(ctx.owner, ctx, m)

      assert :ok = Messaging.vote(ctx.member, m.id, [])
      assert :ok = Messaging.vote(ctx.other, m.id, [0])
      other_id = ctx.other.id
      assert %{joined: [^other_id], mine: [0]} = votes(ctx.other, ctx, m)
    end

    test "many joining at once never pass the size", ctx do
      m = group(ctx, 2)

      results =
        [ctx.member, ctx.other]
        |> Task.async_stream(&Messaging.vote(&1, m.id, [0]))
        |> Enum.map(fn {:ok, r} -> r end)

      assert Enum.sort(results) == Enum.sort([:ok, {:error, :group_full}])
    end
  end

  describe "in conversations" do
    setup ctx do
      username_fixture(ctx.owner, "owner")
      member = username_fixture(ctx.member, "member")
      {:ok, :requested} = Social.request_friend(ctx.owner, member)
      :ok = Social.accept_friend(ctx.member, ctx.owner.id)
      {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)
      %{conversation: c}
    end

    test "members vote; only the author ends it", ctx do
      {:ok, m} = send_dm(ctx.owner, ctx.conversation.id, "Tea?", %{"poll" => %{"options" => 2}})
      assert :ok = Social.vote(ctx.member, m.id, [1])
      assert {:error, :not_found} = Social.vote(ctx.other, m.id, [1])

      {:ok, page} = Social.list_messages(ctx.owner, ctx.conversation.id)
      assert %{counts: [0, 1], voters: 1, mine: []} = page.poll_votes[m.id]
      assert {:ok, %{names: ["Member"]}} = Social.poll_voters(ctx.owner, m.id, "1")

      assert {:error, :forbidden} = Social.end_poll(ctx.member, m.id)
      assert :ok = Social.end_poll(ctx.owner, m.id)
      assert {:error, :poll_ended} = Social.vote(ctx.member, m.id, [0])
      assert {:error, {:invalid, "poll"}} = edit_dm(ctx.owner, m.id, "Coffee?")
    end

    test "no group posts in a direct conversation (ADR 0118)", ctx do
      assert {:error, {:invalid, "poll"}} =
               send_dm(ctx.owner, ctx.conversation.id, "Celeste", %{
                 "poll" => %{"kind" => "lfg", "size" => 2}
               })
    end
  end
end
