# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityKeysController do
  @moduledoc """
  A community's message keys (ADR 0030), as sealed envelopes: the user's own,
  new versions made by a member's app, and versions given to members who lack
  them. Keys themselves never reach the server.
  """
  use NosilenceWeb, :controller

  alias Nosilence.CommunityKeys

  action_fallback NosilenceWeb.FallbackController

  def show(conn, %{"id" => id}) do
    with {:ok, state} <- CommunityKeys.state(conn.assigns.current_user, id) do
      json(conn, %{
        version: state.version,
        rotation_needed: state.rotation_needed,
        envelopes:
          Enum.map(state.envelopes, fn e ->
            %{
              version: e.version,
              sealed: Base.encode64(e.sealed),
              signature: Base.encode64(e.signature),
              sealed_by: e.sealed_by,
              sealer_public_key: e.sealer_public_key && Base.encode64(e.sealer_public_key)
            }
          end),
        members: Map.new(state.members, fn {user_id, key} -> {user_id, Base.encode64(key)} end),
        pending:
          Enum.map(state.pending, fn p ->
            %{user_id: p.user_id, public_key: Base.encode64(p.public_key), versions: p.versions}
          end)
      })
    end
  end

  @doc "A new key version: `version` and `envelopes` (user id => sealed and signature)."
  def create(conn, %{"id" => id, "version" => version, "envelopes" => envelopes})
      when is_map(envelopes) do
    with {:ok, decoded} <- decode_map(envelopes),
         :ok <- CommunityKeys.create_version(conn.assigns.current_user, id, version, decoded) do
      send_resp(conn, :created, "")
    end
  end

  def create(_conn, _params), do: {:error, {:invalid, "envelopes"}}

  @doc "Versions for members who lack them: a list of user id, version, sealed, signature."
  def share(conn, %{"id" => id, "envelopes" => envelopes}) when is_list(envelopes) do
    with {:ok, decoded} <- decode_list(envelopes),
         :ok <- CommunityKeys.share(conn.assigns.current_user, id, decoded) do
      send_resp(conn, :no_content, "")
    end
  end

  def share(_conn, _params), do: {:error, {:invalid, "envelopes"}}

  defp decode_map(envelopes) do
    Enum.reduce_while(envelopes, {:ok, %{}}, fn
      {user_id, %{"sealed" => sealed, "signature" => signature}}, {:ok, acc} ->
        case {Ecto.UUID.cast(user_id), b64(sealed), b64(signature)} do
          {{:ok, id}, {:ok, s}, {:ok, sig}} -> {:cont, {:ok, Map.put(acc, id, {s, sig})}}
          _ -> {:halt, {:error, {:invalid, "envelopes"}}}
        end

      _, _ ->
        {:halt, {:error, {:invalid, "envelopes"}}}
    end)
  end

  defp decode_list(envelopes) do
    Enum.reduce_while(envelopes, {:ok, []}, fn
      %{"user_id" => user_id, "version" => version, "sealed" => sealed, "signature" => sig},
      {:ok, acc}
      when is_integer(version) ->
        case {Ecto.UUID.cast(user_id), b64(sealed), b64(sig)} do
          {{:ok, id}, {:ok, s}, {:ok, signature}} ->
            {:cont, {:ok, [{id, version, s, signature} | acc]}}

          _ ->
            {:halt, {:error, {:invalid, "envelopes"}}}
        end

      _, _ ->
        {:halt, {:error, {:invalid, "envelopes"}}}
    end)
  end

  defp b64(value) when is_binary(value), do: Base.decode64(value)
  defp b64(_), do: :error
end
