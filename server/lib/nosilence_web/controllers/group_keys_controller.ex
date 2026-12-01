# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.GroupKeysController do
  @moduledoc """
  The message keys of a community (ADR 0030) or a conversation (ADR 0031), as
  sealed envelopes: the user's own, new versions made by a member's app, and
  versions given to members who lack them. Keys themselves never reach the
  server. The route names the place: `/communities/:id/keys` or
  `/conversations/:conversation_id/keys`.
  """
  use NosilenceWeb, :controller

  alias Nosilence.GroupKeys

  action_fallback NosilenceWeb.FallbackController

  defp place(%{"conversation_id" => id}), do: {:conversation, id}
  defp place(%{"id" => id}), do: {:community, id}

  def show(conn, params) do
    with {:ok, state} <- GroupKeys.state(conn.assigns.current_user, place(params)) do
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
          end),
        missing_escrow: state.missing_escrow
      })
    end
  end

  @doc "A new key version: `version` and `envelopes` (user id => sealed and signature)."
  def create(conn, %{"version" => version, "envelopes" => envelopes} = params)
      when is_map(envelopes) do
    with {:ok, decoded} <- decode_map(envelopes),
         {:ok, escrow} <- b64(params["escrow"]) |> invalid("escrow"),
         :ok <-
           GroupKeys.create_version(
             conn.assigns.current_user,
             place(params),
             version,
             decoded,
             escrow
           ) do
      send_resp(conn, :created, "")
    end
  end

  def create(_conn, _params), do: {:error, {:invalid, "envelopes"}}

  @doc "Versions for members who lack them: a list of user id, version, sealed, signature."
  def share(conn, %{"envelopes" => envelopes} = params) when is_list(envelopes) do
    with {:ok, decoded} <- decode_list(envelopes),
         :ok <- GroupKeys.share(conn.assigns.current_user, place(params), decoded) do
      send_resp(conn, :no_content, "")
    end
  end

  def share(_conn, _params), do: {:error, {:invalid, "envelopes"}}

  @doc "A version made before the escrow, sealed to it (ADR 0032): `version`, `escrow`."
  def escrow(conn, %{"version" => version, "escrow" => escrow} = params)
      when is_integer(version) do
    with {:ok, sealed} <- b64(escrow) |> invalid("escrow"),
         :ok <- GroupKeys.set_escrow(conn.assigns.current_user, place(params), version, sealed) do
      send_resp(conn, :no_content, "")
    end
  end

  def escrow(_conn, _params), do: {:error, {:invalid, "escrow"}}

  defp invalid({:ok, value}, _field), do: {:ok, value}
  defp invalid(_, field), do: {:error, {:invalid, field}}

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
