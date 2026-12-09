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
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.{Events, Repo}

  @key_bytes 32
  @steps ~w(request answer reveal identity cancel)
  @max_data 256

  defmodule Key do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:user_id, :binary_id, autogenerate: false}
    schema "identity_keys" do
      field :public_key, :binary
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
end
