# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityKeys do
  @moduledoc """
  The keys of a community's messages (ADR 0030). Members' apps make each key
  version and seal it to every member's account key (ADR 0029); the server
  keeps the sealed envelopes and hands each member their own. It never sees a
  key. A new member gets the earlier versions from a member's app; after
  someone leaves, the next message goes with a new version.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.{Community, Membership}
  alias Nosilence.Events
  alias Nosilence.Keys.AccountKeys
  alias Nosilence.Repo

  @max_sealed 256
  @signature_bytes 64

  defmodule Key do
    @moduledoc false
    use Ecto.Schema
    @primary_key false
    schema "community_keys" do
      field :community_id, :binary_id, primary_key: true
      field :version, :integer, primary_key: true
      field :created_by, :binary_id
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  defmodule Envelope do
    @moduledoc false
    use Ecto.Schema
    @primary_key false
    schema "community_key_envelopes" do
      field :community_id, :binary_id, primary_key: true
      field :version, :integer, primary_key: true
      field :user_id, :binary_id, primary_key: true
      field :sealed, :binary
      field :signature, :binary
      field :sealed_by, :binary_id
      field :recipient_public_key, :binary
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  @doc "The newest key version (nil before the first) and whether a new one is due."
  def current(community_id) do
    version =
      Repo.one(from k in Key, where: k.community_id == ^community_id, select: max(k.version))

    due =
      Repo.one(from c in Community, where: c.id == ^community_id, select: c.key_rotation_needed)

    {version, due == true}
  end

  @doc """
  What the user's app needs (`{:ok, map}`): the current version, whether a new
  one is due, the user's envelopes (with the sealer's public key, to check the
  signature), and the members who lack versions the user can give them.
  """
  def state(%User{} = user, community_id) do
    with {:ok, _} <- Communities.authorize(user, community_id, :view) do
      {version, due} = current(community_id)
      mine = my_envelopes(user.id, community_id)
      have = mine |> Enum.map(& &1.version) |> MapSet.new()

      {:ok,
       %{
         version: version,
         rotation_needed: due,
         envelopes: mine,
         members: member_keys(community_id),
         pending: pending(community_id, have)
       }}
    end
  end

  defp my_envelopes(user_id, community_id) do
    Repo.all(
      from e in Envelope,
        left_join: k in AccountKeys,
        on: k.user_id == e.sealed_by,
        where: e.community_id == ^community_id and e.user_id == ^user_id,
        order_by: e.version,
        select: %{
          version: e.version,
          sealed: e.sealed,
          signature: e.signature,
          sealed_by: e.sealed_by,
          sealer_public_key: k.public_key,
          recipient_public_key: e.recipient_public_key
        }
    )
  end

  # Members who have account keys: user id => public key.
  defp member_keys(community_id) do
    Repo.all(
      from m in Membership,
        join: k in AccountKeys,
        on: k.user_id == m.user_id,
        where: m.community_id == ^community_id,
        select: {m.user_id, k.public_key}
    )
    |> Map.new()
  end

  # For each member with account keys: the versions in `have` they lack, or
  # have sealed to an account key they no longer use.
  defp pending(community_id, have) do
    if MapSet.size(have) == 0 do
      []
    else
      held =
        Repo.all(
          from e in Envelope,
            join: k in AccountKeys,
            on: k.user_id == e.user_id and k.public_key == e.recipient_public_key,
            where: e.community_id == ^community_id,
            select: {e.user_id, e.version}
        )
        |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))

      for {user_id, public_key} <- member_keys(community_id),
          missing = MapSet.difference(have, MapSet.new(Map.get(held, user_id, []))),
          MapSet.size(missing) > 0 do
        %{user_id: user_id, public_key: public_key, versions: Enum.sort(missing)}
      end
    end
  end

  @doc """
  Stores a new key version made by the user's app, sealed to every member who
  has account keys (`envelopes`: user id => {sealed, signature}). `version`
  must be the next one; whoever is second gets `{:error, :stale_key}` and asks
  again.
  """
  def create_version(%User{} = user, community_id, version, envelopes)
      when is_integer(version) and is_map(envelopes) do
    with {:ok, _} <- Communities.authorize(user, community_id, :view),
         {current, _} = current(community_id),
         true <- version == (current || 0) + 1 || {:error, :stale_key},
         members = member_keys(community_id),
         true <-
           (MapSet.new(Map.keys(envelopes)) == MapSet.new(Map.keys(members)) and
              Map.has_key?(members, user.id)) || {:error, :stale_key},
         {:ok, rows} <- envelope_rows(user, community_id, version, envelopes, members) do
      Repo.transaction(fn ->
        Repo.insert!(%Key{community_id: community_id, version: version, created_by: user.id},
          on_conflict: :raise
        )

        Repo.insert_all(Envelope, rows)

        Repo.update_all(from(c in Community, where: c.id == ^community_id),
          set: [key_rotation_needed: false]
        )
      end)
      |> case do
        {:ok, _} ->
          Events.broadcast(community_id, "key_changed", %{version: version})
          :ok

        {:error, _} ->
          {:error, :stale_key}
      end
    end
  rescue
    # Another member's app stored this version first.
    Ecto.ConstraintError -> {:error, :stale_key}
  end

  def create_version(_user, _community_id, _version, _envelopes), do: {:error, {:invalid, "keys"}}

  @doc """
  Gives members versions they lack (`envelopes`: list of {user_id, version,
  sealed, signature}). The user must hold each version they give.
  """
  def share(%User{} = user, community_id, envelopes) when is_list(envelopes) do
    with {:ok, _} <- Communities.authorize(user, community_id, :view),
         members = member_keys(community_id),
         held =
           MapSet.new(
             Repo.all(
               from e in Envelope,
                 where: e.community_id == ^community_id and e.user_id == ^user.id,
                 select: e.version
             )
           ),
         true <-
           (envelopes != [] and length(envelopes) <= 500 and
              Enum.all?(envelopes, fn {to, version, _, _} ->
                Map.has_key?(members, to) and MapSet.member?(held, version)
              end)) || {:error, {:invalid, "envelopes"}},
         {:ok, rows} <-
           envelopes
           |> Enum.map(fn {to, version, sealed, signature} ->
             envelope_row(user, community_id, version, to, sealed, signature, members)
           end)
           |> collect() do
      Repo.insert_all(Envelope, rows,
        on_conflict: {:replace, [:sealed, :signature, :sealed_by, :recipient_public_key]},
        conflict_target: [:community_id, :version, :user_id]
      )

      for to <- rows |> Enum.map(& &1.user_id) |> Enum.uniq(),
          do: Events.broadcast(community_id, "keys_shared", %{user_id: to})

      :ok
    end
  end

  def share(_user, _community_id, _envelopes), do: {:error, {:invalid, "envelopes"}}

  defp envelope_rows(user, community_id, version, envelopes, members) do
    envelopes
    |> Enum.map(fn {to, {sealed, signature}} ->
      envelope_row(user, community_id, version, to, sealed, signature, members)
    end)
    |> collect()
  end

  defp envelope_row(user, community_id, version, to, sealed, signature, members) do
    if is_binary(sealed) and byte_size(sealed) in 1..@max_sealed and is_binary(signature) and
         byte_size(signature) == @signature_bytes do
      {:ok,
       %{
         community_id: community_id,
         version: version,
         user_id: to,
         sealed: sealed,
         signature: signature,
         sealed_by: user.id,
         recipient_public_key: Map.fetch!(members, to),
         inserted_at: DateTime.utc_now()
       }}
    else
      {:error, {:invalid, "envelopes"}}
    end
  end

  defp collect(results) do
    case Enum.find(results, &match?({:error, _}, &1)) do
      nil -> {:ok, Enum.map(results, fn {:ok, row} -> row end)}
      error -> error
    end
  end

  @doc """
  Someone left or was removed: the next message goes with a new key version,
  so they cannot read what follows. Nothing to do before the first version.
  """
  def rotation_needed(community_id) do
    if Repo.exists?(from k in Key, where: k.community_id == ^community_id) do
      Repo.update_all(from(c in Community, where: c.id == ^community_id),
        set: [key_rotation_needed: true]
      )

      Events.broadcast(community_id, "key_rotation_needed", %{})
    end

    :ok
  end

  @doc "The user's account keys changed: their communities' apps seal the keys to them again."
  def account_keys_changed(%User{id: user_id}) do
    ids = Repo.all(from m in Membership, where: m.user_id == ^user_id, select: m.community_id)
    for id <- ids, do: Events.broadcast(id, "keys_needed", %{user_id: user_id})
    :ok
  end
end
