# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.MessageControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.Accounts

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  test "the community list counts unread messages for the rail", %{text_channel: ch} = ctx do
    {:ok, m} = send_text(ctx.owner, ch.id, "hello")

    assert %{"communities" => [%{"unread" => 1}]} =
             authed(ctx.member) |> get(~p"/api/communities") |> json_response(200)

    # The author's own messages do not count.
    assert %{"communities" => [%{"unread" => 0}]} =
             authed(ctx.owner) |> get(~p"/api/communities") |> json_response(200)

    :ok = Nosilence.Messaging.mark_read(ctx.member, ch.id, m.id)

    assert %{"communities" => [%{"unread" => 0}]} =
             authed(ctx.member) |> get(~p"/api/communities") |> json_response(200)
  end

  test "send, list and delete messages", %{text_channel: ch} = ctx do
    sent =
      authed(ctx.member)
      |> post(~p"/api/channels/#{ch.id}/messages", sealed_body(ch.id, "hi there"))

    assert %{
             "message" => %{
               "id" => id,
               "ciphertext" => "aGkgdGhlcmU=",
               "key_version" => 1,
               "author" => %{"display_name" => "Member"}
             }
           } =
             json_response(sent, 201)

    listed = authed(ctx.owner) |> get(~p"/api/channels/#{ch.id}/messages")
    assert %{"messages" => [%{"id" => ^id}], "has_more" => false} = json_response(listed, 200)

    assert authed(ctx.owner) |> delete(~p"/api/messages/#{id}") |> response(204)

    assert %{"messages" => []} =
             json_response(authed(ctx.owner) |> get(~p"/api/channels/#{ch.id}/messages"), 200)
  end

  test "read position: the channel list shows unread counts, reading clears them",
       %{text_channel: ch} = ctx do
    sent =
      authed(ctx.owner) |> post(~p"/api/channels/#{ch.id}/messages", sealed_body(ch.id, "news"))

    %{"message" => %{"id" => id, "seq" => seq}} = json_response(sent, 201)
    assert is_integer(seq)

    shown = authed(ctx.member) |> get(~p"/api/communities/#{ctx.community.id}")
    channels = json_response(shown, 200)["channels"]
    assert %{"unread" => 1} = Enum.find(channels, &(&1["id"] == ch.id))
    # Voice channels have their chat's count too (ADR 0037).
    assert %{"unread" => 0} = Enum.find(channels, &(&1["kind"] == "voice"))

    assert authed(ctx.member)
           |> post(~p"/api/channels/#{ch.id}/read", %{message_id: id})
           |> response(204)

    page = authed(ctx.member) |> get(~p"/api/channels/#{ch.id}/messages") |> json_response(200)
    assert %{"read" => %{"message_id" => ^id}} = page

    shown = authed(ctx.member) |> get(~p"/api/communities/#{ctx.community.id}")

    assert %{"unread" => 0} =
             Enum.find(json_response(shown, 200)["channels"], &(&1["id"] == ch.id))
  end

  test "an unreadable ciphertext is refused, an old key asks for the new one",
       %{text_channel: ch, owner: owner} do
    body = Map.put(sealed_body(ch.id, "x"), :ciphertext, "%%")
    conn = authed(owner) |> post(~p"/api/channels/#{ch.id}/messages", body)
    assert %{"error" => "invalid ciphertext"} = json_response(conn, 422)

    body = Map.put(sealed_body(ch.id, "x"), :key_version, 9)
    conn = authed(owner) |> post(~p"/api/channels/#{ch.id}/messages", body)
    assert %{"error" => "the community's key has changed"} = json_response(conn, 409)
  end

  test "strangers get 404 and others' messages cannot be deleted", %{text_channel: ch} = ctx do
    stranger = confirmed_user_fixture()
    assert authed(stranger) |> get(~p"/api/channels/#{ch.id}/messages") |> json_response(404)

    sent =
      authed(ctx.owner) |> post(~p"/api/channels/#{ch.id}/messages", sealed_body(ch.id, "mine"))

    %{"message" => %{"id" => id}} = json_response(sent, 201)
    assert authed(ctx.member) |> delete(~p"/api/messages/#{id}") |> json_response(403)
    assert authed(stranger) |> delete(~p"/api/messages/#{id}") |> json_response(404)
  end

  test "message text never appears in logged parameters" do
    assert %{"text" => "[FILTERED]"} = Phoenix.Logger.filter_values(%{"text" => "secret plans"})
  end

  test "socket tickets are only for signed-in users", %{owner: owner} do
    assert build_conn()
           |> put_req_header("content-type", "application/json")
           |> post(~p"/api/socket-token")
           |> json_response(401)

    %{"token" => ticket, "user_id" => whose} =
      authed(owner) |> post(~p"/api/socket-token") |> json_response(200)

    owner_id = owner.id
    assert whose == owner_id

    # The ticket names the session too, so signing it out closes the connection.
    assert {:ok, {^owner_id, session_id}} =
             Phoenix.Token.verify(NosilenceWeb.Endpoint, "gateway socket", ticket, max_age: 60)

    assert is_binary(session_id)
  end

  test "removing a member also removes them from voice; deleting closes rooms", ctx do
    room_with([])

    assert authed(ctx.owner)
           |> delete(~p"/api/communities/#{ctx.community.id}/members/#{ctx.member.id}")
           |> response(204)

    voice = ctx.channel.id
    member_id = ctx.member.id

    assert_receive {:livekit, "RemoveParticipant", %{"room" => ^voice, "identity" => ^member_id},
                    _}

    assert authed(ctx.owner) |> delete(~p"/api/communities/#{ctx.community.id}") |> response(204)
    assert_receive {:livekit, "DeleteRoom", %{"room" => ^voice}, _}
  end

  test "signing out closes this session's live connections", %{owner: owner} do
    token = Accounts.create_session(owner)
    {session, _} = Accounts.get_session(token)
    NosilenceWeb.Endpoint.subscribe("session:" <> session.id)

    conn = put_req_cookie(authed(owner), NosilenceWeb.UserAuth.cookie_name(), token)
    assert conn |> delete(~p"/api/session") |> response(204)
    assert_receive %Phoenix.Socket.Broadcast{event: "disconnect"}
  end
end
