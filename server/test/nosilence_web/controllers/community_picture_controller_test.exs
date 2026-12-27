# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityPictureControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.WebpFixtures

  alias Nosilence.{Accounts, Communities, Events, Repo}
  alias Nosilence.Communities.Picture

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  defp upload(user, id, image),
    do: authed(user) |> put(~p"/api/communities/#{id}/picture", %{image: Base.encode64(image)})

  setup do
    owner = confirmed_user_fixture()
    member = confirmed_user_fixture()
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    %{owner: owner, member: member, id: fixture.community.id}
  end

  test "the owner sets it; members load it and hear of it", %{
    owner: owner,
    member: member,
    id: id
  } do
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(member.id))
    image = lossless(128, 128)

    assert %{"community" => %{"picture" => version}} =
             json_response(upload(owner, id, image), 200)

    assert_receive %Phoenix.Socket.Broadcast{
      event: "community_restyled",
      payload: %{community_id: ^id, picture: ^version, color: nil}
    }

    conn = authed(member) |> get(~p"/api/communities/#{id}/picture?v=#{version}")
    assert response(conn, 200) == image
    assert get_resp_header(conn, "content-type") == ["image/webp"]
    assert get_resp_header(conn, "x-content-type-options") == ["nosniff"]
    assert ["default-src 'none'; sandbox"] = get_resp_header(conn, "content-security-policy")
    assert ["private, " <> _] = get_resp_header(conn, "cache-control")

    for path <- [~p"/api/communities", ~p"/api/places"] do
      assert %{"communities" => [%{"picture" => ^version}]} =
               json_response(authed(member) |> get(path), 200)
    end

    assert %{"community" => %{"picture" => ^version}} =
             json_response(authed(member) |> get(~p"/api/communities/#{id}"), 200)
  end

  test "removed: the mark again, and a later picture gets a version of its own",
       %{owner: owner, member: member, id: id} do
    %{"community" => %{"picture" => first}} = json_response(upload(owner, id, lossless()), 200)

    assert %{"community" => %{"picture" => nil}} =
             json_response(authed(owner) |> delete(~p"/api/communities/#{id}/picture"), 200)

    assert authed(member) |> get(~p"/api/communities/#{id}/picture") |> response(404)
    refute Repo.get(Picture, id)

    # Removing what is not there is fine.
    assert authed(owner) |> delete(~p"/api/communities/#{id}/picture") |> response(200)

    assert %{"community" => %{"picture" => second}} =
             json_response(upload(owner, id, lossless(64, 64)), 200)

    assert first > 1_000 and second >= first
  end

  test "only the owner changes it, only members and invited people see it",
       %{owner: owner, member: member, id: id} do
    assert upload(member, id, lossless()) |> response(403)
    image = lossless(32, 32)
    assert upload(owner, id, image) |> response(200)
    assert authed(member) |> delete(~p"/api/communities/#{id}/picture") |> response(403)

    stranger = confirmed_user_fixture()
    assert upload(stranger, id, lossless()) |> response(404)
    assert authed(stranger) |> get(~p"/api/communities/#{id}/picture") |> response(404)
    assert build_conn() |> get(~p"/api/communities/#{id}/picture") |> response(401)

    {:ok, token, _} = Communities.create_invite(owner, id)

    assert %{"community" => %{"image" => encoded}} =
             build_conn()
             |> put_req_header("content-type", "application/json")
             |> post(~p"/api/invites/preview", %{token: token})
             |> json_response(200)

    assert Base.decode64!(encoded) == image
  end

  test "anything but a small still WebP is refused", %{owner: owner, id: id} do
    assert upload(owner, id, lossless(257, 256)) |> response(422)
    assert upload(owner, id, "<svg onload=alert(1)>") |> response(422)
    assert upload(owner, id, :binary.copy("a", 256 * 1024 + 1)) |> response(413)

    assert authed(owner)
           |> put(~p"/api/communities/#{id}/picture", %{image: "not base64!"})
           |> response(422)

    assert authed(owner) |> put(~p"/api/communities/#{id}/picture", %{}) |> response(422)
  end

  test "it goes with the community", %{owner: owner, id: id} do
    assert upload(owner, id, lossless()) |> response(200)
    Repo.delete!(Repo.get!(Communities.Community, id))
    refute Repo.get(Picture, id)
  end
end
