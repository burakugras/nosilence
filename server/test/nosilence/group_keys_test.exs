# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.GroupKeysTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, GroupKeys, Keys}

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
    place = {:community, id}
    assert {nil, false} = GroupKeys.current(place)

    # Every member with account keys must get one, no one else.
    assert {:error, :stale_key} =
             GroupKeys.create_version(ctx.owner, place, 1, %{ctx.owner.id => envelope(1)})

    assert {:error, :stale_key} =
             GroupKeys.create_version(ctx.owner, place, 2, %{
               ctx.owner.id => envelope(1),
               ctx.member.id => envelope(2)
             })

    :ok =
      GroupKeys.create_version(ctx.owner, place, 1, %{
        ctx.owner.id => envelope(1),
        ctx.member.id => envelope(2)
      })

    assert {1, false} = GroupKeys.current(place)
    {:ok, state} = GroupKeys.state(ctx.member, place)

    assert [%{version: 1, sealed: sealed, sealed_by: by, sealer_public_key: key}] =
             state.envelopes

    assert sealed == elem(envelope(2), 0) and by == ctx.owner.id
    assert key == :binary.copy(<<1>>, 64)
    assert state.pending == []

    # Someone else's app was first: the second gets stale_key and asks again.
    assert {:error, :stale_key} =
             GroupKeys.create_version(ctx.member, place, 1, %{
               ctx.owner.id => envelope(3),
               ctx.member.id => envelope(4)
             })

    # Strangers see nothing.
    assert {:error, :not_found} = GroupKeys.state(confirmed_user_fixture(), place)
  end

  test "a new member is pending until a member's app gives them the versions", ctx do
    id = ctx.community.id
    place = {:community, id}

    :ok =
      GroupKeys.create_version(ctx.owner, place, 1, %{
        ctx.owner.id => envelope(1),
        ctx.member.id => envelope(2)
      })

    newcomer = confirmed_user_fixture() |> give_keys(5)
    :ok = join_fixture(ctx.owner, ctx.community, newcomer)

    {:ok, state} = GroupKeys.state(ctx.member, place)
    assert [%{user_id: user_id, versions: [1]}] = state.pending
    assert user_id == newcomer.id

    # Nothing to give before holding a version; only members receive.
    {:ok, theirs} = GroupKeys.state(newcomer, place)
    assert theirs.envelopes == [] and theirs.pending == []

    {s, sig} = envelope(6)

    assert {:error, {:invalid, "envelopes"}} =
             GroupKeys.share(newcomer, place, [{newcomer.id, 1, s, sig}])

    assert {:error, {:invalid, "envelopes"}} =
             GroupKeys.share(ctx.member, place, [{confirmed_user_fixture().id, 1, s, sig}])

    :ok = GroupKeys.share(ctx.member, place, [{newcomer.id, 1, s, sig}])
    {:ok, theirs} = GroupKeys.state(newcomer, place)
    assert [%{version: 1, sealed: ^s}] = theirs.envelopes
    assert {:ok, %{pending: []}} = GroupKeys.state(ctx.member, place)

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

    assert {:ok, %{pending: [%{versions: [1]}]}} = GroupKeys.state(ctx.member, place)
  end

  test "after someone leaves or is removed, sending needs the next version", ctx do
    id = ctx.community.id
    place = {:community, id}
    # Before the first version there is nothing to change.
    {:ok, _} = Communities.remove_member(ctx.owner, id, ctx.member.id)
    assert {nil, false} = GroupKeys.current(place)

    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)

    :ok =
      GroupKeys.create_version(ctx.owner, place, 1, %{
        ctx.owner.id => envelope(1),
        ctx.member.id => envelope(2)
      })

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(id))
    :ok = Communities.leave_community(ctx.member, id)
    assert_receive %Phoenix.Socket.Broadcast{event: "key_rotation_needed"}
    assert {1, true} = GroupKeys.current(place)

    # The next version goes only to who is still there.
    :ok = GroupKeys.create_version(ctx.owner, place, 2, %{ctx.owner.id => envelope(3)})
    assert_receive %Phoenix.Socket.Broadcast{event: "key_changed", payload: %{version: 2}}
    assert {2, false} = GroupKeys.current(place)
  end

  describe "conversations (ADR 0031)" do
    setup ctx do
      for {u, n} <- [{ctx.owner, "owner"}, {ctx.member, "member"}],
          do: {:ok, _} = Nosilence.Social.set_username(u, n)

      third = confirmed_user_fixture() |> give_keys(3)
      {:ok, _} = Nosilence.Social.set_username(third, "third")

      for {other, name} <- [{ctx.member, "member"}, {third, "third"}] do
        {:ok, :requested} = Nosilence.Social.request_friend(ctx.owner, name)
        :ok = Nosilence.Social.accept_friend(other, ctx.owner.id)
      end

      {:ok, group} = Nosilence.Social.create_group(ctx.owner, [ctx.member.id, third.id], "G")
      %{group: group, third: third}
    end

    test "members only; someone added is pending; leaving makes the next version due", ctx do
      place = {:conversation, ctx.group.id}

      assert {:error, :not_found} = GroupKeys.state(confirmed_user_fixture(), place)

      :ok =
        GroupKeys.create_version(ctx.owner, place, 1, %{
          ctx.owner.id => envelope(1),
          ctx.member.id => envelope(2),
          ctx.third.id => envelope(3)
        })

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
      {:ok, _} = Nosilence.Social.set_username(fourth, "fourth")
      {:ok, :requested} = Nosilence.Social.request_friend(ctx.owner, "fourth")
      :ok = Nosilence.Social.accept_friend(fourth, ctx.owner.id)
      :ok = Nosilence.Social.add_members(ctx.owner, ctx.group.id, [fourth.id])
      assert_receive %Phoenix.Socket.Broadcast{event: "conversation_keys_needed"}
      assert {:ok, %{pending: [%{versions: [1]} = p]}} = GroupKeys.state(ctx.member, place)
      assert p.user_id == fourth.id
    end

    test "deleting an account leaves its groups, with a new key due", ctx do
      place = {:conversation, ctx.group.id}

      :ok =
        GroupKeys.create_version(ctx.owner, place, 1, %{
          ctx.owner.id => envelope(1),
          ctx.member.id => envelope(2),
          ctx.third.id => envelope(3)
        })

      :ok = Nosilence.Social.leave_all_groups(ctx.third)
      assert {1, true} = GroupKeys.current(place)
      assert {:ok, %{members: members}} = GroupKeys.state(ctx.owner, place)
      refute Map.has_key?(members, ctx.third.id)
    end
  end
end
