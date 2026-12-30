# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.GroupKeysTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Escrow, GroupKeys, Keys}

  # An account key pair as the app makes it (ADR 0029); only its size matters here.
  defp give_keys(user, byte), do: give_keys(user, :binary.copy(<<byte>>, 64), :x)

  defp give_keys(user, public_key, _) do
    {:ok, _} =
      Keys.put(user, %{
        "public_key" => public_key,
        "escrow" => "sealed to the escrow"
      })

    user
  end

  # A version's key sealed to the escrow, as the app does (ADR 0032).
  defp escrow(place, version, raw \\ :binary.copy(<<9>>, 32)),
    do: Escrow.seal_to(Escrow.public_key(), raw, GroupKeys.escrow_context(place, version))

  defp create(user, place, version),
    do: GroupKeys.create_version(user, place, version, escrow(place, version))

  # As versions were before the escrow: only members' apps have the key.
  defp before_escrow(place, version, envelopes) do
    {:community, id} = place
    key = Repo.insert!(%GroupKeys.Key{community_id: id, version: version})

    for {user, public_key, {sealed, signature}} <- envelopes do
      Repo.insert!(%GroupKeys.Envelope{
        key_id: key.id,
        user_id: user.id,
        sealed: sealed,
        signature: signature,
        sealed_by: user.id,
        recipient_public_key: public_key
      })
    end

    :ok
  end

  defp public(byte), do: :binary.copy(<<byte>>, 64)

  defp envelope(byte), do: {:binary.copy(<<byte>>, 80), :binary.copy(<<byte>>, 64)}

  setup do
    owner = confirmed_user_fixture() |> give_keys(1)
    member = confirmed_user_fixture() |> give_keys(2)
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  test "a member's app makes version 1; the server gives it to every member", ctx do
    id = ctx.community.id
    place = {:community, id}
    assert {nil, false} = GroupKeys.current(place)
    assert {:error, :stale_key} = create(ctx.owner, place, 2)
    :ok = create(ctx.owner, place, 1)

    assert {1, false} = GroupKeys.current(place)

    for user <- [ctx.owner, ctx.member] do
      {:ok, state} = GroupKeys.state(user, place)
      assert [%{version: 1, sealed_by: nil, sealer_public_key: key}] = state.envelopes
      assert key == Escrow.public_key()
      assert state.pending == []
    end

    # Someone else's app was first: the second gets stale_key and asks again.
    assert {:error, :stale_key} = create(ctx.member, place, 1)

    # Strangers see nothing.
    assert {:error, :not_found} = GroupKeys.state(confirmed_user_fixture(), place)
  end

  # A changed app (ADR 0191).
  test "a member can neither make versions at will nor touch another's envelope", ctx do
    place = {:community, ctx.community.id}

    # Not a key, or not one the escrow opens.
    for bad <- [escrow(place, 1, "short"), escrow(place, 2), :binary.copy(<<0>>, 92), "x"],
        do:
          assert(
            {:error, {:invalid, "escrow"}} = GroupKeys.create_version(ctx.member, place, 1, bad)
          )

    :ok = create(ctx.owner, place, 1)
    assert {:error, :stale_key} = create(ctx.member, place, 2)

    {:ok, %{envelopes: mine}} = GroupKeys.state(ctx.owner, place)
    {:ok, _} = GroupKeys.state(ctx.member, place)
    {s, sig} = envelope(7)

    assert {:error, {:invalid, "envelopes"}} =
             GroupKeys.share(ctx.member, place, [{ctx.owner.id, 1, s, sig}])

    assert {:ok, %{envelopes: ^mine}} = GroupKeys.state(ctx.owner, place)
  end

  test "of a version from before the escrow, only what a member cannot open is replaced", ctx do
    place = {:community, ctx.community.id}

    before_escrow(place, 1, [
      {ctx.owner, public(1), envelope(1)},
      {ctx.member, public(2), envelope(2)}
    ])

    {s, sig} = envelope(7)
    :ok = GroupKeys.share(ctx.member, place, [{ctx.owner.id, 1, s, sig}])
    {good, _} = envelope(1)
    assert {:ok, %{envelopes: [%{sealed: ^good}]}} = GroupKeys.state(ctx.owner, place)

    # Sealed to an account key since changed.
    Repo.update_all(Nosilence.Keys.AccountKeys, set: [public_key: public(8)])
    :ok = GroupKeys.share(ctx.member, place, [{ctx.owner.id, 1, s, sig}])
    assert {:ok, %{envelopes: [%{sealed: ^s}]}} = GroupKeys.state(ctx.owner, place)
  end

  test "a new member gets the versions from the escrow as soon as their app asks", ctx do
    place = {:community, ctx.community.id}
    raw = :binary.copy(<<42>>, 32)

    :ok = GroupKeys.create_version(ctx.owner, place, 1, escrow(place, 1, raw))

    # A real X25519 key, to open what the server seals.
    {x_public, x_secret} = :crypto.generate_key(:ecdh, :x25519)
    newcomer = confirmed_user_fixture() |> give_keys(x_public <> :binary.copy(<<0>>, 32), :x)
    :ok = join_fixture(ctx.owner, ctx.community, newcomer)

    # An escrowed version is the server's to give: members' apps are not asked.
    assert {:ok, %{pending: []}} = GroupKeys.state(ctx.member, place)

    {:ok, theirs} = GroupKeys.state(newcomer, place)

    assert [%{version: 1, sealed_by: nil, sealed: sealed, signature: sig, sealer_public_key: k}] =
             theirs.envelopes

    assert k == Escrow.public_key()
    context = GroupKeys.envelope_context(place, 1, newcomer.id)
    <<_x::binary-32, ed_public::binary-32>> = k
    assert :crypto.verify(:eddsa, :none, context <> sealed, sig, [ed_public, :ed25519])

    <<ephemeral::binary-32, nonce::binary-12, rest::binary>> = sealed
    shared = :crypto.compute_key(:ecdh, ephemeral, x_secret, :x25519)
    prk = :crypto.mac(:hmac, :sha256, ephemeral <> x_public, shared)
    key = :crypto.mac(:hmac, :sha256, prk, "nosilence sealed box v1" <> <<1>>)
    size = byte_size(rest) - 16
    <<body::binary-size(^size), tag::binary-16>> = rest

    assert ^raw =
             :crypto.crypto_one_time_aead(:aes_256_gcm, key, nonce, body, context, tag, false)

    assert {:ok, %{pending: []}} = GroupKeys.state(ctx.member, place)
  end

  test "a version made before the escrow: members' apps give it, and seal it to the escrow once",
       ctx do
    place = {:community, ctx.community.id}

    before_escrow(place, 1, [
      {ctx.owner, public(1), envelope(1)},
      {ctx.member, public(2), envelope(2)}
    ])

    newcomer = confirmed_user_fixture() |> give_keys(5)
    :ok = join_fixture(ctx.owner, ctx.community, newcomer)
    {:ok, theirs} = GroupKeys.state(newcomer, place)
    assert theirs.envelopes == []

    assert {:ok, %{pending: [%{versions: [1]}], missing_escrow: [1]}} =
             GroupKeys.state(ctx.member, place)

    {s, sig} = envelope(6)

    assert {:error, {:invalid, "envelopes"}} =
             GroupKeys.share(newcomer, place, [{newcomer.id, 1, s, sig}])

    :ok = GroupKeys.share(ctx.member, place, [{newcomer.id, 1, s, sig}])
    {:ok, theirs} = GroupKeys.state(newcomer, place)
    assert [%{version: 1, sealed: ^s}] = theirs.envelopes

    # Sealed to the escrow by a holder; a wrong box or a non-holder is refused.
    assert {:error, {:invalid, "escrow"}} = GroupKeys.set_escrow(ctx.member, place, 1, "nope")

    assert {:error, :not_found} =
             GroupKeys.set_escrow(confirmed_user_fixture(), place, 1, escrow(place, 1))

    :ok = GroupKeys.set_escrow(ctx.member, place, 1, escrow(place, 1))
    assert {:ok, %{missing_escrow: []}} = GroupKeys.state(ctx.member, place)
  end

  test "after someone leaves or is removed, sending needs the next version", ctx do
    id = ctx.community.id
    place = {:community, id}
    # Before the first version there is nothing to change.
    {:ok, _} = Communities.remove_member(ctx.owner, id, ctx.member.id)
    assert {nil, false} = GroupKeys.current(place)

    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)

    :ok = create(ctx.owner, place, 1)

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(id))
    :ok = Communities.leave_community(ctx.member, id)
    assert_receive %Phoenix.Socket.Broadcast{event: "key_rotation_needed"}
    assert {1, true} = GroupKeys.current(place)

    # The next version goes only to who is still there.
    :ok = create(ctx.owner, place, 2)
    assert_receive %Phoenix.Socket.Broadcast{event: "key_changed", payload: %{version: 2}}
    assert {2, false} = GroupKeys.current(place)
  end

  describe "conversations (ADR 0031)" do
    setup ctx do
      username_fixture(ctx.owner, "owner")
      member = username_fixture(ctx.member, "member")
      third = confirmed_user_fixture() |> give_keys(3)
      third_name = username_fixture(third, "third")

      for {other, name} <- [{ctx.member, member}, {third, third_name}] do
        {:ok, :requested} = Nosilence.Social.request_friend(ctx.owner, name)
        :ok = Nosilence.Social.accept_friend(other, ctx.owner.id)
      end

      {:ok, group} = Nosilence.Social.create_group(ctx.owner, [ctx.member.id, third.id], "G")
      %{group: group, third: third}
    end

    test "members only; someone added is pending; leaving makes the next version due", ctx do
      place = {:conversation, ctx.group.id}

      assert {:error, :not_found} = GroupKeys.state(confirmed_user_fixture(), place)

      :ok = create(ctx.owner, place, 1)

      # Each member hears key events on their own topic.
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(ctx.member.id))
      :ok = Nosilence.Social.remove_member(ctx.third, ctx.group.id, ctx.third.id)

      assert_receive %Phoenix.Socket.Broadcast{
        event: "conversation_key_rotation_needed",
        payload: %{conversation_id: id}
      }

      assert id == ctx.group.id
      assert {1, true} = GroupKeys.current(place)

      # Someone new is added: pending until a member's app gives them version 1.
      fourth = confirmed_user_fixture() |> give_keys(4)

      {:ok, :requested} =
        Nosilence.Social.request_friend(ctx.owner, username_fixture(fourth, "fourth"))

      :ok = Nosilence.Social.accept_friend(fourth, ctx.owner.id)
      :ok = Nosilence.Social.add_members(ctx.owner, ctx.group.id, [fourth.id])
      assert_receive %Phoenix.Socket.Broadcast{event: "conversation_keys_needed"}
      # The server gives them version 1 from the escrow when their app asks.
      assert {:ok, %{pending: []}} = GroupKeys.state(ctx.member, place)
      assert {:ok, %{envelopes: [%{version: 1, sealed_by: nil}]}} = GroupKeys.state(fourth, place)
    end

    test "deleting an account leaves its groups, with a new key due", ctx do
      place = {:conversation, ctx.group.id}

      :ok = create(ctx.owner, place, 1)

      :ok = Nosilence.Social.leave_all_groups(ctx.third)
      assert {1, true} = GroupKeys.current(place)
      assert {:ok, %{members: members}} = GroupKeys.state(ctx.owner, place)
      refute Map.has_key?(members, ctx.third.id)
    end
  end
end
