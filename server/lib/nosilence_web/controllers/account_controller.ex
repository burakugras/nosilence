# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.AccountController do
  use NosilenceWeb, :controller

  alias Nosilence.Accounts
  alias NosilenceWeb.{ChangesetJSON, RateLimited}

  import NosilenceWeb.RateLimited, only: [per_ip: 2]

  # Links from emails, tried per IP address (ADR 0149).
  plug :per_ip, :token_ip when action in [:confirm, :check_confirmation, :reset_password]

  # Every action here may send an email: limit them per IP address.
  plug :limit_by_ip when action in [:register, :resend_confirmation, :request_password_reset]

  defp limit_by_ip(conn, _opts) do
    case RateLimited.check(conn, email_ip: RateLimited.ip(conn)) do
      :ok -> conn
      {:halted, conn} -> halt(conn)
    end
  end

  def register(conn, params) do
    attrs =
      params
      |> Map.take(["email", "display_name", "password", "key_salt", "age_confirmed", "locale"])
      # The device's language (ADR 0084); one the app does not speak is left out
      # rather than refusing the sign-up.
      |> Map.reject(fn {key, value} ->
        key == "locale" and value not in Nosilence.Accounts.User.locales()
      end)

    case Accounts.register_user(attrs) do
      # The same answer when the address has an account (ADR 0196).
      done when done == {:error, :registered} or elem(done, 0) == :ok ->
        conn |> put_status(:created) |> json(%{status: "confirmation email sent"})

      {:error, changeset} ->
        conn |> put_status(:unprocessable_entity) |> json(ChangesetJSON.errors(changeset))
    end
  end

  @doc """
  What the page of a confirmation link asks for the password with (ADR 0212):
  the address the link was sent to, and the salt to derive the login key.
  """
  def check_confirmation(conn, params) do
    case Accounts.confirmation(params["token"]) do
      {:ok, user} -> json(conn, %{email: user.email, key_salt: Base.encode64(user.key_salt)})
      {:error, :invalid_token} -> invalid_link(conn)
    end
  end

  def confirm(conn, params) do
    case Accounts.confirm_user(params["token"], params["password"]) do
      {:ok, _user} ->
        json(conn, %{status: "confirmed"})

      {:error, :wrong_password} ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(%{errors: %{password: [gettext("This is not the password chosen at sign-up.")]}})

      {:error, :invalid_token} ->
        invalid_link(conn)
    end
  end

  # Same answer whether or not the email exists.
  def resend_confirmation(conn, %{"email" => email}) when is_binary(email) do
    :ok = Accounts.resend_confirmation(email)

    conn
    |> put_status(:accepted)
    |> json(%{status: "if the account exists, an email is on its way"})
  end

  def request_password_reset(conn, %{"email" => email}) when is_binary(email) do
    :ok = Accounts.request_password_reset(email)

    conn
    |> put_status(:accepted)
    |> json(%{status: "if the account exists, an email is on its way"})
  end

  @doc """
  Checks a reset link when its page opens (ADR 0107), so a used or expired
  one says so at once instead of after a new password is typed. Limited per
  IP address like signing in, since it answers whether a token works.
  """
  def check_password_reset(conn, params) do
    with :ok <- RateLimited.check(conn, sign_in_ip: RateLimited.ip(conn)) do
      if Accounts.reset_token_valid?(params["token"]),
        do: json(conn, %{status: "ok"}),
        else: invalid_link(conn)
    else
      {:halted, conn} -> conn
    end
  end

  def reset_password(conn, %{"token" => token, "password" => password} = params)
      when is_binary(token) and is_binary(password) do
    case Accounts.reset_password(token, %{
           "password" => password,
           "key_salt" => params["key_salt"]
         }) do
      {:ok, user} ->
        # Every session was signed out; close their live connections as well.
        NosilenceWeb.Gateway.Socket.disconnect_user(user.id)
        json(conn, %{status: "password changed"})

      {:error, :invalid_token} ->
        invalid_link(conn)

      {:error, changeset} ->
        conn |> put_status(:unprocessable_entity) |> json(ChangesetJSON.errors(changeset))
    end
  end

  def reset_password(conn, _params), do: invalid_link(conn)

  defp invalid_link(conn) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{error: gettext("This link is invalid or has expired.")})
  end
end
