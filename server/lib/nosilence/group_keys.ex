# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.GroupKeys do
  @moduledoc """
  The message keys of a community (ADR 0030) or a conversation (ADR 0031): a
  *place*, `{:community, id}` or `{:conversation, id}`. A member's app makes
  each key version and seals it to the server's escrow key (ADR 0032). From
  there the server seals it to each member's account key (ADR 0029) when their
  app asks (no other member has to be online, or honest: ADR 0191), and keeps
  that envelope. Versions from before the escrow are given by members' apps.
  After someone leaves, the next message goes with a new version.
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
      # The version's key sealed to the server's escrow (ADR 0032).
      field :escrow, :binary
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

  ## Contexts (the apps use the same: keys/groupKeys.ts)

  defp kind({kind, _}), do: Atom.to_string(kind)

  @doc "What an envelope is bound to: its place, version and recipient."
  def envelope_context({_, id} = place, version, user_id),
    do: "nosilence #{kind(place)} key v1|#{id}|#{version}|#{user_id}"

  @doc "What a version's escrow is bound to."
  def escrow_context({_, id} = place, version),
    do: "nosilence #{kind(place)} key escrow v1|#{id}|#{version}"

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
      # Versions the user lacks come from the escrow, now (ADR 0032).
      grant(place, user.id)
      {version, due} = current(place)
      mine = my_envelopes(user.id, place)
      have = mine |> Enum.map(& &1.version) |> MapSet.new()

      {:ok,
       %{
         version: version,
         rotation_needed: due,
         envelopes: mine,
         members: member_keys(place),
         # Members' apps give only versions without an escrow; the server
         # gives the others itself (ADR 0032).
         pending: pending(place, MapSet.difference(have, escrowed(place))),
         missing_escrow:
           Repo.all(
             from k in keys_of(place),
               where: is_nil(k.escrow) and k.version in ^MapSet.to_list(have),
               select: k.version
           )
       }}
    end
  end

  @doc """
  Seals, from the escrow, every version `user_id` lacks (or holds sealed to an
  account key they no longer use) to their account key, signed by the escrow.
  Versions without an escrow are left to members' apps.
  """
  def grant(place, user_id) do
    with %AccountKeys{public_key: public_key} <- Repo.get(AccountKeys, user_id) do
      rows =
        Repo.all(
          from k in keys_of(place),
            left_join: e in Envelope,
            on: e.key_id == k.id and e.user_id == ^user_id,
            where:
              not is_nil(k.escrow) and
                (is_nil(e.key_id) or e.recipient_public_key != ^public_key),
            select: k
        )
        |> Enum.flat_map(fn k ->
          case Nosilence.Escrow.open(k.escrow, escrow_context(place, k.version)) do
            {:ok, raw} ->
              context = envelope_context(place, k.version, user_id)
              sealed = Nosilence.Escrow.seal_to(public_key, raw, context)

              [
                %{
                  key_id: k.id,
                  user_id: user_id,
                  sealed: sealed,
                  signature: Nosilence.Escrow.sign(context <> sealed),
                  sealed_by: nil,
                  recipient_public_key: public_key,
                  inserted_at: DateTime.utc_now()
                }
              ]

            :error ->
              []
          end
        end)

      if rows != [] do
        Repo.insert_all(Envelope, rows,
          on_conflict: {:replace, [:sealed, :signature, :sealed_by, :recipient_public_key]},
          conflict_target: [:key_id, :user_id]
        )
      end
    end

    :ok
  end

  @doc """
  A version made before the escrow, sealed to it by a member's app that holds
  it (once): from then on the server gives it to members itself.
  """
  def set_escrow(%User{} = user, place, version, sealed)
      when is_integer(version) and is_binary(sealed) and byte_size(sealed) <= 256 do
    with :ok <- authorize(user, place),
         {:ok, _} <- open_escrow(place, version, sealed),
         %Key{id: id} <-
           Repo.one(
             from k in keys_of(place),
               join: e in Envelope,
               on: e.key_id == k.id and e.user_id == ^user.id,
               where: k.version == ^version and is_nil(k.escrow)
           ) || {:error, :not_found} do
      Repo.update_all(from(k in Key, where: k.id == ^id), set: [escrow: sealed])
      :ok
    end
  end

  def set_escrow(_user, _place, _version, _sealed), do: {:error, {:invalid, "escrow"}}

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
    # Sealed by the server from the escrow: its escrow key signed them.
    |> Enum.map(fn
      %{sealed_by: nil} = e -> %{e | sealer_public_key: Nosilence.Escrow.public_key()}
      e -> e
    end)
  end

  defp escrowed(place),
    do:
      MapSet.new(
        Repo.all(from k in keys_of(place), where: not is_nil(k.escrow), select: k.version)
      )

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
  Stores a new key version made by the user's app, sealed to the escrow
  (`escrow`, ADR 0032). `version` must be the next one, and due: whoever is
  second gets `{:error, :stale_key}`.

  Everyone, the maker too, is given it from the escrow when their app asks
  (`grant/2`): what a member's app would seal to the others cannot be checked,
  and a changed one could leave them without the key, or with another
  (ADR 0191).
  """
  def create_version(%User{} = user, {_, id} = place, version, escrow)
      when is_integer(version) and is_binary(escrow) and byte_size(escrow) <= 256 do
    with :ok <- authorize(user, place),
         {:ok, _} <- open_escrow(place, version, escrow),
         :ok <-
           Repo.in_turn(owner_table(place), id, fn ->
             store_version(user, place, version, escrow)
           end) do
      announce(place, "key_changed", %{version: version})
      :ok
    end
  rescue
    # The maker's account was deleted just now.
    Ecto.ConstraintError -> {:error, :stale_key}
  end

  def create_version(_user, _place, _version, _escrow), do: {:error, {:invalid, "keys"}}

  # A version's key, 32 bytes, from its escrow.
  defp open_escrow(place, version, sealed) do
    case Nosilence.Escrow.open(sealed, escrow_context(place, version)) do
      {:ok, <<_::binary-32>> = raw} -> {:ok, raw}
      _ -> {:error, {:invalid, "escrow"}}
    end
  end

  # In turn with `rotation_needed/1` (ADR 0189): someone who leaves meanwhile
  # asks for another version after.
  defp store_version(user, {_, id} = place, version, escrow) do
    with {current, due} = current(place),
         true <- version == (current || 0) + 1 || {:error, :stale_key},
         true <- (due or not given?(place, current)) || {:error, :stale_key},
         true <-
           Repo.exists?(from a in AccountKeys, where: a.user_id == ^user.id) ||
             {:error, :stale_key} do
      Repo.insert!(%{key_struct(place, version, user.id) | escrow: escrow})

      Repo.update_all(from(o in owner_table(place), where: o.id == ^id),
        set: [key_rotation_needed: false]
      )

      :ok
    end
  end

  # Whether the server can give members this version. If not (none yet, one
  # from before the escrow, or of an escrow since lost), another may be made.
  defp given?(_place, nil), do: false

  defp given?(place, version) do
    escrow = Repo.one(from k in keys_of(place), where: k.version == ^version, select: k.escrow)
    escrow != nil and match?({:ok, _}, open_escrow(place, version, escrow))
  end

  @doc """
  Gives members versions from before the escrow that they lack (`envelopes`:
  list of {user_id, version, sealed, signature}). The user must hold each
  version they give. One a member can already open is never replaced: a changed
  app could take it from them (ADR 0191).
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
                 where: is_nil(k.escrow),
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
      # Only one sealed to an account key they no longer have.
      stale =
        from e in Envelope,
          where: e.recipient_public_key != fragment("EXCLUDED.recipient_public_key"),
          update: [
            set: [
              sealed: fragment("EXCLUDED.sealed"),
              signature: fragment("EXCLUDED.signature"),
              sealed_by: fragment("EXCLUDED.sealed_by"),
              recipient_public_key: fragment("EXCLUDED.recipient_public_key")
            ]
          ]

      Repo.insert_all(Envelope, rows, on_conflict: stale, conflict_target: [:key_id, :user_id])

      for to <- rows |> Enum.map(& &1.user_id) |> Enum.uniq(),
          do: announce(place, "keys_shared", %{user_id: to})

      :ok
    end
  end

  def share(_user, _place, _envelopes), do: {:error, {:invalid, "envelopes"}}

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
    needed =
      Repo.in_turn(owner_table(place), id, fn ->
        if Repo.exists?(keys_of(place)) do
          Repo.update_all(from(o in owner_table(place), where: o.id == ^id),
            set: [key_rotation_needed: true]
          )

          true
        end
      end)

    if needed, do: announce(place, "key_rotation_needed", %{})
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

  @doc "Whether a number can be a key version: a whole one its column holds."
  def version?(v), do: is_integer(v) and v in 1..0x7FFFFFFF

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
