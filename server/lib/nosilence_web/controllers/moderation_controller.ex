# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ModerationController do
  @moduledoc "Bans, timeouts and the moderation log of a community (ADR 0034)."
  use NosilenceWeb, :controller

  alias Nosilence.Moderation
  alias Nosilence.Voice

  action_fallback NosilenceWeb.FallbackController

  import NosilenceWeb.RateLimited, only: [per_user: 2]
  plug :per_user, :community_change when action in [:ban, :unban, :timeout]

  def bans(conn, %{"id" => id}) do
    with {:ok, bans} <- Moderation.list_bans(conn.assigns.current_user, id),
         do: json(conn, %{bans: bans})
  end

  def ban(conn, %{"id" => id, "user_id" => user_id} = params) do
    with {:ok, %{voice_rooms: rooms}} <-
           Moderation.ban(conn.assigns.current_user, id, user_id, params) do
      # Out of voice at once, as with a removal.
      Voice.remove_from_rooms(rooms, user_id)
      send_resp(conn, :no_content, "")
    end
  end

  def unban(conn, %{"id" => id, "user_id" => user_id}) do
    with :ok <- Moderation.unban(conn.assigns.current_user, id, user_id),
         do: send_resp(conn, :no_content, "")
  end

  def timeout(conn, %{"id" => id, "user_id" => user_id} = params) do
    with {:ok, %{membership: m, voice_rooms: rooms}} <-
           Moderation.timeout(conn.assigns.current_user, id, user_id, params["seconds"], params) do
      if m.timed_out_until do
        Voice.remove_from_rooms(rooms, m.user_id)
        for room <- rooms, do: Nosilence.Voice.Watchdog.left(room, m.user_id)
      end

      json(conn, %{timed_out_until: m.timed_out_until})
    end
  end

  def log(conn, %{"id" => id}) do
    with {:ok, entries} <- Moderation.list_log(conn.assigns.current_user, id),
         do: json(conn, %{entries: entries, kept_days: Moderation.log_days()})
  end
end
