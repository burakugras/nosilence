# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Storage do
  @moduledoc """
  The object store for attachments (ADR 0027): S3 compatible (SeaweedFS in
  development, any S3 service later). It holds only what the apps encrypted;
  it never sees a key. Clients upload and download straight to and from it
  through short-lived signed links, so files never pass through Phoenix.

  What it did not delete, for it was away, is noted and deleted later
  (`delete_leftovers/0`, ADR 0186): a deleted message's files must not stay.

  The adapter is `Nosilence.Storage.S3`, or `Nosilence.Storage.Memory` in tests.
  """
  import Ecto.Query, only: [from: 2]
  alias Nosilence.Repo

  @callback upload_url(key :: String.t(), bytes :: pos_integer()) :: String.t()
  @callback download_url(key :: String.t()) :: String.t()
  @callback size(key :: String.t()) :: {:ok, non_neg_integer()} | {:error, term()}
  @callback delete(key :: String.t()) :: :ok | {:error, term()}

  defp adapter, do: Application.fetch_env!(:nosilence, __MODULE__)[:adapter]

  @doc "A link to upload exactly `bytes` bytes to `key` (valid for a few minutes)."
  def upload_url(key, bytes), do: adapter().upload_url(key, bytes)

  @doc "A link to download `key` (valid for an hour)."
  def download_url(key), do: adapter().download_url(key)

  @doc "The stored size of `key`, or an error if it is not there."
  def size(key), do: adapter().size(key)

  @doc """
  Deletes one object, or several. What cannot be deleted now is noted for later;
  after the first failure the rest is only noted, so nobody waits for a store
  that is away. In a `Repo.settled/1` they go once it is saved (a file does
  not come back when the rest is undone); noted in it, in case we stop between.
  """
  def delete(keys) do
    keys = List.wrap(keys)

    if Repo.settling?() do
      note(keys)
      Repo.after_commit(fn -> forget(keys -- left_after_deleting(keys)) end)
    else
      keys |> left_after_deleting() |> note()
    end
  end

  defp note(keys) do
    now = DateTime.utc_now()

    keys
    |> Enum.map(&%{key: &1, inserted_at: now})
    |> Enum.chunk_every(1000)
    |> Enum.each(&Repo.insert_all("storage_leftovers", &1, on_conflict: :nothing))
  end

  defp forget(keys),
    do: elem(Repo.delete_all(from l in "storage_leftovers", where: l.key in ^keys), 0)

  @doc """
  The clean-up (Nosilence.Retention): deletes what was noted. Returns how many
  went; raises when some are still there, so that it is tried again soon.
  """
  def delete_leftovers do
    # In no order: one that never goes does not hold the others up for good.
    keys = Enum.shuffle(Repo.all(from l in "storage_leftovers", select: l.key))
    left = left_after_deleting(keys)
    gone = forget(keys -- left)
    if left != [], do: raise("the store is away: #{length(left)} files still to delete")
    gone
  end

  defp left_after_deleting(keys),
    do: Enum.drop_while(keys, &(adapter().delete(&1) == :ok))

  @doc "Creates the bucket if missing (start-up). Logs rather than fails."
  def ensure_bucket do
    with adapter when adapter == Nosilence.Storage.S3 <- adapter(),
         {:error, reason} <- Nosilence.Storage.S3.ensure_bucket() do
      require Logger
      Logger.warning("attachments bucket not ready: #{inspect(reason)}")
    end

    :ok
  end
end
