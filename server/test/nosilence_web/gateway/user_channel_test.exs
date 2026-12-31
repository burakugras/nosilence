# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.UserChannelTest do
  # Channel processes run outside the test process, so the database is shared.
  use NosilenceWeb.ChannelCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities}
  alias NosilenceWeb.Gateway.{Presence, Socket}

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner, "Club")
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  defp join_own(user) do
    {:ok, socket} = connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(user)})
    {:ok, _, socket} = subscribe_and_join(socket, "user:" <> user.id, %{})
    socket
  end

  test "signing a session out closes only that session's connection", %{owner: owner} do
    {:ok, socket} = connect_with(owner, session_id(owner))
    {:ok, _, _socket} = subscribe_and_join(socket, "user:" <> owner.id, %{})

    Socket.disconnect_session(session_id(owner))
    refute_receive %Phoenix.Socket.Broadcast{event: "disconnect"}, 100

    Socket.disconnect_session(socket.assigns.session_id)
    assert_receive %Phoenix.Socket.Broadcast{event: "disconnect"}
  end

  # Joining the own topic is up to the app: a stolen session need not (ADR 0189).
  test "a session's end closes a connection that only follows a community", ctx do
    id = session_id(ctx.member)
    {:ok, socket} = connect_with(ctx.member, id)
    {:ok, _, _} = subscribe_and_join(socket, "community:" <> ctx.community.id, %{})

    Socket.disconnect_session(id)
    assert_receive %Phoenix.Socket.Broadcast{event: "disconnect"}
  end

  test "a ticket or a connection of a session that ended opens nothing", ctx do
    id = session_id(ctx.member)
    {:ok, socket} = connect_with(ctx.member, id)
    :ok = Nosilence.AccountSecurity.revoke_session(ctx.member, id)

    assert :error = connect_with(ctx.member, id)
    assert {:error, _} = subscribe_and_join(socket, "community:" <> ctx.community.id, %{})
    assert {:error, _} = subscribe_and_join(socket, "user:" <> ctx.member.id, %{})
  end

  defp session_id(user) do
    {session, _} = user |> Nosilence.Accounts.create_session() |> Nosilence.Accounts.get_session()
    session.id
  end

  defp connect_with(user, session_id),
    do: connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(user, session_id)})

  test "only the user can join their own topic", %{owner: owner, member: member} do
    {:ok, socket} = connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(member)})
    assert {:error, _} = subscribe_and_join(socket, "user:" <> owner.id, %{})
  end

  test "others' messages in any of the user's communities are pushed with names", ctx do
    join_own(ctx.member)
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "hi")
    owner_id = ctx.owner.id

    assert_push "notify", %{
      author_id: ^owner_id,
      community_name: "Club",
      channel_name: "general",
      author_name: "Owner",
      ciphertext: "aGk="
    }

    # Not the user's own messages.
    {:ok, _} = send_text(ctx.member, ctx.text_channel.id, "mine")
    refute_push "notify", %{ciphertext: "bWluZQ=="}
  end

  test "a webhook's post is told by the webhook's name (ADR 0123)", ctx do
    join_own(ctx.member)
    {:ok, hook, secret} = Nosilence.Webhooks.create(ctx.owner, ctx.text_channel.id, "CI")
    {:ok, _} = Nosilence.Webhooks.execute(hook.id, secret, %{"content" => "Build passed"})

    assert_push "notify", %{
      author_id: nil,
      author_name: "CI",
      text: "Build passed",
      ciphertext: nil
    }
  end

  test "a community joined later is followed; a removed member hears nothing more", ctx do
    socket = join_own(ctx.member)
    other = community_fixture(ctx.owner, "Second")
    :ok = join_fixture(ctx.owner, other.community, ctx.member)
    # The join is followed through the user's topic.
    _ = :sys.get_state(socket.channel_pid)

    {:ok, _} = send_text(ctx.owner, other.text_channel.id, "welcome")
    assert_push "notify", %{community_name: "Second", ciphertext: "d2VsY29tZQ=="}

    {:ok, _} = Communities.remove_member(ctx.owner, ctx.community.id, ctx.member.id)
    _ = :sys.get_state(socket.channel_pid)
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "secret")
    refute_push "notify", %{ciphertext: "c2VjcmV0"}

    # The app is told, to forget what it kept of it (ADR 0192); of that one only.
    {gone, other} = {ctx.community.id, other.community.id}
    assert_push "community_left", %{community_id: ^gone}
    refute_push "community_left", %{community_id: ^other}
  end

  test "deleted messages of any community are told, for the app to forget (ADR 0193)", ctx do
    join_own(ctx.member)
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, "oops")
    :ok = Nosilence.Messaging.delete_message(ctx.owner, m.id)
    id = m.id
    assert_push "messages_gone", %{ids: [^id]}

    Nosilence.Events.broadcast(ctx.community.id, "messages_deleted", %{ids: ["a", "b"]})
    assert_push "messages_gone", %{ids: ["a", "b"]}

    gone = %{user_id: ctx.owner.id, messages_deleted: true}
    Nosilence.Events.broadcast(ctx.community.id, "account_deleted", gone)
    owner = ctx.owner.id
    assert_push "messages_gone", %{author_id: ^owner}

    # Kept, as from "Deleted user": nothing to forget.
    Nosilence.Events.broadcast(ctx.community.id, "account_deleted", %{
      gone
      | messages_deleted: false
    })

    refute_push "messages_gone", %{}
  end

  test "renamed channels are shown with their new name", ctx do
    socket = join_own(ctx.member)
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "one")
    assert_push "notify", %{channel_name: "general"}

    {:ok, _} = Communities.rename_channel(ctx.owner, ctx.text_channel.id, "news")
    _ = :sys.get_state(socket.channel_pid)
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "two")
    assert_push "notify", %{channel_name: "news", ciphertext: "dHdv"}
  end

  test "notifications say whether the user was mentioned (ADR 0017)", ctx do
    join_own(ctx.member)
    ch = ctx.text_channel.id
    {:ok, _} = send_text(ctx.owner, ch, "plain")
    assert_push "notify", %{ciphertext: "cGxhaW4=", mentioned: false}

    {:ok, _} = send_text(ctx.owner, ch, "hi", %{"mentions" => [ctx.member.id]})
    assert_push "notify", %{ciphertext: "aGk=", mentioned: true}

    {:ok, _} = send_text(ctx.owner, ch, "all", %{"mention" => "everyone"})
    assert_push "notify", %{ciphertext: "YWxs", mentioned: true}
  end

  describe "notification levels and friends' status (ADR 0018)" do
    test "a community set to nothing sends only messages that mention the user", ctx do
      join_own(ctx.member)

      :ok =
        Nosilence.NotificationSettings.put(ctx.member, "community", ctx.community.id, %{
          "level" => "none"
        })

      assert_push "notification_settings_changed", %{}
      ch = ctx.text_channel.id
      {:ok, _} = send_text(ctx.owner, ch, "quiet")
      refute_push "notify", %{ciphertext: "cXVpZXQ="}

      {:ok, _} = send_text(ctx.owner, ch, "hey", %{"mentions" => [ctx.member.id]})
      assert_push "notify", %{ciphertext: "aGV5", mentioned: true}
    end

    test "friends see each other's status live; nobody else does", ctx do
      alias Nosilence.{Profiles, Social}

      for {u, name} <- [{ctx.owner, "owner"}, {ctx.member, "member"}],
          do: {:ok, _} = Social.set_username(u, name)

      {:ok, :requested} = Social.request_friend(ctx.owner, "member")
      :ok = Social.accept_friend(ctx.member, ctx.owner.id)
      stranger = confirmed_user_fixture()
      owner_id = ctx.owner.id
      member_id = ctx.member.id
      stranger_id = stranger.id

      join_own(ctx.owner)
      assert_push "friends_presence", %{presence: presence}
      assert presence == %{}

      join_own(ctx.member)
      # The newcomer learns the owner is online, and the owner learns about them.
      assert_push "friends_presence", %{presence: %{^owner_id => [%{status: "online"}]}}
      assert_push "friend_presence", %{user_id: ^member_id, metas: [%{status: "online"}]}

      join_own(stranger)
      refute_push "friend_presence", %{user_id: ^stranger_id}

      member = Nosilence.Repo.get!(Nosilence.Accounts.User, member_id)
      {:ok, member} = Profiles.set_status(member, %{"status" => "dnd", "text" => "Away"})

      assert_push "friend_presence", %{
        user_id: ^member_id,
        metas: [%{status: "dnd", status_text: "Away"}]
      }

      {:ok, _} = Profiles.set_status(member, %{"status" => "invisible"})
      assert_push "friend_presence", %{user_id: ^member_id, metas: []}
    end
  end

  test "a friend's voice channel reaches friends who share the community only (ADR 0047)",
       ctx do
    alias Nosilence.Social

    outsider = confirmed_user_fixture(%{"display_name" => "Outsider"})

    for friend <- [ctx.member, outsider] do
      {:ok, :requested} = Social.request_friend(ctx.owner, {:id, friend.id})
      :ok = Social.accept_friend(friend, ctx.owner.id)
    end

    member_id = ctx.member.id
    voice_id = ctx.channel.id
    join_own(ctx.owner)
    assert_push "friends_activity", %{activity: activity}
    assert activity == %{}

    # The member joins voice from the community page: the owner sees where.
    community = join_community_page(ctx.member, ctx.community)
    ref = push(community, "voice_join", %{"channel_id" => voice_id})
    assert_reply ref, :ok

    assert_push "friend_activity", %{
      user_id: ^member_id,
      voice: [
        %{
          channel_id: ^voice_id,
          channel_name: "General",
          community_name: "Club",
          live: false,
          people: [%{display_name: "Member"}]
        }
      ]
    }

    ref = push(community, "screen_share", %{"on" => true})
    assert_reply ref, :ok
    assert_push "friend_activity", %{user_id: ^member_id, voice: [%{live: true}]}

    # A friend in a community the owner is not in: nothing is said.
    elsewhere = community_fixture(outsider, "Elsewhere")
    outsider_page = join_community_page(outsider, elsewhere.community)
    ref = push(outsider_page, "voice_join", %{"channel_id" => elsewhere.channel.id})
    assert_reply ref, :ok
    outsider_id = outsider.id
    refute_push "friend_activity", %{user_id: ^outsider_id}

    ref = push(community, "voice_leave", %{})
    assert_reply ref, :ok
    assert_push "friend_activity", %{user_id: ^member_id, voice: []}
  end

  defp join_community_page(user, community) do
    {:ok, socket} = connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(user)})
    {:ok, _, socket} = subscribe_and_join(socket, "community:" <> community.id, %{})
    socket
  end

  test "the inbox hears of mentions and replies, live (ADR 0049)", ctx do
    join_own(ctx.member)
    ch = ctx.text_channel.id

    {:ok, mine} = send_text(ctx.member, ch, "question")
    {:ok, plain} = send_text(ctx.owner, ch, "chatting")
    plain_id = plain.id
    refute_push "inbox_new", %{message_id: ^plain_id}

    {:ok, named} = send_text(ctx.owner, ch, "you", %{"mentions" => [ctx.member.id]})
    named_id = named.id
    assert_push "inbox_new", %{message_id: ^named_id}

    {:ok, answer} = send_text(ctx.owner, ch, "answer", %{"reply_to" => mine.id})
    answer_id = answer.id
    assert_push "inbox_new", %{message_id: ^answer_id}
  end

  test "a friend request tells the other person who asked", ctx do
    join_own(ctx.member)
    owner_id = ctx.owner.id
    {:ok, :requested} = Nosilence.Social.request_friend(ctx.owner, {:id, ctx.member.id})
    assert_push "friend_requested", %{from: %{id: ^owner_id}}
    # Asking again, or being asked back (an accept), is not a new request.
    {:ok, :requested} = Nosilence.Social.request_friend(ctx.owner, {:id, ctx.member.id})
    refute_push "friend_requested", _
  end

  test "no notifications from people the user blocked (ADR 0019)", ctx do
    join_own(ctx.member)
    :ok = Nosilence.Social.block(ctx.member, ctx.owner.id)
    assert_push "friends_changed", %{}
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "blocked hello")
    refute_push "notify", %{ciphertext: "YmxvY2tlZCBoZWxsbw=="}
  end

  test "online in every community while the app is open, whatever page is shown", ctx do
    # Only the user's own topic: no community page open.
    socket = join_own(ctx.member)
    _ = :sys.get_state(socket.channel_pid)
    topic = "community:" <> ctx.community.id
    member_id = ctx.member.id

    assert %{^member_id => %{metas: [%{status: "online", voice_channel_id: nil}]}} =
             NosilenceWeb.Gateway.Presence.list(topic)

    # Invisible: gone from every community.
    member = Nosilence.Repo.get!(Nosilence.Accounts.User, member_id)
    {:ok, _} = Nosilence.Profiles.set_status(member, %{"status" => "invisible"})
    _ = :sys.get_state(socket.channel_pid)
    refute Map.has_key?(NosilenceWeb.Gateway.Presence.list(topic), member_id)
  end

  test "the game being played is in the presence entries, cleaned, its start kept (ADR 0117)",
       ctx do
    socket = join_own(ctx.member)
    topic = "community:" <> ctx.community.id
    member_id = ctx.member.id
    game = fn -> Presence.list(topic)[member_id].metas |> hd() |> Map.get(:game) end

    ref = push(socket, "playing", %{"game" => "  Stardew\u0000 Valley \u200b"})
    assert_reply ref, :ok
    assert %{name: "Stardew Valley", since: since} = game.()

    # The same game again: the same start.
    ref = push(socket, "playing", %{"game" => "Stardew Valley"})
    assert_reply ref, :ok
    assert %{since: ^since} = game.()

    ref = push(socket, "playing", %{"game" => String.duplicate("a", 101)})
    assert_reply ref, :error, %{reason: "invalid"}
    assert %{name: "Stardew Valley"} = game.()

    ref = push(socket, "playing", %{"game" => "   "})
    assert_reply ref, :ok
    assert game.() == nil

    ref = push(socket, "playing", %{"game" => 42})
    assert_reply ref, :error, %{reason: "unknown"}
  end

  test "typing in a conversation reaches the other members (ADR 0022)", ctx do
    alias Nosilence.Social

    for {u, name} <- [{ctx.owner, "owner"}, {ctx.member, "member"}],
        do: {:ok, _} = Social.set_username(u, name)

    {:ok, :requested} = Social.request_friend(ctx.owner, "member")
    :ok = Social.accept_friend(ctx.member, ctx.owner.id)
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)

    Phoenix.PubSub.subscribe(Nosilence.PubSub, "user:" <> ctx.member.id)
    socket = join_own(ctx.owner)
    _ = :sys.get_state(socket.channel_pid)

    ref = push(socket, "typing", %{"conversation_id" => c.id})
    assert_reply ref, :ok
    owner_id = ctx.owner.id

    assert_receive %Phoenix.Socket.Broadcast{
      event: "dm_typing",
      payload: %{conversation_id: _, user_id: ^owner_id}
    }

    stranger_c = Ecto.UUID.generate()
    ref = push(socket, "typing", %{"conversation_id" => stranger_c})
    assert_reply ref, :error
  end
end
