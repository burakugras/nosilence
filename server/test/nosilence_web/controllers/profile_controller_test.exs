# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ProfileControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.WebpFixtures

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

  test "about me: seen by those who see the picture, in the data export", ctx do
    path = ~p"/api/users/#{ctx.owner.id}/bio"
    assert %{"bio" => nil} = authed(ctx.member) |> get(path) |> json_response(200)
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(ctx.owner.id))

    assert %{"user" => %{"bio" => "Games at night.\nGuitar."}} =
             authed(ctx.owner)
             |> put(~p"/api/me/bio", %{bio: "  Games at night.\r\nGuitar. "})
             |> json_response(200)

    assert_receive %Phoenix.Socket.Broadcast{
      event: "profile_changed",
      payload: %{bio: "Games at night.\nGuitar."}
    }

    assert %{"bio" => "Games at night.\nGuitar."} =
             authed(ctx.member) |> get(path) |> json_response(200)

    assert authed(confirmed_user_fixture()) |> get(path) |> response(404)
    assert authed(ctx.owner) |> get(~p"/api/users/nope/bio") |> response(404)

    owner = Nosilence.Repo.reload!(ctx.owner)
    assert Nosilence.Privacy.export(owner).profile.about_me =~ "Guitar"

    for bad <- [String.duplicate("a", 191), Enum.join(1..7, "\n"), "a\u202Eb"] do
      assert authed(ctx.owner) |> put(~p"/api/me/bio", %{bio: bad}) |> response(422)
    end

    assert authed(ctx.owner) |> put(~p"/api/me/bio", %{bio: 5}) |> response(422)

    assert %{"user" => %{"bio" => nil}} =
             authed(ctx.owner) |> put(~p"/api/me/bio", %{bio: " "}) |> json_response(200)
  end

  test "the communities both are in come with it, no others (ADR 0172)", ctx do
    # One only the owner is in, which stays theirs.
    community_fixture(ctx.owner)
    path = ~p"/api/users/#{ctx.owner.id}/bio"
    assert %{"communities" => [shared]} = authed(ctx.member) |> get(path) |> json_response(200)
    assert shared == ctx.community.id
  end

  test "a pattern and colour: only known ones; people lists carry it", ctx do
    assert %{"user" => %{"look" => "ring.mint"}} =
             authed(ctx.owner)
             |> put(~p"/api/me/look", %{look: "ring.mint"})
             |> json_response(200)

    assert %{"members" => members} =
             authed(ctx.member)
             |> get(~p"/api/communities/#{ctx.community.id}/members")
             |> json_response(200)

    assert Enum.find(members, &(&1["user_id"] == ctx.owner.id))["look"] == "ring.mint"

    for bad <- ["ring", "ring.red", "star.mint", "ring.mint.x", "", 3] do
      assert authed(ctx.owner) |> put(~p"/api/me/look", %{look: bad}) |> response(422)
    end

    assert %{"user" => %{"look" => nil}} =
             authed(ctx.owner) |> put(~p"/api/me/look", %{look: nil}) |> json_response(200)
  end

  test "upload, serve and remove a profile picture", ctx do
    image = lossless(128, 128)

    assert %{"user" => %{"avatar" => version}} =
             authed(ctx.owner)
             |> put(~p"/api/me/avatar", %{image: Base.encode64(image)})
             |> json_response(200)

    conn = authed(ctx.member) |> get(~p"/api/users/#{ctx.owner.id}/avatar?v=#{version}")
    assert response(conn, 200) == image
    assert get_resp_header(conn, "content-type") == ["image/webp"]
    assert get_resp_header(conn, "x-content-type-options") == ["nosniff"]
    assert ["default-src 'none'; sandbox"] = get_resp_header(conn, "content-security-policy")
    assert ["private, " <> _] = get_resp_header(conn, "cache-control")

    # Members lists and messages carry the version.
    assert %{"members" => members} =
             authed(ctx.member)
             |> get(~p"/api/communities/#{ctx.community.id}/members")
             |> json_response(200)

    assert Enum.find(members, &(&1["user_id"] == ctx.owner.id))["avatar"] == version

    stranger = confirmed_user_fixture()
    assert authed(stranger) |> get(~p"/api/users/#{ctx.owner.id}/avatar") |> response(404)

    assert %{"user" => %{"avatar" => nil}} =
             authed(ctx.owner) |> delete(~p"/api/me/avatar") |> json_response(200)

    assert authed(ctx.member) |> get(~p"/api/users/#{ctx.owner.id}/avatar") |> response(404)
  end

  test "refuses what is not a still WebP", ctx do
    for body <- [%{image: "not base64!"}, %{image: Base.encode64("GIF89a")}, %{}, %{image: 5}] do
      assert %{"error" => "the picture must be a still WebP" <> _} =
               authed(ctx.owner) |> put(~p"/api/me/avatar", body) |> json_response(422)
    end

    huge = Base.encode64(:binary.copy("A", 300 * 1024))

    assert %{"error" => "The picture is larger than 256 KB."} =
             authed(ctx.owner) |> put(~p"/api/me/avatar", %{image: huge}) |> json_response(413)
  end

  test "status", ctx do
    assert %{"user" => %{"status" => "dnd", "status_text" => "Focus", "status_expires_at" => nil}} =
             authed(ctx.owner)
             |> put(~p"/api/me/status", %{status: "dnd", text: "Focus"})
             |> json_response(200)

    assert %{"user" => %{"status" => "dnd", "status_text" => "Focus"}} =
             authed(ctx.owner) |> get(~p"/api/me") |> json_response(200)

    assert %{"errors" => %{"status" => _}} =
             authed(ctx.owner) |> put(~p"/api/me/status", %{status: "busy"}) |> json_response(422)
  end

  test "reactions and mentions through the API", ctx do
    ch = ctx.text_channel.id

    assert %{"message" => %{"id" => id, "mentions" => [mentioned], "reactions" => []}} =
             authed(ctx.owner)
             |> post(
               ~p"/api/channels/#{ch}/messages",
               sealed_body(ch, "hi @member", %{mentions: [ctx.member.id]})
             )
             |> json_response(201)

    assert mentioned == ctx.member.id

    assert authed(ctx.member)
           |> post(
             ~p"/api/channels/#{ch}/messages",
             sealed_body(ch, "@everyone", %{mention: "everyone"})
           )
           |> json_response(403)

    # The emoji travels in the address, percent-encoded.
    assert authed(ctx.member)
           |> put("/api/messages/#{id}/reactions/#{URI.encode("👍")}")
           |> response(204)

    assert %{"messages" => [%{"reactions" => [%{"emoji" => "👍", "count" => 1, "me" => true}]}]} =
             authed(ctx.member) |> get(~p"/api/channels/#{ch}/messages") |> json_response(200)

    assert %{"error" => "invalid emoji"} =
             authed(ctx.member) |> put("/api/messages/#{id}/reactions/x") |> json_response(422)

    assert authed(ctx.member)
           |> delete("/api/messages/#{id}/reactions/#{URI.encode("👍")}")
           |> response(204)

    assert %{"messages" => [%{"reactions" => []}]} =
             authed(ctx.member) |> get(~p"/api/channels/#{ch}/messages") |> json_response(200)
  end

  test "the desktop app may use PUT and PATCH", _ctx do
    conn =
      build_conn()
      |> put_req_header("origin", "http://desktop.test")
      |> options("/api/me/status")

    assert ["GET, POST, PUT, PATCH, DELETE"] =
             get_resp_header(conn, "access-control-allow-methods")
  end

  test "notification settings, mention counts and who reacted (ADR 0018)", ctx do
    ch = ctx.text_channel.id
    c = ctx.community.id

    assert authed(ctx.member)
           |> put("/api/notification-settings/community/#{c}", %{level: "mentions"})
           |> response(204)

    assert %{"settings" => [%{"type" => "community", "level" => "mentions"}]} =
             authed(ctx.member) |> get(~p"/api/notification-settings") |> json_response(200)

    assert authed(ctx.member)
           |> delete("/api/notification-settings/community/#{c}")
           |> response(204)

    assert %{"settings" => []} =
             authed(ctx.member) |> get(~p"/api/notification-settings") |> json_response(200)

    {:ok, m} =
      send_text(ctx.owner, ch, "hi @member", %{
        "mentions" => [ctx.member.id]
      })

    assert %{"communities" => [%{"unread" => 1, "mentions" => 1}]} =
             authed(ctx.member) |> get(~p"/api/communities") |> json_response(200)

    assert %{"channels" => channels} =
             authed(ctx.member) |> get(~p"/api/communities/#{c}") |> json_response(200)

    assert %{"mentions" => 1, "unread" => 1} = Enum.find(channels, &(&1["id"] == ch))

    :ok = Nosilence.Messaging.react(ctx.member, m.id, "👍", true)

    assert %{"names" => ["Member"], "total" => 1} =
             authed(ctx.owner)
             |> get("/api/messages/#{m.id}/reactions/#{URI.encode("👍")}")
             |> json_response(200)
  end

  test "a new display name: trimmed, kept, told to the communities (ADR 0106)", ctx do
    NosilenceWeb.Endpoint.subscribe("community:" <> ctx.community.id)

    assert %{"user" => %{"display_name" => "Burak"}} =
             authed(ctx.member)
             |> put(~p"/api/me/display_name", %{display_name: "  Burak  "})
             |> json_response(200)

    assert Nosilence.Repo.get!(Nosilence.Accounts.User, ctx.member.id).display_name == "Burak"
    member_id = ctx.member.id

    assert_receive %Phoenix.Socket.Broadcast{
      event: "member_updated",
      payload: %{user_id: ^member_id}
    }

    for bad <- ["", "   ", String.duplicate("a", 200), "a\u200Bb"] do
      assert %{"errors" => %{"display_name" => _}} =
               authed(ctx.member)
               |> put(~p"/api/me/display_name", %{display_name: bad})
               |> json_response(422)
    end

    assert authed(ctx.member) |> put(~p"/api/me/display_name", %{}) |> json_response(422)
    assert Nosilence.Repo.get!(Nosilence.Accounts.User, ctx.member.id).display_name == "Burak"
  end

  test "the account's language: one of the four, kept and given back (ADR 0084)", ctx do
    assert %{"user" => %{"locale" => nil}} =
             authed(ctx.owner) |> get(~p"/api/me") |> json_response(200)

    assert %{"user" => %{"locale" => "tr"}} =
             authed(ctx.owner) |> put(~p"/api/me/locale", %{locale: "tr"}) |> json_response(200)

    assert Nosilence.Repo.get!(Nosilence.Accounts.User, ctx.owner.id).locale == "tr"

    for bad <- ["fr", "", nil] do
      assert authed(ctx.owner) |> put(~p"/api/me/locale", %{locale: bad}) |> json_response(422)
    end

    assert Nosilence.Repo.get!(Nosilence.Accounts.User, ctx.owner.id).locale == "tr"
  end
end
