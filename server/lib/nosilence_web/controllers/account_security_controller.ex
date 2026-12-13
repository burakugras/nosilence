# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.AccountSecurityController do
  @moduledoc "Two-step verification and signed-in devices, in Settings > Account (ADR 0058)."
  use NosilenceWeb, :controller

  alias Nosilence.AccountSecurity
  alias NosilenceWeb.Gateway.Socket
  alias NosilenceWeb.RateLimited

  def show(conn, _params), do: json(conn, AccountSecurity.status(conn.assigns.current_user))

  @doc "A signed-in device stops a waiting request to turn it off (ADR 0062)."
  def cancel_recovery(conn, _params) do
    user = conn.assigns.current_user
    :ok = AccountSecurity.cancel_recovery(user)
    json(conn, AccountSecurity.status(%{user | two_factor_recovery_at: nil}))
  end

  def setup(conn, _params) do
    user = conn.assigns.current_user

    if AccountSecurity.enabled?(user) do
      conn
      |> put_status(:conflict)
      |> json(%{error: gettext("Two-step verification is already on.")})
    else
      json(conn, AccountSecurity.begin_setup(user))
    end
  end

  def enable(conn, %{"setup" => setup, "code" => code}) do
    user = conn.assigns.current_user

    with :ok <- RateLimited.check(conn, two_factor: user.id) do
      case AccountSecurity.enable(user, setup, code) do
        {:ok, user, codes} ->
          json(conn, Map.put(AccountSecurity.status(user), :recovery_codes, codes))

        {:error, :invalid_code} ->
          wrong_code(conn)

        {:error, :already_enabled} ->
          conn
          |> put_status(:conflict)
          |> json(%{error: gettext("Two-step verification is already on.")})

        {:error, :setup_expired} ->
          conn |> put_status(:gone) |> json(%{error: gettext("This setup expired. Start again.")})
      end
    else
      {:halted, conn} -> conn
    end
  end

  def enable(conn, _params), do: wrong_code(conn)

  def disable(conn, %{"code" => code}) do
    with {:ok, user} <- may_change(conn),
         {:ok, user} <- AccountSecurity.disable(user, code) do
      json(conn, AccountSecurity.status(user))
    else
      refused -> refuse(conn, refused)
    end
  end

  def disable(conn, _params), do: wrong_code(conn)

  def recovery_codes(conn, %{"code" => code}) do
    with {:ok, user} <- may_change(conn),
         {:ok, user, codes} <- AccountSecurity.regenerate_recovery_codes(user, code) do
      json(conn, Map.put(AccountSecurity.status(user), :recovery_codes, codes))
    else
      refused -> refuse(conn, refused)
    end
  end

  def recovery_codes(conn, _params), do: wrong_code(conn)

  # Changing it needs it on, and code attempts are limited per account.
  defp may_change(conn) do
    user = conn.assigns.current_user

    with :ok <- RateLimited.check(conn, two_factor: user.id) do
      if AccountSecurity.enabled?(user), do: {:ok, user}, else: {:error, :off}
    end
  end

  defp refuse(_conn, {:halted, conn}), do: conn
  defp refuse(conn, {:error, :invalid_code}), do: wrong_code(conn)

  defp refuse(conn, {:error, :off}),
    do: conn |> put_status(:conflict) |> json(%{error: gettext("Two-step verification is off.")})

  defp wrong_code(conn),
    do: conn |> put_status(:unauthorized) |> json(%{error: gettext("That code is not right.")})

  ## Signed-in devices

  def sessions(conn, _params) do
    current = conn.assigns.session_id

    sessions =
      for s <- AccountSecurity.list_sessions(conn.assigns.current_user) do
        %{
          id: s.id,
          device: s.device,
          signed_in_at: s.inserted_at,
          last_seen_at: s.last_seen_at,
          current: s.id == current
        }
      end

    json(conn, %{sessions: sessions})
  end

  def revoke(conn, %{"id" => id}) do
    user = conn.assigns.current_user

    cond do
      id == conn.assigns.session_id ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(%{error: gettext("Use Sign out for this device.")})

      AccountSecurity.revoke_session(user, id) == :ok ->
        Socket.disconnect_session(user.id, id)
        send_resp(conn, :no_content, "")

      true ->
        conn |> put_status(:not_found) |> json(%{error: gettext("not found")})
    end
  end

  def revoke_others(conn, _params) do
    user = conn.assigns.current_user
    ids = AccountSecurity.revoke_other_sessions(user, conn.assigns.session_id)
    for id <- ids, do: Socket.disconnect_session(user.id, id)
    json(conn, %{signed_out: length(ids)})
  end
end
