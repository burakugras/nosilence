# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Identity do
  @moduledoc """
  Call identity keys (ADR 0050). Each account has one Ed25519 identity key;
  the server keeps only its public half. The secret lives on the user's
  devices and in their password vault, never in the escrow (ADR 0032), so
  the server cannot sign calls as anyone.

  A device without the secret (Google sign-in, a reset password) gets it by
  pairing with another of the user's devices: the server only passes their
  messages along on the user's topic (`pairing`) and cannot read what they
  carry. Or the user starts over with a new key; their devices hear
  `identity_changed`.

  Verifying a person works the same way between two users who share a
  community or a conversation (`verify` on the other's topic); the emoji
  bind both identity keys. Each records whom they verified, signed with
  their own identity key: the server keeps the record but cannot forge one.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.{Events, Repo, Social}

  @key_bytes 32
  @steps ~w(request answer reveal identity cancel)
  @verify_steps ~w(request answer reveal done cancel)
  @max_data 256
  @max_ids 100

  defmodule Key do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:user_id, :binary_id, autogenerate: false}
    schema "identity_keys" do
      field :public_key, :binary
      timestamps(type: :utc_datetime_usec)
    end
  end

  defmodule Verification do
    @moduledoc false
    use Ecto.Schema

    @primary_key false
    @foreign_key_type :binary_id
    schema "verifications" do
      field :verifier_id, :binary_id, primary_key: true
      field :verified_id, :binary_id, primary_key: true
      field :identity_key, :binary
      field :signature, :binary
      timestamps(type: :utc_datetime_usec)
    end
  end

  @doc "The user's public identity key, or nil before any device made one."
  def get(%User{id: id}),
    do: Repo.one(from k in Key, where: k.user_id == ^id, select: k.public_key)

  @doc """
  Stores the user's identity key. Only the first time, unless `replace:
  true`: a new key, after which the user's other devices let go of theirs.
  """
  def put(%User{id: id} = user, public_key, opts \\ []) do
    replace? = Keyword.get(opts, :replace, false)

    cond do
      not (is_binary(public_key) and byte_size(public_key) == @key_bytes) ->
        {:error, {:invalid, "identity_key"}}

      get(user) == nil ->
        Repo.insert!(%Key{user_id: id, public_key: public_key}, on_conflict: :nothing)
        if get(user) == public_key, do: :ok, else: {:error, :exists}

      replace? ->
        now = DateTime.utc_now()

        Repo.update_all(from(k in Key, where: k.user_id == ^id),
          set: [public_key: public_key, updated_at: now]
        )

        Events.to_user(id, "identity_changed", %{identity_key: Base.encode64(public_key)})
        :ok

      true ->
        {:error, :exists}
    end
  end

  @doc """
  Passes a pairing message to the user's devices. `pairing` names the
  pairing (chosen by the new device), `step` is one of #{inspect(@steps)},
  `data` is opaque Base64.
  """
  def relay(%User{id: id}, %{"pairing" => pairing, "step" => step} = message)
      when is_binary(pairing) and byte_size(pairing) in 8..64 and step in @steps do
    data = message["data"]

    with true <- is_nil(data) or (is_binary(data) and byte_size(data) <= @max_data),
         :ok <- Nosilence.RateLimit.hit(:pairing, id) do
      Events.to_user(id, "pairing", %{pairing: pairing, step: step, data: data})
      :ok
    else
      false -> {:error, {:invalid, "data"}}
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :pairing, ms}
    end
  end

  def relay(_user, _message), do: {:error, {:invalid, "pairing"}}

  @doc "Public identity keys of up to #{@max_ids} people, as `%{id => key}` (those with one)."
  def keys_of(ids) when is_list(ids) do
    ids = ids |> Enum.take(@max_ids) |> Enum.flat_map(&cast_id/1)

    Repo.all(from k in Key, where: k.user_id in ^ids, select: {k.user_id, k.public_key})
    |> Map.new()
  end

  @doc "Whom the user verified: `[%Verification{}]`."
  def verifications(%User{id: id}),
    do: Repo.all(from v in Verification, where: v.verifier_id == ^id, order_by: v.inserted_at)

  @doc "What a verification record signs."
  def verification_message(verifier_id, verified_id, key),
    do: "nosilence verified v1|" <> verifier_id <> "|" <> verified_id <> "|" <> key

  @doc """
  Records that the user verified `verified_id`'s `identity_key`. The
  signature must be the user's identity key over `verification_message/3`.
  """
  def verify(%User{id: id} = user, verified_id, key, signature) do
    mine = get(user)

    with [verified_id] <- cast_id(verified_id),
         true <- verified_id != id,
         true <- is_binary(key) and byte_size(key) == @key_bytes,
         true <- is_binary(signature) and byte_size(signature) == 64,
         true <- mine != nil,
         true <-
           :crypto.verify(
             :eddsa,
             :none,
             verification_message(id, verified_id, key),
             signature,
             [mine, :ed25519]
           ) do
      record(id, verified_id, key, signature)
    else
      _ -> {:error, {:invalid, "verification"}}
    end
  end

  defp record(id, verified_id, key, signature) do
    now = DateTime.utc_now()

    %Verification{
      verifier_id: id,
      verified_id: verified_id,
      identity_key: key,
      signature: signature,
      inserted_at: now,
      updated_at: now
    }
    |> Ecto.Changeset.change()
    # No such person, or not any more.
    |> Ecto.Changeset.foreign_key_constraint(:verified_id)
    |> Repo.insert(
      on_conflict: [set: [identity_key: key, signature: signature, updated_at: now]],
      conflict_target: [:verifier_id, :verified_id]
    )
    |> case do
      {:ok, _} ->
        Events.to_user(id, "verifications_changed", %{})
        :ok

      {:error, _} ->
        {:error, {:invalid, "verification"}}
    end
  end

  @doc "The user no longer counts `verified_id` as verified."
  def unverify(%User{id: id}, verified_id) do
    with [verified_id] <- cast_id(verified_id) do
      Repo.delete_all(
        from v in Verification, where: v.verifier_id == ^id and v.verified_id == ^verified_id
      )

      Events.to_user(id, "verifications_changed", %{})
    end

    :ok
  end

  @doc """
  Passes a step of verifying each other to `to_id`'s devices: only between
  people who share a community or a conversation and have not blocked each
  other.
  """
  def relay_verification(
        %User{id: id} = user,
        to_id,
        %{"verification" => v, "step" => step} = message
      )
      when is_binary(v) and byte_size(v) in 8..64 and step in @verify_steps do
    data = message["data"]

    with [to_id] <- cast_id(to_id),
         true <- to_id != id,
         true <- is_nil(data) or (is_binary(data) and byte_size(data) <= @max_data),
         true <- Social.share_community?(id, to_id) or Social.share_conversation?(id, to_id),
         false <- Social.blocked_between?(id, to_id),
         :ok <- Nosilence.RateLimit.hit(:pairing, id) do
      Events.to_user(to_id, "verify", %{
        from: id,
        from_name: user.display_name,
        verification: v,
        step: step,
        data: data
      })

      :ok
    else
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :pairing, ms}
      _ -> {:error, {:invalid, "verification"}}
    end
  end

  def relay_verification(_user, _to, _message), do: {:error, {:invalid, "verification"}}

  defp cast_id(id) do
    case Ecto.UUID.cast(id) do
      {:ok, id} -> [id]
      :error -> []
    end
  end
end
