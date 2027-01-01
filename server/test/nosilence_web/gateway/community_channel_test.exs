# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.CommunityChannelTest do
  # Channel processes run outside the test process, so the database is shared.
  use NosilenceWeb.ChannelCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities}
  alias NosilenceWeb.Gateway.Socket

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  defp connect_as(user) do
    {:ok, socket} = connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(user)})
    socket
  end

  defp join_community(user, community) do
    {:ok, _, socket} =
      user |> connect_as() |> subscribe_and_join("community:" <> community.id, %{})

    socket
  end

  describe "connecting" do
    test "needs a valid ticket", %{owner: owner} do
      assert {:ok, socket} =
               connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(owner)})

      assert socket.assigns.user.id == owner.id
      assert Socket.id(socket) == "user_socket:" <> owner.id
      assert :error = connect(Socket, %{}, connect_info: %{auth_token: "forged"})
      assert :error = connect(Socket, %{}, connect_info: %{})
      # A ticket in the URL is not accepted.
      assert :error = connect(Socket, %{"token" => Socket.sign_ticket(owner)})
    end

    test "the endpoint reads the ticket from the handshake header and checks the Origin" do
      [{"/socket", NosilenceWeb.Gateway.Socket, opts}] = NosilenceWeb.Endpoint.__sockets__()
      assert opts[:auth_token] == true
      assert opts[:longpoll] == false
      assert NosilenceWeb.Endpoint.allowed_origin?(URI.parse("http://app.test"))
      refute NosilenceWeb.Endpoint.allowed_origin?(URI.parse("http://evil.test"))
      refute NosilenceWeb.Endpoint.allowed_origin?(URI.parse("https://app.test"))
    end

    test "tickets expire after 60 seconds", %{owner: owner} do
      old =
        Phoenix.Token.sign(NosilenceWeb.Endpoint, "gateway socket", owner.id,
          signed_at: System.system_time(:second) - 61
        )

      assert :error = connect(Socket, %{}, connect_info: %{auth_token: old})
    end
  end

  test "strangers cannot join a community's topic", %{community: c} do
    socket = connect_as(confirmed_user_fixture())

    assert {:error, %{reason: "not_found"}} =
             subscribe_and_join(socket, "community:" <> c.id, %{})

    assert {:error, %{reason: "not_found"}} =
             subscribe_and_join(socket, "community:not-a-uuid", %{})
  end

  test "members appear in presence, with their voice channel", ctx do
    socket = join_community(ctx.member, ctx.community)
    assert_push "presence_state", %{}
    member_id = ctx.member.id

    assert_broadcast "presence_diff", %{
      joins: %{^member_id => %{metas: [%{voice_channel_id: nil}]}}
    }

    ref = push(socket, "voice_join", %{"channel_id" => ctx.channel.id})
    assert_reply ref, :ok
    voice_id = ctx.channel.id

    assert_broadcast "presence_diff", %{
      joins: %{^member_id => %{metas: [%{voice_channel_id: ^voice_id, display_name: "Member"}]}}
    }

    ref = push(socket, "voice_leave", %{})
    assert_reply ref, :ok

    assert_broadcast "presence_diff", %{
      joins: %{^member_id => %{metas: [%{voice_channel_id: nil}]}}
    }
  end

  test "voice presence only accepts this community's voice channels", ctx do
    socket = join_community(ctx.owner, ctx.community)
    other = community_fixture(ctx.owner, "Other")

    for channel_id <- [other.channel.id, ctx.text_channel.id, "nonsense"] do
      ref = push(socket, "voice_join", %{"channel_id" => channel_id})
      assert_reply ref, :error, %{reason: "not_found"}
    end
  end

  test "new messages are pushed to members", ctx do
    join_community(ctx.owner, ctx.community)
    {:ok, m} = send_text(ctx.member, ctx.text_channel.id, "hello")
    message_id = m.id
    assert_push "message_created", %{id: ^message_id, ciphertext: "aGVsbG8="}
  end

  test "new members and new channels are pushed to members", ctx do
    join_community(ctx.owner, ctx.community)
    newcomer = confirmed_user_fixture(%{"display_name" => "Newcomer"})
    :ok = join_fixture(ctx.owner, ctx.community, newcomer)
    newcomer_id = newcomer.id
    assert_push "member_joined", %{user_id: ^newcomer_id, display_name: "Newcomer"}

    # Accepting again as a member is not a new join.
    {:ok, token, _} = Communities.create_invite(ctx.owner, ctx.community.id)
    {:ok, _} = Communities.accept_invite(newcomer, token)
    refute_push "member_joined", _

    {:ok, _} =
      Communities.create_channel(ctx.owner, ctx.community.id, %{
        "name" => "news",
        "kind" => "text"
      })

    assert_push "channel_created", %{name: "news", kind: "text", capacity: nil}
  end

  test "a removed member is disconnected at once; others are told", ctx do
    owner_socket = join_community(ctx.owner, ctx.community)
    member_socket = join_community(ctx.member, ctx.community)
    Process.unlink(member_socket.channel_pid)
    monitor = Process.monitor(member_socket.channel_pid)

    {:ok, _} = Communities.remove_member(ctx.owner, ctx.community.id, ctx.member.id)

    assert_push "removed", %{}
    assert_receive {:DOWN, ^monitor, _, _, _}
    member_id = ctx.member.id
    assert_push "member_removed", %{user_id: ^member_id}
    assert Process.alive?(owner_socket.channel_pid)

    # Nothing more reaches the removed member.
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "after")
    assert_push "message_created", %{ciphertext: "YWZ0ZXI="}
    refute_push "message_created", %{ciphertext: "YWZ0ZXI="}
  end

  test "deleting the community disconnects everyone", ctx do
    socket = join_community(ctx.member, ctx.community)
    Process.unlink(socket.channel_pid)
    monitor = Process.monitor(socket.channel_pid)

    {:ok, _} = Communities.delete_community(ctx.owner, ctx.community.id)
    assert_push "removed", %{}
    assert_receive {:DOWN, ^monitor, _, _, _}
  end

  describe "profile and status in presence (ADR 0017)" do
    test "picture version, status, idle and live changes", ctx do
      {:ok, _} = Nosilence.Profiles.set_status(ctx.member, %{"status" => "dnd", "text" => "Busy"})
      socket = join_community(ctx.member, ctx.community)
      member_id = ctx.member.id

      assert_broadcast "presence_diff", %{
        joins: %{
          ^member_id => %{
            metas: [%{status: "dnd", status_text: "Busy", avatar: nil, idle: false}]
          }
        }
      }

      ref = push(socket, "activity", %{"idle" => true})
      assert_reply ref, :ok
      assert_broadcast "presence_diff", %{joins: %{^member_id => %{metas: [%{idle: true}]}}}

      # A change made elsewhere (another device) reaches this connection.
      member = Nosilence.Repo.get!(Nosilence.Accounts.User, member_id)
      {:ok, _} = Nosilence.Profiles.set_avatar(member, Nosilence.WebpFixtures.lossless())
      assert_broadcast "presence_diff", %{joins: %{^member_id => %{metas: [%{avatar: version}]}}}
      assert is_integer(version)

      ref = push(socket, "activity", %{"idle" => "yes"})
      assert_reply ref, :error
    end

    test "invisible people are not online; in voice they show as offline", ctx do
      {:ok, _} = Nosilence.Profiles.set_status(ctx.member, %{"status" => "invisible"})
      socket = join_community(ctx.member, ctx.community)
      member_id = ctx.member.id
      _ = :sys.get_state(socket.channel_pid)
      refute Map.has_key?(NosilenceWeb.Gateway.Presence.list(socket), member_id)

      ref = push(socket, "voice_join", %{"channel_id" => ctx.channel.id})
      assert_reply ref, :ok

      assert_broadcast "presence_diff", %{
        joins: %{^member_id => %{metas: [%{status: "offline", status_text: nil}]}}
      }

      ref = push(socket, "voice_leave", %{})
      assert_reply ref, :ok
      assert_broadcast "presence_diff", %{leaves: %{^member_id => _}}

      # Becoming visible again shows them at once.
      member = Nosilence.Repo.get!(Nosilence.Accounts.User, member_id)
      {:ok, _} = Nosilence.Profiles.set_status(member, %{"status" => "online"})
      assert_broadcast "presence_diff", %{joins: %{^member_id => %{metas: [%{status: "online"}]}}}
    end
  end

  describe "typing (ADR 0022)" do
    test "passed on to the others, at most once a second, not while invisible", ctx do
      socket = join_community(ctx.member, ctx.community)
      _ = :sys.get_state(socket.channel_pid)
      ch = ctx.text_channel.id
      member_id = ctx.member.id

      ref = push(socket, "typing", %{"channel_id" => ch})
      assert_reply ref, :ok
      assert_broadcast "typing", %{channel_id: ^ch, user_id: ^member_id, display_name: "Member"}

      ref = push(socket, "typing", %{"channel_id" => ch})
      assert_reply ref, :ok
      refute_broadcast "typing", %{}

      # A voice channel's chat too (ADR 0037).
      voice = ctx.channel.id
      ref = push(socket, "typing", %{"channel_id" => voice})
      assert_reply ref, :ok
      assert_broadcast "typing", %{channel_id: ^voice}

      # One of another community: refused.
      other = community_fixture(confirmed_user_fixture())
      ref = push(socket, "typing", %{"channel_id" => other.text_channel.id})
      assert_reply ref, :error

      member = Nosilence.Repo.get!(Nosilence.Accounts.User, member_id)
      {:ok, _} = Nosilence.Profiles.set_status(member, %{"status" => "invisible"})
      _ = :sys.get_state(socket.channel_pid)

      :sys.replace_state(socket.channel_pid, fn s ->
        put_in(s.assigns[:typing_at], %{})
      end)

      ref = push(socket, "typing", %{"channel_id" => ch})
      assert_reply ref, :ok
      refute_broadcast "typing", %{}
    end
  end

  test "nobody types in an announcement channel they cannot write in (ADR 0212)", ctx do
    ch = ctx.text_channel.id
    {:ok, _} = Nosilence.Communities.set_announcement(ctx.owner, ch, true)
    socket = join_community(ctx.member, ctx.community)
    _ = :sys.get_state(socket.channel_pid)
    assert_reply push(socket, "typing", %{"channel_id" => ch}), :error
    refute_broadcast "typing", %{}

    socket = join_community(ctx.owner, ctx.community)
    _ = :sys.get_state(socket.channel_pid)
    assert_reply push(socket, "typing", %{"channel_id" => ch}), :ok
    assert_broadcast "typing", %{channel_id: ^ch}
  end

  describe "microphone and sound off (ADR 0082)" do
    test "show in the presence while in voice, and reset with the call", ctx do
      socket = join_community(ctx.member, ctx.community)
      _ = :sys.get_state(socket.channel_pid)
      member_id = ctx.member.id

      ref = push(socket, "voice_state", %{"muted" => true, "deafened" => false})
      assert_reply ref, :error, %{reason: "not_in_voice"}

      ref = push(socket, "voice_join", %{"channel_id" => ctx.channel.id})
      assert_reply ref, :ok

      assert %{^member_id => %{metas: [%{muted: false, deafened: false}]}} =
               NosilenceWeb.Gateway.Presence.list(socket.topic)

      ref = push(socket, "voice_state", %{"muted" => true, "deafened" => true})
      assert_reply ref, :ok

      assert %{^member_id => %{metas: [%{muted: true, deafened: true}]}} =
               NosilenceWeb.Gateway.Presence.list(socket.topic)

      ref = push(socket, "voice_state", %{"muted" => "yes", "deafened" => true})
      assert_reply ref, :error

      # Away (ADR 0134): muted after a while without a sign of them.
      ref = push(socket, "voice_state", %{"muted" => true, "deafened" => false, "away" => true})
      assert_reply ref, :ok

      assert %{^member_id => %{metas: [%{muted: true, away: true}]}} =
               NosilenceWeb.Gateway.Presence.list(socket.topic)

      ref = push(socket, "voice_state", %{"muted" => true, "deafened" => false, "away" => "x"})
      assert_reply ref, :error

      ref = push(socket, "voice_leave", %{})
      assert_reply ref, :ok

      assert %{^member_id => %{metas: [%{muted: false, deafened: false, away: false}]}} =
               NosilenceWeb.Gateway.Presence.list(socket.topic)
    end
  end

  describe "screen share (ADR 0026)" do
    test "shows in the presence while in voice, and ends with the call", ctx do
      socket = join_community(ctx.member, ctx.community)
      _ = :sys.get_state(socket.channel_pid)
      member_id = ctx.member.id

      ref = push(socket, "screen_share", %{"on" => true})
      assert_reply ref, :error, %{reason: "not_in_voice"}

      ref = push(socket, "voice_join", %{"channel_id" => ctx.channel.id})
      assert_reply ref, :ok
      ref = push(socket, "screen_share", %{"on" => true})
      assert_reply ref, :ok

      assert %{^member_id => %{metas: [%{screen_sharing: true}]}} =
               NosilenceWeb.Gateway.Presence.list(socket.topic)

      owner_id = ctx.owner.id
      ref = push(socket, "screen_watch", %{"user_id" => owner_id})
      assert_reply ref, :ok

      assert %{^member_id => %{metas: [%{watching: ^owner_id}]}} =
               NosilenceWeb.Gateway.Presence.list(socket.topic)

      ref = push(socket, "screen_watch", %{"user_id" => "nope"})
      assert_reply ref, :error

      ref = push(socket, "voice_leave", %{})
      assert_reply ref, :ok

      assert %{
               ^member_id => %{
                 metas: [%{screen_sharing: false, voice_channel_id: nil, watching: nil}]
               }
             } =
               NosilenceWeb.Gateway.Presence.list(socket.topic)
    end
  end

  describe "I'm here (ADR 0178)" do
    defp ready_of(socket, user) do
      _ = :sys.get_state(socket.channel_pid)

      case NosilenceWeb.Gateway.Presence.list(socket.topic)[user.id] do
        nil -> :absent
        %{metas: metas} -> Enum.find_value(metas, & &1[:ready_until])
      end
    end

    defp say_ready(socket) do
      ref = push(socket, "ready", %{"on" => true})
      assert_reply ref, :ok, %{until: until}
      until
    end

    defp own_topic(user), do: @endpoint.subscribe("user:" <> user.id)

    test "shows in the presence for an hour at most, until taken back", ctx do
      socket = join_community(ctx.member, ctx.community)
      own_topic(ctx.member)
      assert ready_of(socket, ctx.member) == nil

      until = say_ready(socket)
      assert ready_of(socket, ctx.member) == until
      {:ok, ends, _} = DateTime.from_iso8601(until)
      assert_in_delta DateTime.diff(ends, DateTime.utc_now()), 3600, 5

      # Another one's end leaves it alone.
      ref = push(socket, "ready", %{"on" => false, "until" => "2026-01-01T00:00:00.000Z"})
      assert_reply ref, :ok
      assert ready_of(socket, ctx.member) == until

      ref = push(socket, "ready", %{"on" => false, "until" => until})
      assert_reply ref, :ok
      assert ready_of(socket, ctx.member) == nil
      cid = ctx.community.id

      assert_receive %Phoenix.Socket.Broadcast{
        event: "ready_ended",
        payload: %{community_id: ^cid, until: ^until}
      }
    end

    test "after a reconnect it goes on for the time left, never longer", ctx do
      socket = join_community(ctx.member, ctx.community)

      soon =
        DateTime.utc_now()
        |> DateTime.add(600)
        |> DateTime.truncate(:millisecond)
        |> DateTime.to_iso8601()

      ref = push(socket, "ready", %{"on" => true, "until" => soon})
      assert_reply ref, :ok, %{until: ^soon}

      far = DateTime.utc_now() |> DateTime.add(86_400) |> DateTime.to_iso8601()
      ref = push(socket, "ready", %{"on" => true, "until" => far})
      assert_reply ref, :ok, %{until: until}
      assert until < far

      past = DateTime.utc_now() |> DateTime.add(-1) |> DateTime.to_iso8601()
      ref = push(socket, "ready", %{"on" => true, "until" => past})
      assert_reply ref, :error, %{reason: "over"}
    end

    test "ends by itself", ctx do
      socket = join_community(ctx.member, ctx.community)
      own_topic(ctx.member)
      soon = DateTime.utc_now() |> DateTime.add(150, :millisecond) |> DateTime.to_iso8601()
      ref = push(socket, "ready", %{"on" => true, "until" => soon})
      assert_reply ref, :ok, %{until: until}

      assert_receive %Phoenix.Socket.Broadcast{event: "ready_ended", payload: %{until: ^until}},
                     2000

      assert ready_of(socket, ctx.member) == nil
    end

    test "entering a voice channel or turning invisible ends it; neither can say it", ctx do
      socket = join_community(ctx.member, ctx.community)
      say_ready(socket)
      ref = push(socket, "voice_join", %{"channel_id" => ctx.channel.id})
      assert_reply ref, :ok
      assert ready_of(socket, ctx.member) == nil
      ref = push(socket, "ready", %{"on" => true})
      assert_reply ref, :error, %{reason: "in_voice"}
      ref = push(socket, "voice_leave", %{})
      assert_reply ref, :ok
      assert ready_of(socket, ctx.member) == nil

      say_ready(socket)
      member = Nosilence.Repo.get!(Nosilence.Accounts.User, ctx.member.id)
      {:ok, member} = Nosilence.Profiles.set_status(member, %{"status" => "invisible"})
      assert ready_of(socket, ctx.member) == :absent
      ref = push(socket, "ready", %{"on" => true})
      assert_reply ref, :error, %{reason: "invisible"}
      # Visible again: it does not come back.
      {:ok, _} = Nosilence.Profiles.set_status(member, %{"status" => "online"})
      assert ready_of(socket, ctx.member) == nil
    end

    test "one per person: the last connection holds it, any can end it", ctx do
      first = join_community(ctx.member, ctx.community)
      second = join_community(ctx.member, ctx.community)
      _ = :sys.get_state(first.channel_pid)
      _ = :sys.get_state(second.channel_pid)

      metas = fn ->
        _ = :sys.get_state(first.channel_pid)
        _ = :sys.get_state(second.channel_pid)
        %{metas: metas} = NosilenceWeb.Gateway.Presence.list(first.topic)[ctx.member.id]
        metas |> Enum.map(& &1.ready_until) |> Enum.reject(&is_nil/1)
      end

      say_ready(first)
      Process.sleep(2)
      until = say_ready(second)
      assert metas.() == [until]

      ref = push(first, "ready", %{"on" => false, "until" => until})
      assert_reply ref, :ok
      assert metas.() == []

      say_ready(second)
      ref = push(first, "voice_join", %{"channel_id" => ctx.channel.id})
      assert_reply ref, :ok
      assert metas.() == []
    end

    test "said again after a reconnect, the old connection's end is not told", ctx do
      old = join_community(ctx.member, ctx.community)
      _ = :sys.get_state(old.channel_pid)
      until = say_ready(old)
      own_topic(ctx.member)

      new = join_community(ctx.member, ctx.community)
      ref = push(new, "ready", %{"on" => true, "until" => until})
      assert_reply ref, :ok, %{until: ^until}
      refute_receive %Phoenix.Socket.Broadcast{event: "ready_ended"}, 100
      assert ready_of(new, ctx.member) == until
    end

    test "someone timed out cannot say it; it is limited", ctx do
      socket = join_community(ctx.member, ctx.community)
      for _ <- 1..10, do: say_ready(socket)
      ref = push(socket, "ready", %{"on" => true})
      assert_reply ref, :error, %{reason: "rate_limited"}

      other = confirmed_user_fixture()
      :ok = join_fixture(ctx.owner, ctx.community, other)
      {:ok, _} = Nosilence.Moderation.timeout(ctx.owner, ctx.community.id, other.id, 3600)
      socket = join_community(other, ctx.community)
      ref = push(socket, "ready", %{"on" => true})
      assert_reply ref, :error, %{reason: "forbidden"}
    end

    test "from a room, those who wait are invited; blocked people silently not", ctx do
      waiting = join_community(ctx.member, ctx.community)
      blocked = confirmed_user_fixture()
      :ok = join_fixture(ctx.owner, ctx.community, blocked)
      :ok = Nosilence.Social.block(blocked, ctx.owner.id)
      blocking = join_community(blocked, ctx.community)
      idle = confirmed_user_fixture()
      :ok = join_fixture(ctx.owner, ctx.community, idle)
      join_community(idle, ctx.community)
      say_ready(waiting)
      say_ready(blocking)
      Enum.each([ctx.member, blocked, idle], &own_topic/1)

      caller = join_community(ctx.owner, ctx.community)
      ref = push(caller, "ready_call", %{})
      assert_reply ref, :error, %{reason: "not_in_voice"}

      ref = push(caller, "voice_join", %{"channel_id" => ctx.channel.id})
      assert_reply ref, :ok
      ref = push(caller, "ready_call", %{})
      assert_reply ref, :ok

      topic = "user:" <> ctx.member.id
      channel_id = ctx.channel.id
      owner_id = ctx.owner.id

      assert_receive %Phoenix.Socket.Broadcast{
        topic: ^topic,
        event: "voice_invite",
        payload: %{channel_id: ^channel_id, from: %{id: ^owner_id, display_name: "Owner"}}
      }

      refute_receive %Phoenix.Socket.Broadcast{event: "voice_invite"}, 100

      for _ <- 1..2 do
        ref = push(caller, "ready_call", %{})
        assert_reply ref, :ok
      end

      ref = push(caller, "ready_call", %{})
      assert_reply ref, :error, %{reason: "rate_limited"}
    end

    test "no more are invited than the room has seats", ctx do
      ctx.channel |> Ecto.Changeset.change(capacity: 2) |> Nosilence.Repo.update!()
      late = confirmed_user_fixture()
      :ok = join_fixture(ctx.owner, ctx.community, late)
      say_ready(join_community(ctx.member, ctx.community))
      Process.sleep(2)
      say_ready(join_community(late, ctx.community))
      Enum.each([ctx.member, late], &own_topic/1)

      caller = join_community(ctx.owner, ctx.community)
      ref = push(caller, "voice_join", %{"channel_id" => ctx.channel.id})
      assert_reply ref, :ok
      ref = push(caller, "ready_call", %{})
      assert_reply ref, :ok
      topic = "user:" <> ctx.member.id
      assert_receive %Phoenix.Socket.Broadcast{event: "voice_invite", topic: ^topic}
      refute_receive %Phoenix.Socket.Broadcast{event: "voice_invite"}, 100
    end
  end
end
