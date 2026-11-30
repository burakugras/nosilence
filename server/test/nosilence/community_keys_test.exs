# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityKeysTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, CommunityKeys, Keys}

  # An account key pair as the app makes it (ADR 0029); only its size matters here.
  defp give_keys(user, byte) do
    {:ok, _} =
      Keys.put(user, %{
        "public_key" => :binary.copy(<<byte>>, 64),
        "vault" => "sealed",
        "vault_salt" => :binary.copy(<<0>>, 16),
        "vault_secret" => "password"
      })

    user
  end

  defp envelope(byte), do: {:binary.copy(<<byte>>, 80), :binary.copy(<<byte>>, 64)}

  setup do
    owner = confirmed_user_fixture() |> give_keys(1)
    member = confirmed_user_fixture() |> give_keys(2)
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  test "a member's app makes version 1 for every member with keys; each gets their own", ctx do
    id = ctx.community.id
    assert {nil, false} = CommunityKeys.current(id)

    # Every member with account keys must get one, no one else.
    assert {:error, :stale_key} =
             CommunityKeys.create_version(ctx.owner, id, 1, %{ctx.owner.id => envelope(1)})

    assert {:error, :stale_key} =
             CommunityKeys.create_version(ctx.owner, id, 2, %{
               ctx.owner.id => envelope(1),
               ctx.member.id => envelope(2)
             })

    :ok =
      CommunityKeys.create_version(ctx.owner, id, 1, %{
        ctx.owner.id => envelope(1),
        ctx.member.id => envelope(2)
      })

    assert {1, false} = CommunityKeys.current(id)
    {:ok, state} = CommunityKeys.state(ctx.member, id)

    assert [%{version: 1, sealed: sealed, sealed_by: by, sealer_public_key: key}] =
             state.envelopes

    assert sealed == elem(envelope(2), 0) and by == ctx.owner.id
    assert key == :binary.copy(<<1>>, 64)
    assert state.pending == []

    # Someone else's app was first: the second gets stale_key and asks again.
    assert {:error, :stale_key} =
             CommunityKeys.create_version(ctx.member, id, 1, %{
               ctx.owner.id => envelope(3),
               ctx.member.id => envelope(4)
             })

    # Strangers see nothing.
    assert {:error, :not_found} = CommunityKeys.state(confirmed_user_fixture(), id)
  end

  test "a new member is pending until a member's app gives them the versions", ctx do
    id = ctx.community.id

    :ok =
      CommunityKeys.create_version(ctx.owner, id, 1, %{
        ctx.owner.id => envelope(1),
        ctx.member.id => envelope(2)
      })

    newcomer = confirmed_user_fixture() |> give_keys(5)
    :ok = join_fixture(ctx.owner, ctx.community, newcomer)

    {:ok, state} = CommunityKeys.state(ctx.member, id)
    assert [%{user_id: user_id, versions: [1]}] = state.pending
    assert user_id == newcomer.id

    # Nothing to give before holding a version; only members receive.
    {:ok, theirs} = CommunityKeys.state(newcomer, id)
    assert theirs.envelopes == [] and theirs.pending == []

    {s, sig} = envelope(6)

    assert {:error, {:invalid, "envelopes"}} =
             CommunityKeys.share(newcomer, id, [{newcomer.id, 1, s, sig}])

    assert {:error, {:invalid, "envelopes"}} =
             CommunityKeys.share(ctx.member, id, [{confirmed_user_fixture().id, 1, s, sig}])

    :ok = CommunityKeys.share(ctx.member, id, [{newcomer.id, 1, s, sig}])
    {:ok, theirs} = CommunityKeys.state(newcomer, id)
    assert [%{version: 1, sealed: ^s}] = theirs.envelopes
    assert {:ok, %{pending: []}} = CommunityKeys.state(ctx.member, id)

    # New account keys (they started over): pending again until sealed anew.
    {:ok, _} =
      Keys.put(
        newcomer,
        %{
          "public_key" => :binary.copy(<<7>>, 64),
          "vault" => "sealed",
          "vault_salt" => :binary.copy(<<0>>, 16),
          "vault_secret" => "password"
        },
        replace: true
      )

    assert {:ok, %{pending: [%{versions: [1]}]}} = CommunityKeys.state(ctx.member, id)
  end

  test "after someone leaves or is removed, sending needs the next version", ctx do
    id = ctx.community.id
    # Before the first version there is nothing to change.
    {:ok, _} = Communities.remove_member(ctx.owner, id, ctx.member.id)
    assert {nil, false} = CommunityKeys.current(id)

    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)

    :ok =
      CommunityKeys.create_version(ctx.owner, id, 1, %{
        ctx.owner.id => envelope(1),
        ctx.member.id => envelope(2)
      })

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(id))
    :ok = Communities.leave_community(ctx.member, id)
    assert_receive %Phoenix.Socket.Broadcast{event: "key_rotation_needed"}
    assert {1, true} = CommunityKeys.current(id)

    # The next version goes only to who is still there.
    :ok = CommunityKeys.create_version(ctx.owner, id, 2, %{ctx.owner.id => envelope(3)})
    assert_receive %Phoenix.Socket.Broadcast{event: "key_changed", payload: %{version: 2}}
    assert {2, false} = CommunityKeys.current(id)
  end
end
