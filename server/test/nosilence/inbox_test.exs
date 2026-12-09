# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.InboxTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Events, Inbox, Messaging, NotificationSettings, Social}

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

    assert texts(page(ctx.member, %{"before" => second.message.id})) == [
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
  end
end
