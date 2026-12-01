# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.GroupKeys do
  @moduledoc """
  The message keys of a community (ADR 0030) or a conversation (ADR 0031): a
  *place*, `{:community, id}` or `{:conversation, id}`. Members' apps make
  each key version and seal it to every member's account key (ADR 0029); the
  server keeps the sealed envelopes and hands each member their own. It never
  sees a key. A new member gets the earlier versions from a member's app;
  after someone leaves, the next message goes with a new version.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.{Community, Membership}
  alias Nosilence.Events
  alias Nosilence.Keys.AccountKeys
  alias Nosilence.Repo
  alias Nosilence.Social.{Conversation, ConversationMember}

  @max_sealed 256
  @signature_bytes 64

  @type place :: {:community, Ecto.UUID.t()} | {:conversation, Ecto.UUID.t()}

  defmodule Key do
    @moduledoc false
    use Ecto.Schema
    @primary_key {:id, :binary_id, autogenerate: true}
    schema "key_versions" do
      field :community_id, :binary_id
      field :conversation_id, :binary_id
      field :version, :integer
      field :created_by, :binary_id
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  defmodule Envelope do
    @moduledoc false
    use Ecto.Schema
    @primary_key false
    schema "key_envelopes" do
      field :key_id, :binary_id, primary_key: true
      field :user_id, :binary_id, primary_key: true
      field :sealed, :binary
      field :signature, :binary
      field :sealed_by, :binary_id
      field :recipient_public_key, :binary
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  ## The place

  defp keys_of({:community, id}), do: from(k in Key, where: k.community_id == ^id)
  defp keys_of({:conversation, id}), do: from(k in Key, where: k.conversation_id == ^id)

  defp owner_table({:community, _}), do: Community
  defp owner_table({:conversation, _}), do: Conversation

  defp key_struct({:community, id}, version, user_id),
    do: %Key{community_id: id, version: version, created_by: user_id}

  defp key_struct({:conversation, id}, version, user_id),
    do: %Key{conversation_id: id, version: version, created_by: user_id}

  defp member_ids({:community, id}),
    do: from(m in Membership, where: m.community_id == ^id, select: m.user_id)

  defp member_ids({:conversation, id}),
    do: from(m in ConversationMember, where: m.conversation_id == ^id, select: m.user_id)

  defp authorize(%User{} = user, {:community, id}) do
    with {:ok, _} <- Communities.authorize(user, id, :view), do: :ok
  end

  defp authorize(%User{} = user, {:conversation, id}) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         true <-
           Repo.exists?(
             from m in ConversationMember,
               where: m.conversation_id == ^id and m.user_id == ^user.id
           ) do
      :ok
    else
      _ -> {:error, :not_found}
    end
  end

  # Communities share one topic; a conversation's members hear it on their own.
  defp announce({:community, id}, event, payload), do: Events.broadcast(id, event, payload)

  defp announce({:conversation, id} = place, event, payload) do
    payload = Map.put(payload, :conversation_id, id)

    for user_id <- Repo.all(member_ids(place)),
        do: Events.to_user(user_id, "conversation_" <> event, payload)
  end

  ## Keys

  @doc "The newest key version (nil before the first) and whether a new one is due."
  def current({_, id} = place) do
    version = Repo.one(from k in keys_of(place), select: max(k.version))

    due =
      Repo.one(from o in owner_table(place), where: o.id == ^id, select: o.key_rotation_needed)

    {version, due == true}
  end

  @doc """
  What the user's app needs (`{:ok, map}`): the current version, whether a new
  one is due, the user's envelopes (with the sealer's public key, to check the
  signature), the members' public keys and who lacks versions the user holds.
  """
  def state(%User{} = user, place) do
    with :ok <- authorize(user, place) do
      {version, due} = current(place)
      mine = my_envelopes(user.id, place)
      have = mine |> Enum.map(& &1.version) |> MapSet.new()

      {:ok,
       %{
         version: version,
         rotation_needed: due,
         envelopes: mine,
         members: member_keys(place),
         pending: pending(place, have)
       }}
    end
  end

  defp my_envelopes(user_id, place) do
    Repo.all(
      from e in Envelope,
        join: k in subquery(keys_of(place)),
        on: k.id == e.key_id,
        left_join: a in AccountKeys,
        on: a.user_id == e.sealed_by,
        where: e.user_id == ^user_id,
        order_by: k.version,
        select: %{
          version: k.version,
          sealed: e.sealed,
          signature: e.signature,
          sealed_by: e.sealed_by,
          sealer_public_key: a.public_key
        }
    )
  end

  # Members who have account keys: user id => public key.
  defp member_keys(place) do
    Repo.all(
      from a in AccountKeys,
        where: a.user_id in subquery(member_ids(place)),
        select: {a.user_id, a.public_key}
    )
    |> Map.new()
  end

  # For each member with account keys: the versions in `have` they lack, or
  # hold sealed to an account key they no longer use.
  defp pending(place, have) do
    if MapSet.size(have) == 0 do
      []
    else
      held =
        Repo.all(
          from e in Envelope,
            join: k in subquery(keys_of(place)),
            on: k.id == e.key_id,
            join: a in AccountKeys,
            on: a.user_id == e.user_id and a.public_key == e.recipient_public_key,
            select: {e.user_id, k.version}
        )
        |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))

      for {user_id, public_key} <- member_keys(place),
          missing = MapSet.difference(have, MapSet.new(Map.get(held, user_id, []))),
          MapSet.size(missing) > 0 do
        %{user_id: user_id, public_key: public_key, versions: Enum.sort(missing)}
      end
    end
  end

  @doc """
  Stores a new key version made by the user's app, sealed to every member who
  has account keys (`envelopes`: user id => {sealed, signature}). `version`
  must be the next one; whoever is second gets `{:error, :stale_key}`.
  """
  def create_version(%User{} = user, {_, id} = place, version, envelopes)
      when is_integer(version) and is_map(envelopes) do
    with :ok <- authorize(user, place),
         {current, _} = current(place),
         true <- version == (current || 0) + 1 || {:error, :stale_key},
         members = member_keys(place),
         true <-
           (MapSet.new(Map.keys(envelopes)) == MapSet.new(Map.keys(members)) and
              Map.has_key?(members, user.id)) || {:error, :stale_key},
         {:ok, rows} <- envelope_rows(user, envelopes, members) do
      Repo.transaction(fn ->
        key = Repo.insert!(key_struct(place, version, user.id))
        Repo.insert_all(Envelope, Enum.map(rows, &Map.put(&1, :key_id, key.id)))

        Repo.update_all(from(o in owner_table(place), where: o.id == ^id),
          set: [key_rotation_needed: false]
        )
      end)

      announce(place, "key_changed", %{version: version})
      :ok
    end
  rescue
    # Another member's app stored this version first.
    Ecto.ConstraintError -> {:error, :stale_key}
  end

  def create_version(_user, _place, _version, _envelopes), do: {:error, {:invalid, "keys"}}

  @doc """
  Gives members versions they lack (`envelopes`: list of {user_id, version,
  sealed, signature}). The user must hold each version they give.
  """
  def share(%User{} = user, place, envelopes) when is_list(envelopes) do
    with :ok <- authorize(user, place),
         members = member_keys(place),
         ids =
           Map.new(
             Repo.all(
               from k in keys_of(place),
                 join: e in Envelope,
                 on: e.key_id == k.id and e.user_id == ^user.id,
                 select: {k.version, k.id}
             )
           ),
         true <-
           (envelopes != [] and length(envelopes) <= 500 and
              Enum.all?(envelopes, fn {to, version, _, _} ->
                Map.has_key?(members, to) and Map.has_key?(ids, version)
              end)) || {:error, {:invalid, "envelopes"}},
         {:ok, rows} <-
           envelopes
           |> Enum.map(fn {to, version, sealed, signature} ->
             with {:ok, row} <- envelope_row(user, to, sealed, signature, members),
                  do: {:ok, Map.put(row, :key_id, ids[version])}
           end)
           |> collect() do
      Repo.insert_all(Envelope, rows,
        on_conflict: {:replace, [:sealed, :signature, :sealed_by, :recipient_public_key]},
        conflict_target: [:key_id, :user_id]
      )

      for to <- rows |> Enum.map(& &1.user_id) |> Enum.uniq(),
          do: announce(place, "keys_shared", %{user_id: to})

      :ok
    end
  end

  def share(_user, _place, _envelopes), do: {:error, {:invalid, "envelopes"}}

  defp envelope_rows(user, envelopes, members) do
    envelopes
    |> Enum.map(fn {to, {sealed, signature}} ->
      envelope_row(user, to, sealed, signature, members)
    end)
    |> collect()
  end

  defp envelope_row(user, to, sealed, signature, members) do
    if is_binary(sealed) and byte_size(sealed) in 1..@max_sealed and is_binary(signature) and
         byte_size(signature) == @signature_bytes do
      {:ok,
       %{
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
  def rotation_needed({_, id} = place) do
    if Repo.exists?(keys_of(place)) do
      Repo.update_all(from(o in owner_table(place), where: o.id == ^id),
        set: [key_rotation_needed: true]
      )

      announce(place, "key_rotation_needed", %{})
    end

    :ok
  end

  @doc "Someone joined: members' apps give them the keys."
  def keys_needed(place, user_id), do: announce(place, "keys_needed", %{user_id: user_id})

  @doc "The user's account keys changed: their places' apps seal the keys to them again."
  def account_keys_changed(%User{id: user_id}) do
    communities =
      Repo.all(from m in Membership, where: m.user_id == ^user_id, select: m.community_id)

    conversations =
      Repo.all(
        from m in ConversationMember, where: m.user_id == ^user_id, select: m.conversation_id
      )

    for id <- communities, do: keys_needed({:community, id}, user_id)
    for id <- conversations, do: keys_needed({:conversation, id}, user_id)
    :ok
  end

  ## Sealed messages

  @max_ciphertext 65_536
  @max_tokens 600
  @token ~r/^[A-Za-z0-9_-]{11}$/

  @doc """
  Checks an encrypted message for `place`: ciphertext of a sane size, sealed
  with the current key (a new one is due after someone left), and a blind
  index of well-formed tokens. `{:error, :stale_key}` makes the app fetch the
  keys, or make the next version, and send again.
  """
  def sealed(place, content, params) do
    {current, due} = current(place)
    tokens = params["search_tokens"] || []

    cond do
      not is_binary(content) or byte_size(content) not in 1..@max_ciphertext ->
        {:error, {:invalid, "ciphertext"}}

      is_nil(current) or due or params["key_version"] != current ->
        {:error, :stale_key}

      not is_list(tokens) or length(tokens) > @max_tokens or
          not Enum.all?(tokens, &(is_binary(&1) and Regex.match?(@token, &1))) ->
        {:error, {:invalid, "search_tokens"}}

      true ->
        {:ok, %{content: content, key_version: current, search_tokens: Enum.uniq(tokens)}}
    end
  end
end
