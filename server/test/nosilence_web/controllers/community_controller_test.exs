# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.Accounts

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    created = authed(owner) |> post(~p"/api/communities", %{name: "Ekip"})
    %{"community" => %{"id" => id}} = json_response(created, 201)

    %{"channels" => [%{"kind" => "text"}, %{"id" => channel_id, "kind" => "voice"}]} =
      json_response(authed(owner) |> get(~p"/api/communities/#{id}"), 200)

    %{owner: owner, id: id, channel_id: channel_id}
  end

  test "an invite shows its community's name and colour before signing in (ADR 0077)", %{
    owner: owner,
    id: id
  } do
    {:ok, _} =
      Nosilence.Communities.update_community(owner, id, %{"color" => "mint"})

    created = authed(owner) |> post(~p"/api/communities/#{id}/invites", %{})
    %{"url" => "http://app.test/invite?token=" <> token} = json_response(created, 201)

    stranger = fn ->
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> Map.put(:remote_ip, {10, 7, 7, 7})
    end

    assert %{"community" => community} =
             json_response(stranger.() |> post(~p"/api/invites/preview", %{token: token}), 200)

    assert community == %{"id" => id, "name" => "Ekip", "color" => "mint", "image" => nil}

    # Nothing else, and no joining without an account.
    assert json_response(stranger.() |> post(~p"/api/invites/preview", %{token: "nope"}), 422)

    assert stranger.() |> post(~p"/api/invites/accept", %{token: token}) |> Map.get(:status) ==
             401

    # Tokens cannot be tried in bulk from one address.
    for _ <- 1..3, do: stranger.() |> post(~p"/api/invites/preview", %{token: "nope"})
    limited = stranger.() |> post(~p"/api/invites/preview", %{token: token})
    assert json_response(limited, 429)["error"] =~ "Too many requests."
  end

  test "invite flow: owner creates a link, a new user previews and joins it", %{
    owner: owner,
    id: id
  } do
    created = authed(owner) |> post(~p"/api/communities/#{id}/invites", %{max_uses: 5})

    assert %{"url" => "http://app.test/invite?token=" <> token, "invite" => %{"max_uses" => 5}} =
             json_response(created, 201)

    friend = confirmed_user_fixture()
    preview = authed(friend) |> post(~p"/api/invites/preview", %{token: token})
    assert %{"community" => %{"name" => "Ekip"}} = json_response(preview, 200)

    # Before joining, the friend cannot see the community.
    assert json_response(authed(friend) |> get(~p"/api/communities/#{id}"), 404)

    accepted = authed(friend) |> post(~p"/api/invites/accept", %{token: token})
    assert %{"community" => %{"id" => ^id}} = json_response(accepted, 200)

    assert %{"communities" => [%{"id" => ^id, "role" => "member"}]} =
             json_response(authed(friend) |> get(~p"/api/communities"), 200)

    assert %{"members" => [%{"role" => "owner"}, %{"role" => "member"}]} =
             json_response(authed(friend) |> get(~p"/api/communities/#{id}/members"), 200)
  end

  test "places: every channel of the user's communities, with unread counts", %{
    owner: owner,
    id: id,
    channel_id: voice_id
  } do
    member = confirmed_user_fixture()
    {:ok, token, _} = Nosilence.Communities.create_invite(owner, id)
    {:ok, _} = Nosilence.Communities.accept_invite(member, token)

    %{"channels" => [%{"id" => text_id} | _]} =
      json_response(authed(owner) |> get(~p"/api/communities/#{id}"), 200)

    {:ok, _} =
      Nosilence.MessagingFixtures.send_text(owner, text_id, "hi @member", %{
        "mentions" => [member.id]
      })

    assert %{
             "communities" => [%{"id" => ^id, "name" => "Ekip", "color" => nil}],
             "channels" => [
               %{"id" => ^text_id, "kind" => "text", "unread" => 1, "mentions" => 1},
               %{"id" => ^voice_id, "kind" => "voice", "community_id" => ^id, "unread" => 0}
             ]
           } = json_response(authed(member) |> get(~p"/api/places"), 200)

    # Someone in no community has no places.
    assert %{"communities" => [], "channels" => []} =
             json_response(authed(confirmed_user_fixture()) |> get(~p"/api/places"), 200)
  end

  test "members cannot do owner things", %{owner: owner, id: id} do
    member = confirmed_user_fixture()
    {:ok, token, _} = Nosilence.Communities.create_invite(owner, id)
    {:ok, _} = Nosilence.Communities.accept_invite(member, token)

    assert json_response(authed(member) |> post(~p"/api/communities/#{id}/invites", %{}), 403)

    assert json_response(
             authed(member) |> post(~p"/api/communities/#{id}/channels", %{name: "x"}),
             403
           )

    assert json_response(authed(member) |> delete(~p"/api/communities/#{id}"), 403)
  end

  test "the owner turns sound effects off; members hear of it and calls carry it", %{
    owner: owner,
    id: id,
    channel_id: channel_id
  } do
    member = confirmed_user_fixture()
    {:ok, token, _} = Nosilence.Communities.create_invite(owner, id)
    {:ok, _} = Nosilence.Communities.accept_invite(member, token)
    room_with([])

    assert %{"sound_effects" => true} =
             json_response(
               authed(member) |> post(~p"/api/channels/#{channel_id}/voice-token", %{}),
               200
             )

    assert json_response(
             authed(member) |> patch(~p"/api/communities/#{id}", %{sound_effects: false}),
             403
           )

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(member.id))

    assert %{"community" => %{"name" => "Ekip", "sound_effects" => false}} =
             json_response(
               authed(owner) |> patch(~p"/api/communities/#{id}", %{sound_effects: false}),
               200
             )

    assert_receive %Phoenix.Socket.Broadcast{
      event: "sound_effects_changed",
      payload: %{sound_effects: false}
    }

    refute_receive %Phoenix.Socket.Broadcast{event: "community_renamed"}

    assert %{"community" => %{"sound_effects" => false}} =
             json_response(authed(member) |> get(~p"/api/communities/#{id}"), 200)

    assert %{"sound_effects" => false} =
             json_response(
               authed(member) |> post(~p"/api/channels/#{channel_id}/voice-token", %{}),
               200
             )
  end

  test "the owner picks the community's colour from the palette; members see it", %{
    owner: owner,
    id: id
  } do
    member = confirmed_user_fixture()
    {:ok, token, _} = Nosilence.Communities.create_invite(owner, id)
    {:ok, _} = Nosilence.Communities.accept_invite(member, token)

    assert %{"community" => %{"color" => nil}} =
             json_response(authed(member) |> get(~p"/api/communities/#{id}"), 200)

    assert json_response(
             authed(member) |> patch(~p"/api/communities/#{id}", %{color: "mint"}),
             403
           )

    assert %{"errors" => %{"color" => _}} =
             json_response(
               authed(owner) |> patch(~p"/api/communities/#{id}", %{color: "#ff0000"}),
               422
             )

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(member.id))

    assert %{"community" => %{"color" => "mint", "name" => "Ekip"}} =
             json_response(
               authed(owner) |> patch(~p"/api/communities/#{id}", %{color: "mint"}),
               200
             )

    assert_receive %Phoenix.Socket.Broadcast{
      event: "community_restyled",
      payload: %{color: "mint"}
    }

    assert %{"communities" => [%{"color" => "mint"}]} =
             json_response(authed(member) |> get(~p"/api/communities"), 200)

    # Back to the colour picked by its id.
    assert %{"community" => %{"color" => nil}} =
             json_response(
               authed(owner) |> patch(~p"/api/communities/#{id}", %{color: nil}),
               200
             )
  end

  test "voice token answers 404 for strangers and 409 when the channel is full",
       %{owner: owner, id: id, channel_id: channel_id} do
    stranger = confirmed_user_fixture()
    room_with([])

    assert json_response(
             authed(stranger) |> post(~p"/api/channels/#{channel_id}/voice-token", %{}),
             404
           )

    member = confirmed_user_fixture()
    {:ok, token, _} = Nosilence.Communities.create_invite(owner, id)
    {:ok, _} = Nosilence.Communities.accept_invite(member, token)

    room_with(for i <- 1..8, do: "u#{i}")
    full = authed(member) |> post(~p"/api/channels/#{channel_id}/voice-token", %{})
    assert json_response(full, 409)["error"] =~ "full"
  end

  test "invite tokens never appear in logged parameters" do
    assert Phoenix.Logger.filter_values(%{"token" => "secret-value"}) == %{
             "token" => "[FILTERED]"
           }
  end

  test "an invalid invite answers 422", %{owner: owner} do
    assert json_response(authed(owner) |> post(~p"/api/invites/accept", %{token: "nope"}), 422)
  end

  test "invite options are validated", %{owner: owner, id: id} do
    resp = authed(owner) |> post(~p"/api/communities/#{id}/invites", %{expires_in_hours: 10_000})
    assert json_response(resp, 422)["error"] =~ "expires_in_hours"
  end
end
