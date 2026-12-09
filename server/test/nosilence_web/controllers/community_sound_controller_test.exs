# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunitySoundControllerTest do
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.Accounts
  alias Nosilence.CommunitySounds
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

    %{"id" => id, "upload_url" => "memory://upload/s/" <> _} =
      authed(owner)
      |> post(~p"/api/communities/#{c.id}/sounds", %{bytes: 900})
      |> json_response(201)

    Memory.put(CommunitySounds.key(id), 900)

    %{"sound" => %{"id" => ^id, "key_version" => 1}} =
      authed(owner)
      |> put(~p"/api/communities/#{c.id}/sounds/#{id}", %{ciphertext: "YQ==", key_version: 1})
      |> json_response(200)

    assert %{"sounds" => [%{"id" => ^id, "url" => _}], "max" => 24} =
             authed(member) |> get(~p"/api/communities/#{c.id}/sounds") |> json_response(200)

    assert authed(member)
           |> post(~p"/api/communities/#{c.id}/sounds", %{bytes: 900})
           |> response(403)

    assert %{"error" => "A sound can be at most 5 seconds."} =
             authed(owner)
             |> post(~p"/api/communities/#{c.id}/sounds", %{bytes: 300_000})
             |> json_response(413)

    assert authed(owner) |> delete(~p"/api/communities/#{c.id}/sounds/#{id}") |> response(204)

    assert %{"sounds" => []} =
             authed(member) |> get(~p"/api/communities/#{c.id}/sounds") |> json_response(200)
  end
end
