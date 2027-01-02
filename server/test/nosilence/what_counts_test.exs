# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.WhatCountsTest do
  @moduledoc """
  What is counted as new, and where the next page of a list starts (ADR 0214):
  nothing from before someone was there, nothing twice, and no page that
  cannot be reached because a row went.
  """
  use NosilenceWeb.ConnCase, async: false

  import Ecto.Query
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Inbox, Messaging, PageMark, Reminders, Repo, Retention, Saved, Social, Threads}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.ConversationMessage

  setup do
    NosilenceWeb.World.without_limits()

    [owner, member, other, late] =
      for name <- ~w(Owner Member Other Late),
          do: confirmed_user_fixture(%{"display_name" => name})

    f = community_fixture(owner, "Club")
    for u <- [member, other], do: :ok = join_fixture(owner, f.community, u)

    %{
      owner: owner,
      member: member,
      other: other,
      late: late,
      community: f.community,
      ch: f.text_channel.id
    }
  end

  defp say(by, ch, text, params \\ %{}) do
    {:ok, m} = send_text(by, ch, text, params)
    m
  end

  defp ago(schema, seconds) do
    at = DateTime.add(DateTime.utc_now(), -seconds)

    at =
      if schema == Message or schema == ConversationMessage,
        do: at,
        else: DateTime.truncate(at, :second)

    Repo.update_all(schema, set: [inserted_at: at])
  end

  defp befriend(a, b) do
    {:ok, :requested} = Social.request_friend(a, {:id, b.id})
    :ok = Social.accept_friend(b, a.id)
  end

  describe "someone who joins" do
    test "starts caught up: what was written before is not news", ctx do
      for i <- 1..3, do: say(ctx.owner, ctx.ch, "all #{i}", %{"mention" => "everyone"})
      ago(Nosilence.Communities.Membership, 120)
      ago(Message, 60)
      :ok = join_fixture(ctx.owner, ctx.community, ctx.late)

      assert Messaging.unread_counts(ctx.late, [ctx.ch]) == %{ctx.ch => 0}
      assert Messaging.mention_counts(ctx.late, [ctx.ch]) == %{ctx.ch => 0}
      assert Inbox.new_count(ctx.late) == 0
      assert {:ok, %{items: []}} = Inbox.list(ctx.late)
      # It is all there to read.
      assert {:ok, %{messages: [_, _, _]}} = Messaging.list_messages(ctx.late, ctx.ch)

      say(ctx.owner, ctx.ch, "welcome", %{"mention" => "everyone"})
      assert Messaging.unread_counts(ctx.late, [ctx.ch]) == %{ctx.ch => 1}
      assert Messaging.mention_counts(ctx.late, [ctx.ch]) == %{ctx.ch => 1}
      assert Inbox.new_count(ctx.late) == 1
      # Nothing changes for those who were here.
      assert Messaging.unread_counts(ctx.member, [ctx.ch]) == %{ctx.ch => 4}
      assert Inbox.new_count(ctx.member) == 4
    end

    test "again, is caught up with what was written meanwhile", ctx do
      seen = say(ctx.owner, ctx.ch, "one")
      :ok = Messaging.mark_read(ctx.member, ctx.ch, seen.id)
      :ok = Nosilence.Communities.leave_community(ctx.member, ctx.community.id)
      for i <- 1..3, do: say(ctx.owner, ctx.ch, "meanwhile #{i}")
      :ok = join_fixture(ctx.owner, ctx.community, ctx.member)
      assert Messaging.unread_counts(ctx.member, [ctx.ch]) == %{ctx.ch => 0}
    end

    test "a group did not miss the calls from before", ctx do
      for u <- [ctx.member, ctx.other, ctx.late], do: befriend(ctx.owner, u)
      {:ok, g} = Social.create_group(ctx.owner, [ctx.member.id, ctx.other.id], "G")

      call = fn ->
        {:ok, _} = Social.record_call(g.id, ctx.owner.id, 60, false, [ctx.owner.id])
      end

      call.()
      ago(ConversationMessage, 60)
      :ok = Social.add_members(ctx.owner, g.id, [ctx.late.id])
      assert {:ok, %{items: []}} = Inbox.list(ctx.late, %{"kind" => "calls"})
      assert Inbox.new_count(ctx.late) == 0

      call.()
      assert {:ok, %{items: [%{kind: "call"}]}} = Inbox.list(ctx.late, %{"kind" => "calls"})
    end
  end

  test "following a thread again counts from now on", ctx do
    root = say(ctx.owner, ctx.ch, "root")
    reply = &say(ctx.other, ctx.ch, &1, %{"thread" => root.id})
    unread = fn -> Threads.summaries(ctx.member.id, [root.id])[root.id].unread end

    :ok = Threads.set_following(ctx.member.id, root, true)
    reply.("one")
    # Once more while following: nothing is read by it.
    :ok = Threads.set_following(ctx.member.id, root, true)
    assert unread.() == 1
    :ok = Threads.set_following(ctx.member.id, root, false)
    for i <- 1..3, do: reply.("meanwhile #{i}")
    :ok = Threads.set_following(ctx.member.id, root, true)
    assert unread.() == 0
    reply.("now")
    assert unread.() == 1
  end

  test "an emptied message is nothing to read", ctx do
    root = say(ctx.owner, ctx.ch, "root")
    say(ctx.other, ctx.ch, "reply", %{"thread" => root.id})
    assert Messaging.unread_counts(ctx.member, [ctx.ch]) == %{ctx.ch => 1}
    :ok = Messaging.delete_message(ctx.owner, root.id)
    assert Messaging.unread_counts(ctx.member, [ctx.ch]) == %{ctx.ch => 0}
  end

  test "someone blocked who joins a group post is no news", ctx do
    post = say(ctx.owner, ctx.ch, "anyone?", %{"poll" => %{"kind" => "lfg", "size" => 4}})
    :ok = Social.block(ctx.owner, ctx.other.id)
    Messaging.vote(ctx.other, post.id, [0])
    assert Inbox.new_count(ctx.owner) == 0
    assert {:ok, %{items: []}} = Inbox.list(ctx.owner)

    # With someone else: that one is named, and every place taken counts.
    Messaging.vote(ctx.member, post.id, [0])
    assert Inbox.new_count(ctx.owner) == 1
    assert {:ok, %{items: [%{group: group}]}} = Inbox.list(ctx.owner)
    assert %{count: 3, joined: [%{display_name: "Member"}]} = group
  end

  test "reminders go once the inbox no longer shows them", ctx do
    m = say(ctx.owner, ctx.ch, "x")
    at = DateTime.utc_now() |> DateTime.add(60) |> DateTime.to_iso8601()
    :ok = Reminders.set(ctx.member, "channel", m.id, at)
    assert Retention.run().reminders == 0

    fired = &DateTime.add(DateTime.utc_now(), -&1, :day)
    Repo.update_all(Reminders.Entry, set: [fired_at: fired.(29)])
    assert Retention.run().reminders == 0
    Repo.update_all(Reminders.Entry, set: [fired_at: fired.(31)])
    assert Retention.run().reminders == 1
  end

  describe "the next page is there though the last row went" do
    setup ctx do
      for i <- 1..60, do: say(ctx.owner, ctx.ch, "m#{i}", %{"mentions" => [ctx.member.id]})
      :ok
    end

    test "of the saved messages", ctx do
      for m <- Repo.all(from m in Message, order_by: m.seq),
          do: :ok = Saved.set(ctx.member, "channel", m.id, true)

      {:ok, first} = Saved.list(ctx.member)
      %{message: last} = List.last(first.saved)
      :ok = Saved.set(ctx.member, "channel", last.id, false)
      assert {:ok, %{saved: rest, next: nil}} = Saved.list(ctx.member, first.next)
      assert length(rest) == 60 - length(first.saved)
      assert {:error, {:invalid, "before"}} = Saved.list(ctx.member, last.id)
    end

    test "of the inbox", ctx do
      {:ok, first} = Inbox.list(ctx.member)
      :ok = Messaging.delete_message(ctx.owner, List.last(first.items).message.id)
      assert {:ok, second} = Inbox.list(ctx.member, %{"before" => first.next})
      assert {:ok, third} = Inbox.list(ctx.member, %{"before" => second.next})
      shown = for p <- [first, second, third], i <- p.items, do: i.message.id
      assert length(Enum.uniq(shown)) == 60
    end

    test "of a search", ctx do
      search =
        &Nosilence.Search.in_community(ctx.member, ctx.community.id, "in:#general", %{}, &1)

      {:ok, first} = search.(nil)
      assert first.has_more
      :ok = Messaging.delete_message(ctx.owner, List.last(first.messages).id)
      {:ok, second} = search.(first.next)
      assert MapSet.disjoint?(ids(first), ids(second))
      assert second.messages != []
    end

    test "of a channel's history, by its place", ctx do
      {:ok, latest} = Messaging.list_messages(ctx.member, ctx.ch)
      oldest = hd(latest.messages)
      :ok = Messaging.delete_message(ctx.owner, oldest.id)
      older = Messaging.list_messages(ctx.member, ctx.ch, %{"before" => "#{oldest.seq}"})
      assert {:ok, %{messages: [_ | _] = older, has_more: false}} = older
      assert List.last(older).seq < oldest.seq

      assert {:ok, %{messages: [next | _]}} =
               Messaging.list_messages(ctx.member, ctx.ch, %{"after" => "#{oldest.seq}"})

      assert next.seq > oldest.seq

      for bad <- ["-1", "1e3", "99999999999999999999", "x", ["1"], %{}, 7],
          do:
            assert(
              {:error, {:invalid, "before"}} =
                Messaging.list_messages(ctx.member, ctx.ch, %{"before" => bad})
            )
    end
  end

  test "a mark is read back as it was, and nothing else is one" do
    at = ~U[2027-01-02 10:00:00.123456Z]
    id = Ecto.UUID.generate()
    assert PageMark.read(PageMark.new(at, id)) == {:ok, {at, id}}

    for bad <- [
          "",
          "_",
          id,
          "1_",
          "_#{id}",
          "x_#{id}",
          "9999999999999999999999_#{id}",
          nil,
          1,
          []
        ],
        do: assert(PageMark.read(bad) == :error)
  end

  defp ids(page), do: MapSet.new(page.messages, & &1.id)
end
