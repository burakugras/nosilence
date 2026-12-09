# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.IdentityTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures

  alias Nosilence.{Accounts, Events, Identity, Social}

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

  describe "verifying people" do
    setup %{user: user} do
      other = confirmed_user_fixture()
      {public, secret} = :crypto.generate_key(:eddsa, :ed25519)
      :ok = Identity.put(user, public)
      %{other: other, secret: secret}
    end

    defp sign(secret, message), do: :crypto.sign(:eddsa, :none, message, [secret, :ed25519])

    test "a record signed with the user's identity key is kept; a forged one is not", ctx do
      key = :crypto.strong_rand_bytes(32)
      message = Identity.verification_message(ctx.user.id, ctx.other.id, key)
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.user.id))

      assert :ok = Identity.verify(ctx.user, ctx.other.id, key, sign(ctx.secret, message))
      assert_receive %Phoenix.Socket.Broadcast{event: "verifications_changed"}
      assert [%{verified_id: id, identity_key: ^key}] = Identity.verifications(ctx.user)
      assert id == ctx.other.id

      {_, forger} = :crypto.generate_key(:eddsa, :ed25519)
      other_key = :crypto.strong_rand_bytes(32)
      forged = sign(forger, Identity.verification_message(ctx.user.id, ctx.other.id, other_key))
      assert {:error, _} = Identity.verify(ctx.user, ctx.other.id, other_key, forged)
      # Signed for someone else: not moved over.
      assert {:error, _} =
               Identity.verify(ctx.user, ctx.other.id, other_key, sign(ctx.secret, message))

      assert {:error, _} = Identity.verify(ctx.user, ctx.user.id, key, sign(ctx.secret, message))

      assert :ok = Identity.unverify(ctx.user, ctx.other.id)
      assert Identity.verifications(ctx.user) == []
    end

    test "steps pass only between people who share a place", ctx do
      message = %{"verification" => "v-12345678", "step" => "request", "data" => "eA=="}
      assert {:error, _} = Identity.relay_verification(ctx.user, ctx.other.id, message)

      fixture = Nosilence.CommunitiesFixtures.community_fixture(ctx.user, "Club")
      :ok = Nosilence.CommunitiesFixtures.join_fixture(ctx.user, fixture.community, ctx.other)
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.other.id))
      assert :ok = Identity.relay_verification(ctx.user, ctx.other.id, message)
      from = ctx.user.id

      assert_receive %Phoenix.Socket.Broadcast{
        event: "verify",
        payload: %{from: ^from, verification: "v-12345678", step: "request"}
      }

      :ok = Social.block(ctx.other, ctx.user.id)
      assert {:error, _} = Identity.relay_verification(ctx.user, ctx.other.id, message)
    end

    test "identity keys of people", ctx do
      assert Identity.keys_of([ctx.user.id, ctx.other.id, "nope"]) == %{
               ctx.user.id => Identity.get(ctx.user)
             }
    end
  end
end
