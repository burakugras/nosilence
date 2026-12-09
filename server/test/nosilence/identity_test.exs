# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.IdentityTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures

  alias Nosilence.{Accounts, Events, Identity}

  setup do
    %{user: confirmed_user_fixture()}
  end

  test "the first key stays; replacing it tells the user's devices", %{user: user} do
    first = :crypto.strong_rand_bytes(32)
    assert Identity.get(user) == nil
    assert :ok = Identity.put(user, first)
    assert Identity.get(user) == first
    assert {:error, :exists} = Identity.put(user, :crypto.strong_rand_bytes(32))
    assert {:error, {:invalid, "identity_key"}} = Identity.put(user, <<1, 2>>)

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(user.id))
    second = :crypto.strong_rand_bytes(32)
    assert :ok = Identity.put(user, second, replace: true)
    assert Identity.get(user) == second
    expected = Base.encode64(second)

    assert_receive %Phoenix.Socket.Broadcast{
      event: "identity_changed",
      payload: %{identity_key: ^expected}
    }
  end

  test "pairing messages go to the user's devices only, unread", %{user: user} do
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(user.id))
    message = %{"pairing" => "p-12345678", "step" => "request", "data" => "Y29tbWl0"}
    assert :ok = Identity.relay(user, message)

    assert_receive %Phoenix.Socket.Broadcast{
      event: "pairing",
      payload: %{pairing: "p-12345678", step: "request", data: "Y29tbWl0"}
    }

    assert {:error, {:invalid, "pairing"}} = Identity.relay(user, %{message | "step" => "steal"})
    assert {:error, {:invalid, "pairing"}} = Identity.relay(user, %{message | "pairing" => "p"})

    assert {:error, {:invalid, "data"}} =
             Identity.relay(user, %{message | "data" => String.duplicate("a", 300)})
  end

  test "the API", %{user: user} do
    conn =
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))

    assert %{"identity_key" => nil} = conn |> get(~p"/api/me/identity") |> json_response(200)
    key = Base.encode64(:crypto.strong_rand_bytes(32))
    assert conn |> post(~p"/api/me/identity", %{identity_key: key}) |> response(204)
    assert %{"identity_key" => ^key} = conn |> get(~p"/api/me/identity") |> json_response(200)

    other = Base.encode64(:crypto.strong_rand_bytes(32))
    assert conn |> post(~p"/api/me/identity", %{identity_key: other}) |> json_response(409)

    assert conn
           |> post(~p"/api/me/identity", %{identity_key: other, replace: true})
           |> response(204)

    assert conn |> post(~p"/api/me/identity", %{identity_key: "%%"}) |> json_response(422)

    assert conn
           |> post(~p"/api/me/pairing", %{pairing: "abcdefgh", step: "cancel"})
           |> response(204)

    # Only the user's own devices: no key for someone else.
    assert get(build_conn(), ~p"/api/me/identity") |> json_response(401)
  end
end
