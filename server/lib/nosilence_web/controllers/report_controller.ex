# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ReportController do
  @moduledoc "Reports to a community's moderators (ADR 0053)."
  use NosilenceWeb, :controller

  alias Nosilence.Reports

  action_fallback NosilenceWeb.FallbackController

  def create(conn, %{"id" => id} = params) do
    with {:ok, report} <- Reports.create(conn.assigns.current_user, id, params) do
      conn |> put_status(:created) |> json(%{id: report.id})
    end
  end

  def index(conn, %{"id" => id} = params) do
    with {:ok, reports} <-
           Reports.list(conn.assigns.current_user, id, params["status"] || "open"),
         do: json(conn, %{reports: reports})
  end

  def count(conn, %{"id" => id}) do
    with {:ok, open} <- Reports.open_count(conn.assigns.current_user, id),
         do: json(conn, %{open: open})
  end

  def resolve(conn, %{"id" => id, "report_id" => report_id} = params) do
    with {:ok, closed} <- Reports.resolve(conn.assigns.current_user, id, report_id, params),
         do: json(conn, %{closed: closed})
  end
end
