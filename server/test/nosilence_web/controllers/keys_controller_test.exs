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

  defp keys(byte) do
    %{
      public_key: Base.encode64(:binary.copy(<<byte>>, 64)),
      escrow: Base.encode64(:binary.copy(<<byte>>, 120)),
      vault: Base.encode64(:binary.copy(<<byte>>, 100)),
      vault_salt: Base.encode64(:binary.copy(<<byte>>, 16)),
      vault_secret: "password"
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

      expected = keys(1) |> Map.delete(:escrow) |> Map.new(fn {k, v} -> {to_string(k), v} end)
      assert Map.delete(stored, "has_escrow") == expected and stored["has_escrow"]
      assert %{"keys" => ^stored} = authed(user) |> get(~p"/api/me/keys") |> json_response(200)

      assert json_response(authed(user) |> put(~p"/api/me/keys", keys(2)), 409)

      # Replaced without a vault (an account without a password keeps none).
      no_vault =
        keys(2) |> Map.drop([:vault, :vault_salt, :vault_secret]) |> Map.put(:replace, true)

      assert %{"keys" => %{"public_key" => replaced, "vault" => nil}} =
               authed(user) |> put(~p"/api/me/keys", no_vault) |> json_response(200)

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
               authed(user)
               |> put(~p"/api/me/keys", %{keys(1) | vault_secret: "pin"})
               |> json_response(422)

      assert %{"errors" => %{"escrow" => _}} =
               authed(user)
               |> put(~p"/api/me/keys", Map.delete(keys(1), :escrow))
               |> json_response(422)

      assert json_response(authed(user) |> put(~p"/api/me/keys", %{keys(1) | vault: "%%"}), 422)
    end
  end

  describe "the escrow (ADR 0032)" do
    test "gives a signed-in user their secret keys back, whatever happened to the password" do
      user = confirmed_user_fixture()
      secret = :crypto.strong_rand_bytes(64)

      sealed =
        Nosilence.Escrow.seal_to(
          Nosilence.Escrow.public_key(),
          secret,
          Nosilence.Keys.escrow_context(user.id)
        )

      assert json_response(authed(user) |> post(~p"/api/me/keys/recover"), 404)
      body = %{keys(1) | escrow: Base.encode64(sealed)}
      assert authed(user) |> put(~p"/api/me/keys", body) |> json_response(200)

      assert %{"secret" => got} =
               authed(user) |> post(~p"/api/me/keys/recover") |> json_response(200)

      assert Base.decode64!(got) == secret
      # Another account's escrow does not open as this one's.
      other = confirmed_user_fixture()
      assert authed(other) |> put(~p"/api/me/keys", body) |> json_response(200)
      assert json_response(authed(other) |> post(~p"/api/me/keys/recover"), 404)

      assert %{"public_key" => key} =
               authed(user) |> get(~p"/api/keys/escrow") |> json_response(200)

      assert Base.decode64!(key) == Nosilence.Escrow.public_key()
    end
  end
end
