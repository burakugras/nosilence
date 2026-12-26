# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.SessionController do
  use NosilenceWeb, :controller

  alias Nosilence.{Accounts, AccountSecurity}
  alias NosilenceWeb.{RateLimited, UserAuth}

  import RateLimited, only: [per_ip: 2]

  # Sign-in tickets, tried per IP address (ADR 0149).
  plug :per_ip, :token_ip when action in [:two_factor_recover]

  @doc """
  The salt to derive the login key with, before signing in (ADR 0029). Every
  email gets one, so the answer does not reveal which emails have an account.
  """
  def salt(conn, %{"email" => email}) when is_binary(email) do
    case RateLimited.check(conn, login_salt: RateLimited.ip(conn)) do
      :ok -> json(conn, %{key_salt: Base.encode64(Nosilence.Keys.login_salt(email))})
      {:halted, conn} -> conn
    end
  end

  def salt(conn, _params),
    do: conn |> put_status(:unprocessable_entity) |> json(%{error: gettext("email is required")})

  def create(conn, %{"email" => email, "password" => password}) when is_binary(email) do
    with :ok <-
           RateLimited.check(conn,
             sign_in_ip: RateLimited.ip(conn),
             sign_in_email: email |> String.trim() |> String.downcase()
           ) do
      authenticate(conn, email, password)
    else
      {:halted, conn} -> conn
    end
  end

  def create(conn, _params) do
    conn |> put_status(:unauthorized) |> json(%{error: gettext("Wrong email or password.")})
  end

  defp authenticate(conn, email, password) do
    case Accounts.authenticate(email, password) do
      {:ok, user} ->
        # The desktop app stores the token itself; web pages only ever get the cookie.
        UserAuth.sign_in(conn, user)

      {:error, :unconfirmed} ->
        conn |> put_status(:forbidden) |> json(%{error: gettext("confirm your email first")})

      {:error, :invalid_credentials} ->
        # One message for unknown email and wrong password: no account enumeration.
        conn |> put_status(:unauthorized) |> json(%{error: gettext("Wrong email or password.")})
    end
  end

  @doc """
  The second step of signing in (ADR 0058): an authenticator or recovery code
  for the ticket the first step gave (the desktop app sends it, a web page has
  it in a cookie). Wrong codes count against the account, whichever ticket
  they came with.
  """
  def two_factor(conn, %{"code" => code} = params) when is_binary(code) do
    ticket = params["ticket"] || UserAuth.two_factor_cookie(conn)

    with {:ok, row, user} <- AccountSecurity.ticket_user(ticket),
         :ok <- RateLimited.check(conn, two_factor: user.id),
         {:ok, user} <- AccountSecurity.check_code(user, code),
         :ok <- AccountSecurity.spend_ticket(row) do
      # The code is at hand after all: a waiting request to turn it off stops (ADR 0062).
      if user.two_factor_recovery_at, do: AccountSecurity.cancel_recovery(user)

      conn
      |> UserAuth.delete_two_factor_cookie()
      |> UserAuth.start_session(user, row.sent_to == "desktop")
    else
      {:halted, conn} ->
        conn

      {:error, :invalid_code} ->
        conn |> put_status(:unauthorized) |> json(%{error: gettext("That code is not right.")})

      :error ->
        conn
        |> UserAuth.delete_two_factor_cookie()
        |> put_status(:gone)
        |> json(%{error: gettext("Sign-in expired. Start again.")})
    end
  end

  def two_factor(conn, _params),
    do: conn |> put_status(:unprocessable_entity) |> json(%{error: gettext("code is required")})

  @doc """
  Lost the authenticator and the recovery codes (ADR 0062): with a sign-in
  ticket, emails the link that starts the wait.
  """
  def two_factor_recovery(conn, params) do
    with {:ok, _row, user} <- AccountSecurity.ticket_user(ticket(conn, params)),
         :ok <- RateLimited.check(conn, two_factor: user.id) do
      case AccountSecurity.request_recovery(user) do
        {:ok, :sent} -> json(conn, %{status: "sent"})
        {:ok, {:pending, at}} -> json(conn, %{status: "waiting", recovery_at: at})
        {:error, :not_enabled} -> expired(conn)
      end
    else
      {:halted, conn} -> conn
      :error -> expired(conn)
    end
  end

  @doc "After the wait: turns two-step verification off and signs in (ADR 0062)."
  def two_factor_recover(conn, params) do
    with {:ok, row, user} <- AccountSecurity.ticket_user(ticket(conn, params)),
         {:ok, user, signed_out} <- AccountSecurity.complete_recovery(user),
         :ok <- AccountSecurity.spend_ticket(row) do
      Enum.each(signed_out, &NosilenceWeb.Gateway.Socket.disconnect_session(user.id, &1))

      conn
      |> UserAuth.delete_two_factor_cookie()
      |> UserAuth.start_session(user, row.sent_to == "desktop")
    else
      {:error, {:not_ready, at}} ->
        conn
        |> put_status(:conflict)
        |> json(%{error: gettext("The waiting time is not over yet."), recovery_at: at})

      {:error, :no_request} ->
        conn
        |> put_status(:not_found)
        |> json(%{error: gettext("There is no request to finish.")})

      :error ->
        expired(conn)
    end
  end

  defp ticket(conn, params), do: params["ticket"] || UserAuth.two_factor_cookie(conn)

  defp expired(conn) do
    conn
    |> UserAuth.delete_two_factor_cookie()
    |> put_status(:gone)
    |> json(%{error: gettext("Sign-in expired. Start again.")})
  end

  def delete(conn, _params) do
    if token = conn.assigns.session_token, do: Accounts.delete_session(token)
    # Close this device's live connection too; other devices keep theirs.
    if user = conn.assigns.current_user,
      do: NosilenceWeb.Gateway.Socket.disconnect_session(user.id, conn.assigns.session_id)

    conn |> UserAuth.delete_session_cookie() |> send_resp(:no_content, "")
  end

  def show(conn, _params) do
    json(conn, %{user: user_json(conn.assigns.current_user)})
  end

  defp user_json(user), do: NosilenceWeb.UserJSON.user(user)
end
