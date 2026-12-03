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
      m = poll(ctx, ctx.owner, %{"options" => 3, "multiple" => true, "duration" => 3600})
      assert %{"options" => 3, "multiple" => true, "ends_at" => ends, "ended_at" => nil} = m.poll
      {:ok, at, _} = DateTime.from_iso8601(ends)
      assert_in_delta DateTime.diff(at, DateTime.utc_now()), 3600, 5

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

    test "a poll whose time is up takes no votes", ctx do
      m = poll(ctx, ctx.owner, %{"options" => 2, "duration" => 3600})
      past = DateTime.utc_now() |> DateTime.add(-1, :second) |> DateTime.to_iso8601()
      poll = Map.put(m.poll, "ends_at", past)
      Repo.update_all(from(x in Messaging.Message, where: x.id == ^m.id), set: [poll: poll])
      assert {:error, :poll_ended} = Messaging.vote(ctx.member, m.id, [0])
    end
  end

  describe "in conversations" do
    setup ctx do
      for {u, name} <- [{ctx.owner, "owner"}, {ctx.member, "member"}],
          do: {:ok, _} = Social.set_username(u, name)

      {:ok, :requested} = Social.request_friend(ctx.owner, "member")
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
  end
end
