# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.TwoFactorRecoveryController do
  @moduledoc """
  The links in the lost-authenticator emails (ADR 0062): one starts the wait,
  the other cancels it. Neither needs a session: the person may have no
  device signed in.
  """
  use NosilenceWeb, :controller

  import NosilenceWeb.RateLimited, only: [per_ip: 2]

  # Links from emails, tried per IP address (ADR 0149).
  plug :per_ip, :token_ip when action in [:confirm, :cancel]

  alias Nosilence.AccountSecurity

  def confirm(conn, %{"token" => token}) do
    case AccountSecurity.confirm_recovery(token) do
      {:ok, _user, ready_at} -> json(conn, %{recovery_at: ready_at})
      :error -> bad_link(conn)
    end
  end

  def confirm(conn, _params), do: bad_link(conn)

  def cancel(conn, %{"token" => token}) do
    case AccountSecurity.cancel_recovery_by_token(token) do
      :ok -> send_resp(conn, :no_content, "")
      :error -> bad_link(conn)
    end
  end

  def cancel(conn, _params), do: bad_link(conn)

  defp bad_link(conn),
    do:
      conn
      |> put_status(:not_found)
      |> json(%{error: gettext("This link is invalid or has expired.")})
end
