# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Plugs.NoNul do
  @moduledoc """
  Refuses a request with a NUL character in its fields (ADR 0205). No one
  types one, and the database takes it in neither text nor JSON: each field
  would have to look for it, and the one that forgot would be an error of the
  server.
  """
  @behaviour Plug
  import Plug.Conn
  use Gettext, backend: NosilenceWeb.Gettext

  @impl true
  def init(opts), do: opts

  @impl true
  def call(conn, _opts) do
    if nul?(conn.params) do
      conn
      |> put_status(:unprocessable_entity)
      |> Phoenix.Controller.json(%{error: gettext("invalid %{field}", field: "text")})
      |> halt()
    else
      conn
    end
  end

  defp nul?(text) when is_binary(text), do: :binary.match(text, <<0>>) != :nomatch
  defp nul?(%_{}), do: false
  defp nul?(map) when is_map(map), do: Enum.any?(map, fn {k, v} -> nul?(k) or nul?(v) end)
  defp nul?(list) when is_list(list), do: Enum.any?(list, &nul?/1)
  defp nul?(_other), do: false
end
