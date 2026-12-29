# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Storage.Memory do
  @moduledoc "The object store in tests: links are fake, objects are put by the test."
  @behaviour Nosilence.Storage

  use Agent

  def start_link(_), do: Agent.start_link(fn -> %{} end, name: __MODULE__)

  @doc "Tests: as if the app had uploaded `bytes` bytes to `key`."
  def put(key, bytes), do: Agent.update(__MODULE__, &Map.put(&1, key, bytes))

  def stored?(key), do: Agent.get(__MODULE__, &Map.has_key?(&1, key))

  @doc "Tests: the store does not delete `key`, as when it is away; or does again."
  def stuck(key, on \\ true), do: Agent.update(__MODULE__, &Map.put(&1, {:stuck, key}, on))

  @impl true
  def upload_url(key, bytes), do: "memory://upload/#{key}?bytes=#{bytes}"

  @impl true
  def download_url(key), do: "memory://download/#{key}"

  @impl true
  def size(key) do
    case Agent.get(__MODULE__, &Map.fetch(&1, key)) do
      {:ok, bytes} -> {:ok, bytes}
      :error -> {:error, 404}
    end
  end

  @impl true
  def delete(key) do
    Agent.get_and_update(__MODULE__, fn objects ->
      if objects[{:stuck, key}],
        do: {{:error, :away}, objects},
        else: {:ok, Map.delete(objects, key)}
    end)
  end
end
