# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityStickerControllerTest do
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.Accounts
  alias Nosilence.CommunityEmoji
  alias Nosilence.Storage.Memory

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  test "upload link, finish, list, delete; members may only list" do
    owner = confirmed_user_fixture()
    member = confirmed_user_fixture()
    %{community: c} = community_fixture(owner)
    :ok = join_fixture(owner, c, member)

    %{"id" => id} =
      authed(owner)
      |> post(~p"/api/communities/#{c.id}/stickers", %{bytes: 300_000})
      |> json_response(201)

    Memory.put(CommunityEmoji.key(id), 300_000)

    %{"sticker" => %{"id" => ^id}} =
      authed(owner)
      |> put(~p"/api/communities/#{c.id}/stickers/#{id}", %{ciphertext: "YQ==", key_version: 1})
      |> json_response(200)

    assert %{"stickers" => [%{"id" => ^id, "url" => _}], "max" => 30} =
             authed(member) |> get(~p"/api/communities/#{c.id}/stickers") |> json_response(200)

    # Not an emoji.
    assert %{"emoji" => []} =
             authed(member) |> get(~p"/api/communities/#{c.id}/emoji") |> json_response(200)

    assert authed(member)
           |> post(~p"/api/communities/#{c.id}/stickers", %{bytes: 900})
           |> response(403)

    assert %{"error" => "A sticker can be at most 512 KB."} =
             authed(owner)
             |> post(~p"/api/communities/#{c.id}/stickers", %{bytes: 600_000})
             |> json_response(413)

    assert authed(owner) |> delete(~p"/api/communities/#{c.id}/stickers/#{id}") |> response(204)

    assert %{"stickers" => []} =
             authed(member) |> get(~p"/api/communities/#{c.id}/stickers") |> json_response(200)
  end
end
