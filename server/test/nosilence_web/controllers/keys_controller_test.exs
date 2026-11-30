# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.KeysControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures

  alias Nosilence.Accounts

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  defp keys(byte, secret \\ "password") do
    %{
      public_key: Base.encode64(:binary.copy(<<byte>>, 64)),
      vault: Base.encode64(:binary.copy(<<byte>>, 100)),
      vault_salt: Base.encode64(:binary.copy(<<byte>>, 16)),
      vault_secret: secret
    }
  end

  describe "the login salt (ADR 0029)" do
    test "is the account's own, and made up but stable for unknown emails" do
      user = confirmed_user_fixture()

      salt = fn email ->
        build_conn()
        |> put_req_header("content-type", "application/json")
        |> post(~p"/api/session/salt", %{email: email})
      end

      assert %{"key_salt" => real} = json_response(salt.(user.email), 200)
      assert real == key_salt()

      assert %{"key_salt" => fake} = json_response(salt.("nobody@example.com"), 200)
      assert byte_size(Base.decode64!(fake)) == 16
      assert fake != real
      assert json_response(salt.(" Nobody@Example.com "), 200)["key_salt"] == fake
    end
  end

  describe "account keys" do
    test "are stored once, returned to their owner, and replaced only on purpose" do
      user = confirmed_user_fixture()
      assert json_response(authed(user) |> get(~p"/api/me/keys"), 404)

      assert %{"keys" => stored} =
               authed(user) |> put(~p"/api/me/keys", keys(1)) |> json_response(200)

      assert stored == keys(1) |> Map.new(fn {k, v} -> {to_string(k), v} end)
      assert %{"keys" => ^stored} = authed(user) |> get(~p"/api/me/keys") |> json_response(200)

      assert json_response(authed(user) |> put(~p"/api/me/keys", keys(2)), 409)

      assert %{"keys" => %{"public_key" => replaced}} =
               authed(user)
               |> put(~p"/api/me/keys", Map.put(keys(2, "message_password"), :replace, true))
               |> json_response(200)

      assert replaced == keys(2).public_key
      # Another account has none of them.
      assert json_response(authed(confirmed_user_fixture()) |> get(~p"/api/me/keys"), 404)
    end

    test "must have the right sizes and a known secret" do
      user = confirmed_user_fixture()
      bad = %{keys(1) | public_key: Base.encode64("short")}

      assert %{"errors" => %{"public_key" => _}} =
               authed(user) |> put(~p"/api/me/keys", bad) |> json_response(422)

      assert %{"errors" => %{"vault_secret" => _}} =
               authed(user) |> put(~p"/api/me/keys", keys(1, "pin")) |> json_response(422)

      assert json_response(authed(user) |> put(~p"/api/me/keys", %{keys(1) | vault: "%%"}), 422)
    end
  end
end
