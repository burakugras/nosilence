# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.AttachmentControllerTest do
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures

  alias Nosilence.Accounts

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  test "an upload link for the encrypted size, the usage, and the size limit" do
    user = confirmed_user_fixture()

    assert %{"id" => _, "upload_url" => "memory://upload/" <> _} =
             authed(user) |> post(~p"/api/attachments", %{bytes: 1234}) |> json_response(201)

    assert %{"used" => 1234, "quota" => quota} =
             authed(user) |> get(~p"/api/attachments/usage") |> json_response(200)

    assert quota == 2 * 1024 * 1024 * 1024

    assert %{"error" => "A file can be at most 25 MB."} =
             authed(user)
             |> post(~p"/api/attachments", %{bytes: 40 * 1024 * 1024})
             |> json_response(413)
  end
end
