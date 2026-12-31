# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.EventController do
  @moduledoc "A community's scheduled events (ADR 0045)."
  use NosilenceWeb, :controller

  alias Nosilence.ScheduledEvents

  action_fallback NosilenceWeb.FallbackController

  import NosilenceWeb.RateLimited, only: [per_user: 2]

  plug :per_user,
       :community_change
       when action in [:create, :update, :delete, :start, :finish, :skip, :interest]

  def index(conn, %{"community_id" => id}) do
    with {:ok, events} <- ScheduledEvents.list(conn.assigns.current_user, id),
         do: json(conn, %{events: events})
  end

  def upcoming(conn, _params),
    do: json(conn, %{events: ScheduledEvents.upcoming(conn.assigns.current_user)})

  def create(conn, %{"community_id" => id} = params) do
    with {:ok, event} <- ScheduledEvents.create(conn.assigns.current_user, id, fields(params)),
         do: conn |> put_status(:created) |> json(%{event: event})
  end

  def update(conn, %{"id" => id} = params) do
    with {:ok, event} <- ScheduledEvents.update(conn.assigns.current_user, id, fields(params)),
         do: json(conn, %{event: event})
  end

  def delete(conn, %{"id" => id}) do
    with :ok <- ScheduledEvents.delete(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def start(conn, %{"id" => id} = params) do
    with :ok <- ScheduledEvents.start(conn.assigns.current_user, id, params["starts_at"]),
         do: send_resp(conn, :no_content, "")
  end

  def finish(conn, %{"id" => id} = params) do
    with :ok <- ScheduledEvents.finish(conn.assigns.current_user, id, params["starts_at"]),
         do: send_resp(conn, :no_content, "")
  end

  def skip(conn, %{"id" => id} = params) do
    with :ok <- ScheduledEvents.skip(conn.assigns.current_user, id, params["starts_at"]),
         do: send_resp(conn, :no_content, "")
  end

  def interest(conn, %{"id" => id} = params) do
    with :ok <-
           ScheduledEvents.set_interest(conn.assigns.current_user, id, params["interested"]),
         do: send_resp(conn, :no_content, "")
  end

  defp fields(params),
    do:
      Map.take(
        params,
        ~w(client_id title description channel_id location starts_at ends_at repeat time_zone
           repeat_until)
      )
end
