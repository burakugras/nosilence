# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Storage do
  @moduledoc """
  The object store for attachments (ADR 0027): S3 compatible (SeaweedFS in
  development, any S3 service later). It holds only what the apps encrypted;
  it never sees a key. Clients upload and download straight to and from it
  through short-lived signed links, so files never pass through Phoenix.

  The adapter is `Nosilence.Storage.S3`, or `Nosilence.Storage.Memory` in tests.
  """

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

  def delete(key), do: adapter().delete(key)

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
