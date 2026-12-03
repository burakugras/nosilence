# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityEmojiControllerTest do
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

    %{"id" => id, "upload_url" => "memory://upload/e/" <> _} =
      authed(owner)
      |> post(~p"/api/communities/#{c.id}/emoji", %{bytes: 900})
      |> json_response(201)

    Memory.put(CommunityEmoji.key(id), 900)

    %{"emoji" => %{"id" => ^id, "key_version" => 1}} =
      authed(owner)
      |> put(~p"/api/communities/#{c.id}/emoji/#{id}", %{ciphertext: "YQ==", key_version: 1})
      |> json_response(200)

    assert %{"emoji" => [%{"id" => ^id, "url" => _}], "max" => 50} =
             authed(member) |> get(~p"/api/communities/#{c.id}/emoji") |> json_response(200)

    assert authed(member)
           |> post(~p"/api/communities/#{c.id}/emoji", %{bytes: 900})
           |> response(403)

    assert %{"error" => "An emoji picture can be at most 64 KB."} =
             authed(owner)
             |> post(~p"/api/communities/#{c.id}/emoji", %{bytes: 100_000})
             |> json_response(413)

    assert authed(owner) |> delete(~p"/api/communities/#{c.id}/emoji/#{id}") |> response(204)

    assert %{"emoji" => []} =
             authed(member) |> get(~p"/api/communities/#{c.id}/emoji") |> json_response(200)
  end
end
