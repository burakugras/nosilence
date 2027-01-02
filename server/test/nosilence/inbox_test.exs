# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.InboxTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Events, Inbox, Messaging, NotificationSettings, Repo, Social}

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    fixture = community_fixture(owner, "Club")
    :ok = join_fixture(owner, fixture.community, member)
    :ok = join_fixture(owner, fixture.community, other)
    Map.merge(fixture, %{owner: owner, member: member, other: other})
  end

  defp texts(page), do: Enum.map(page.items, &{&1.kind, Base.decode64!(&1.message.ciphertext)})

  defp page(user, params \\ %{}) do
    {:ok, page} = Inbox.list(user, params)
    page
  end

  defp mark(m), do: Nosilence.PageMark.new(m.inserted_at, m.id)

  test "mentions, replies and everyone, newest first; nothing else", ctx do
    ch = ctx.text_channel.id
    {:ok, mine} = send_text(ctx.member, ch, "my question")
    # The user's own message naming themselves is not news.
    {:ok, _} = send_text(ctx.member, ch, "me", %{"mentions" => [ctx.member.id]})
    {:ok, _} = send_text(ctx.other, ch, "just talk")
    {:ok, _} = send_text(ctx.owner, ch, "hey member", %{"mentions" => [ctx.member.id]})
    {:ok, _} = send_text(ctx.other, ch, "an answer", %{"reply_to" => mine.id})
    {:ok, _} = send_text(ctx.owner, ch, "all of you", %{"mention" => "everyone"})

    all = page(ctx.member)

    assert texts(all) == [
             {"everyone", "all of you"},
             {"reply", "an answer"},
             {"mention", "hey member"}
           ]

    assert %{community_name: "Club", channel_name: "general", unread: true} = hd(all.items)
    assert %{message: %{reply_to: %{id: id}}} = Enum.at(all.items, 1)
    assert id == mine.id
    assert all.next == nil

    assert texts(page(ctx.member, %{"kind" => "mentions"})) == [
             {"everyone", "all of you"},
             {"mention", "hey member"}
           ]

    assert texts(page(ctx.member, %{"kind" => "replies"})) == [{"reply", "an answer"}]
    assert {:error, {:invalid, "kind"}} = Inbox.list(ctx.member, %{"kind" => "x"})

    # Older than an item: the next page.
    [_, second | _] = all.items

    assert texts(page(ctx.member, %{"before" => mark(second.message)})) == [
             {"mention", "hey member"}
           ]
  end

  test "read in the channel, an item is read; the unread filter leaves it out", ctx do
    ch = ctx.text_channel.id
    {:ok, first} = send_text(ctx.owner, ch, "first", %{"mentions" => [ctx.member.id]})
    _ = Messaging.mark_read(ctx.member, ch, first.id)
    {:ok, _} = send_text(ctx.owner, ch, "second", %{"mentions" => [ctx.member.id]})

    assert [%{unread: true}, %{unread: false}] = page(ctx.member).items
    assert texts(page(ctx.member, %{"unread" => "true"})) == [{"mention", "second"}]
  end

  test "everyone stays out of silenced channels; a name still comes; blocked people never", ctx do
    voice_chat = ctx.channel.id

    :ok = NotificationSettings.put(ctx.member, "channel", voice_chat, %{"level" => "none"})

    {:ok, _} = send_text(ctx.owner, voice_chat, "all", %{"mention" => "everyone"})
    {:ok, _} = send_text(ctx.owner, voice_chat, "you", %{"mentions" => [ctx.member.id]})
    assert texts(page(ctx.member)) == [{"mention", "you"}]

    :ok = Social.block(ctx.member, ctx.owner.id)
    assert page(ctx.member).items == []
  end

  test "the badge counts what came since the user last looked, on every device", ctx do
    ch = ctx.text_channel.id
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))

    {:ok, _} = send_text(ctx.owner, ch, "one", %{"mentions" => [ctx.member.id]})
    {:ok, _} = send_text(ctx.owner, ch, "two", %{"mention" => "here"})
    assert Inbox.new_count(ctx.member) == 2

    :ok = Inbox.mark_seen(ctx.member)
    assert_receive %Phoenix.Socket.Broadcast{event: "inbox_seen"}
    assert Inbox.new_count(ctx.member) == 0

    {:ok, _} = send_text(ctx.owner, ch, "three", %{"mentions" => [ctx.member.id]})
    assert Inbox.new_count(ctx.member) == 1
  end

  describe "group chats" do
    setup ctx do
      for {user, name} <- [{ctx.member, "member"}, {ctx.other, "other"}] do
        {:ok, _} = Social.set_username(user, "#{name}#{System.unique_integer([:positive])}")
        {:ok, :requested} = Social.request_friend(ctx.owner, Repo.reload!(user).username)
        :ok = Social.accept_friend(user, ctx.owner.id)
      end

      {:ok, group} = Social.create_group(ctx.owner, [ctx.member.id, ctx.other.id], "Weekend")
      %{group: group}
    end

    test "mentions and replies come in with the channels' items; direct chats never", ctx do
      g = ctx.group.id
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))

      {:ok, _} =
        send_text(ctx.owner, ctx.text_channel.id, "in club", %{"mentions" => [ctx.member.id]})

      {:ok, mine} = send_dm(ctx.member, g, "my plan")
      {:ok, hey} = send_dm(ctx.owner, g, "hey member", %{"mentions" => [ctx.member.id]})
      {:ok, _} = send_dm(ctx.owner, g, "just talk")
      {:ok, answer} = send_dm(ctx.other, g, "an answer", %{"reply_to" => mine.id})

      {:ok, direct} = Social.open_direct(ctx.owner, ctx.member.id)
      {:ok, _} = send_dm(ctx.owner, direct.id, "direct", %{"mentions" => [ctx.member.id]})

      assert_receive %Phoenix.Socket.Broadcast{event: "inbox_new", payload: %{message_id: id}}
      assert id == hey.id
      assert_receive %Phoenix.Socket.Broadcast{event: "inbox_new", payload: %{message_id: id}}
      assert id == answer.id
      refute_receive %Phoenix.Socket.Broadcast{event: "inbox_new"}

      all = page(ctx.member)

      assert texts(all) == [
               {"reply", "an answer"},
               {"mention", "hey member"},
               {"mention", "in club"}
             ]

      assert %{place: "group", conversation_id: ^g, conversation_name: "Weekend", unread: true} =
               hd(all.items)

      assert %{place: "channel"} = List.last(all.items)
      assert all.group_chats
      assert texts(page(ctx.member, %{"kind" => "replies"})) == [{"reply", "an answer"}]

      assert texts(page(ctx.member, %{"before" => mark(hey)})) == [{"mention", "in club"}]
      assert Inbox.new_count(ctx.member) == 3

      # Read in the group: read in the inbox too.
      :ok = Social.mark_read(ctx.member, g, answer.id)
      assert texts(page(ctx.member, %{"unread" => "true"})) == [{"mention", "in club"}]
    end

    test "calls the user was not in are missed calls, group chats setting or not", ctx do
      g = ctx.group.id
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
      member_id = ctx.member.id
      owner_id = ctx.owner.id

      # The owner and the other talked; the member was not in it.
      {:ok, talked} = Social.record_call(g, owner_id, 60, false, [owner_id, ctx.other.id])
      assert_receive %Phoenix.Socket.Broadcast{event: "inbox_new"}
      # The member was in this one: not news for them.
      {:ok, with_member} = Social.record_call(g, owner_id, 30, false, [owner_id, member_id])
      refute_receive %Phoenix.Socket.Broadcast{event: "inbox_new"}
      {:ok, conv} = Social.open_direct(ctx.owner, member_id)
      {:ok, direct} = Social.record_call(conv.id, owner_id, 0, true, [owner_id])
      # Their own call is never news.
      {:ok, own} = Social.record_call(g, member_id, 0, true, [member_id])
      # A line from before joined_ids: missed ones only.
      {:ok, old} = Social.record_call(g, owner_id, 0, true)
      Repo.update!(Ecto.Changeset.change(old, call: %{"duration_s" => 0, "missed" => true}))

      calls = page(ctx.member, %{"kind" => "calls"})

      assert Enum.map(calls.items, &{&1.kind, &1.place, &1.message.id}) == [
               {"call", "group", old.id},
               {"call", "direct", direct.id},
               {"call", "group", talked.id}
             ]

      assert %{unread: true, conversation_id: ^g} = hd(calls.items)
      assert Enum.map(page(ctx.member).items, & &1.kind) == ["call", "call", "call"]
      assert page(ctx.member, %{"kind" => "mentions"}).items == []
      assert Inbox.new_count(ctx.member) == 3

      :ok = Inbox.set_group_chats(ctx.member, false)
      assert length(page(ctx.member, %{"kind" => "calls"}).items) == 3
      # The other was in the first call only, and not in the direct one at all.
      assert Enum.map(page(ctx.other, %{"kind" => "calls"}).items, & &1.message.id) ==
               [old.id, own.id, with_member.id]
    end

    test "turned off, group chats stay out, on every device", ctx do
      g = ctx.group.id
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
      {:ok, _} = send_dm(ctx.owner, g, "one", %{"mentions" => [ctx.member.id]})
      assert_receive %Phoenix.Socket.Broadcast{event: "inbox_new"}

      :ok = Inbox.set_group_chats(ctx.member, false)
      assert_receive %Phoenix.Socket.Broadcast{event: "inbox_changed"}
      assert %{items: [], group_chats: false} = page(ctx.member)
      assert Inbox.new_count(ctx.member) == 0

      {:ok, _} = send_dm(ctx.owner, g, "two", %{"mentions" => [ctx.member.id]})
      refute_receive %Phoenix.Socket.Broadcast{event: "inbox_new"}

      :ok = Inbox.set_group_chats(ctx.member, true)
      assert Inbox.new_count(ctx.member) == 2
      assert {:error, {:invalid, "group_chats"}} = Inbox.set_group_chats(ctx.member, "yes")
    end

    test "blocking the author keeps them out", ctx do
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
      :ok = Social.block(ctx.member, ctx.other.id)
      {:ok, _} = send_dm(ctx.other, ctx.group.id, "hi", %{"mentions" => [ctx.member.id]})
      refute_receive %Phoenix.Socket.Broadcast{event: "inbox_new"}
      assert page(ctx.member).items == []
    end
  end

  test "the user's group posts come once someone joined; the badge counts new joins (ADR 0118)",
       ctx do
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.owner.id))

    {:ok, m} =
      send_text(ctx.owner, ctx.text_channel.id, "Celeste", %{
        "poll" => %{"kind" => "lfg", "size" => 3}
      })

    assert page(ctx.owner, %{"kind" => "groups"}).items == []
    :ok = Inbox.mark_seen(ctx.owner)

    :ok = Messaging.vote(ctx.member, m.id, [0])
    assert_receive %{event: "inbox_new", payload: %{message_id: id}} when id == m.id
    assert Inbox.new_count(ctx.owner) == 1

    :ok = Messaging.vote(ctx.other, m.id, [0])
    assert Inbox.new_count(ctx.owner) == 1

    assert [item] = page(ctx.owner, %{"kind" => "groups"}).items

    assert %{
             kind: "group",
             place: "channel",
             unread: true,
             group: %{
               joined: [%{display_name: "Other"}, %{display_name: "Member"}],
               count: 3,
               size: 3
             }
           } = item

    assert [%{kind: "group"}] = page(ctx.owner, %{"kind" => "groups", "unread" => "true"}).items
    assert Enum.any?(page(ctx.owner).items, &(&1.kind == "group"))
    # Nobody else's inbox has it.
    assert page(ctx.member, %{"kind" => "groups"}).items == []

    :ok = Inbox.mark_seen(ctx.owner)
    assert Inbox.new_count(ctx.owner) == 0
    assert page(ctx.owner, %{"kind" => "groups", "unread" => "true"}).items == []
    assert [%{unread: false}] = page(ctx.owner, %{"kind" => "groups"}).items
  end

  test "the API", ctx do
    {:ok, _} =
      send_text(ctx.owner, ctx.text_channel.id, "hi", %{"mentions" => [ctx.member.id]})

    conn =
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(ctx.member))

    assert %{"items" => [%{"kind" => "mention", "community_id" => _}], "next" => nil} =
             conn |> get(~p"/api/inbox") |> json_response(200)

    assert %{"count" => 1} = conn |> get(~p"/api/inbox/count") |> json_response(200)
    assert conn |> post(~p"/api/inbox/seen") |> response(204)
    assert %{"count" => 0} = conn |> get(~p"/api/inbox/count") |> json_response(200)
    assert conn |> get(~p"/api/inbox?kind=nope") |> json_response(422)

    assert conn |> put(~p"/api/inbox/settings", %{group_chats: false}) |> response(204)
    assert %{"group_chats" => false} = conn |> get(~p"/api/inbox") |> json_response(200)
    assert conn |> put(~p"/api/inbox/settings", %{group_chats: "x"}) |> json_response(422)
  end
end
