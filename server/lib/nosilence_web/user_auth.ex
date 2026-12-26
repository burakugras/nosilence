# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.UserAuth do
  @moduledoc """
  Session handling for the JSON API.

  Web clients keep the session token in an HttpOnly cookie that JavaScript
  cannot read. The cookie is `SameSite=Lax`, and state-changing requests must
  be JSON (`require_json/2`), which a cross-site form cannot send; together
  this blocks cross-site request forgery without a separate CSRF token.
  """
  use Gettext, backend: NosilenceWeb.Gettext
  import Plug.Conn
  import Phoenix.Controller, only: [json: 2]

  alias Nosilence.{Accounts, AccountSecurity}

  @cookie "_nosilence_session"
  # The web's sign-in ticket between the password and the authenticator code (ADR 0058).
  @two_factor_cookie "_nosilence_two_factor"

  def cookie_name, do: @cookie

  @doc """
  Assigns `:current_user` (or nil) from the session: the HttpOnly cookie on the
  web, an `Authorization: Bearer` header in the desktop app (which keeps the
  token in the operating system's credential store). A bearer token is not sent
  by browsers on their own, so it needs no CSRF protection.
  """
  def fetch_current_user(conn, _opts) do
    conn = fetch_cookies(conn)
    token = bearer_token(conn) || conn.cookies[@cookie]

    case token && Accounts.get_session(token) do
      {session, user} ->
        conn
        |> assign(:current_user, user)
        |> assign(:session_token, token)
        |> assign(:session_id, session.id)

      _ ->
        conn
        |> assign(:current_user, nil)
        |> assign(:session_token, nil)
        |> assign(:session_id, nil)
    end
  end

  defp bearer_token(conn) do
    case get_req_header(conn, "authorization") do
      ["Bearer " <> token] -> token
      _ -> nil
    end
  end

  @doc "True for requests from the desktop app (its WebView's Origin)."
  def desktop_origin?(conn) do
    case get_req_header(conn, "origin") do
      [origin] -> origin in desktop_origins()
      _ -> false
    end
  end

  def desktop_origins, do: Application.get_env(:nosilence, :desktop_origins, [])

  @doc """
  Signs `user` in and answers with JSON: the desktop app gets the session
  token in the reply, web pages only the HttpOnly cookie. With two-step
  verification on, answers `two_factor: true` instead (`ask_for_code/3`).
  """
  def sign_in(conn, user, desktop? \\ nil) do
    desktop? = if is_nil(desktop?), do: desktop_origin?(conn), else: desktop?

    if AccountSecurity.enabled?(user) do
      ask_for_code(conn, user, desktop?)
    else
      start_session(conn, user, desktop?)
    end
  end

  @doc "Creates the session and answers with JSON, after every check passed."
  def start_session(conn, user, desktop?) do
    token = Accounts.create_session(user, device(conn, desktop?))
    conn = log_sign_in(conn, user)
    user_json = NosilenceWeb.UserJSON.user(user)

    if desktop? do
      json(conn, %{user: user_json, token: token})
    else
      conn |> put_session_cookie(token) |> json(%{user: user_json})
    end
  end

  # The second step: the desktop app keeps the ticket itself; a web page has it
  # in an HttpOnly cookie, so page scripts never see it.
  defp ask_for_code(conn, user, desktop?) do
    ticket = AccountSecurity.create_ticket(user, desktop?)

    # A request to turn it off that waits, or is ready (ADR 0062).
    reply = %{two_factor: true, recovery_at: user.two_factor_recovery_at}

    if desktop? do
      json(conn, Map.put(reply, :ticket, ticket))
    else
      conn |> put_two_factor_cookie(ticket) |> json(reply)
    end
  end

  def put_two_factor_cookie(conn, ticket) do
    put_resp_cookie(conn, @two_factor_cookie, ticket,
      http_only: true,
      secure: Application.get_env(:nosilence, :secure_cookies, true),
      same_site: "Lax",
      max_age: 10 * 60
    )
  end

  def two_factor_cookie(conn), do: fetch_cookies(conn).cookies[@two_factor_cookie]

  def delete_two_factor_cookie(conn) do
    delete_resp_cookie(conn, @two_factor_cookie,
      http_only: true,
      secure: Application.get_env(:nosilence, :secure_cookies, true),
      same_site: "Lax"
    )
  end

  @doc """
  The label the sessions list shows, from the request's user agent: "Firefox
  on Windows", "Nosilence app on Windows". Only the label is kept.
  """
  def device(conn, desktop?) do
    agent = conn |> get_req_header("user-agent") |> List.first("")
    os = os_name(agent)
    app = if desktop?, do: "Nosilence app", else: browser_name(agent)

    case {app, os} do
      {nil, nil} -> nil
      {nil, os} -> os
      {app, nil} -> app
      {app, os} -> "#{app} on #{os}"
    end
  end

  # Order matters: Edge and Opera also say "Chrome", Chrome also says "Safari".
  defp browser_name(agent) do
    cond do
      agent =~ "Edg/" -> "Edge"
      agent =~ "OPR/" -> "Opera"
      agent =~ "Firefox/" -> "Firefox"
      agent =~ "Chrome/" -> "Chrome"
      agent =~ "Safari/" -> "Safari"
      true -> nil
    end
  end

  defp os_name(agent) do
    cond do
      agent =~ "Windows" -> "Windows"
      agent =~ ~r/iPhone|iPad/ -> "iOS"
      agent =~ "Android" -> "Android"
      agent =~ "Mac OS X" -> "macOS"
      agent =~ "CrOS" -> "ChromeOS"
      agent =~ "Linux" -> "Linux"
      true -> nil
    end
  end

  @doc "Records a sign-in in the legally required traffic log (IP address and port)."
  def log_sign_in(conn, user) do
    # Behind a trusted proxy: the client's address and port (ADR 0149).
    %{port: peer_port} = get_peer_data(conn)
    port = conn.private[:client_port] || peer_port
    Nosilence.TrafficLog.record(user.id, "sign_in", {conn.remote_ip, port})
    Nosilence.Metrics.count("sign_ins")
    conn
  end

  def require_authenticated(%{assigns: %{current_user: %{}}} = conn, _opts), do: conn

  def require_authenticated(conn, _opts) do
    conn
    |> put_status(:unauthorized)
    |> json(%{error: gettext("not signed in")})
    |> halt()
  end

  @doc "Rejects state-changing requests that are not JSON (forms, plain text)."
  def require_json(%{method: method} = conn, _opts) when method in ~w(POST PUT PATCH DELETE) do
    case get_req_header(conn, "content-type") do
      ["application/json" <> _] ->
        conn

      _ ->
        conn
        |> put_status(:unsupported_media_type)
        |> json(%{error: gettext("send JSON")})
        |> halt()
    end
  end

  def require_json(conn, _opts), do: conn

  def put_session_cookie(conn, token) do
    put_resp_cookie(conn, @cookie, token,
      http_only: true,
      secure: Application.get_env(:nosilence, :secure_cookies, true),
      same_site: "Lax",
      max_age: Nosilence.Accounts.UserToken.session_validity_days() * 24 * 60 * 60
    )
  end

  def delete_session_cookie(conn) do
    delete_resp_cookie(conn, @cookie,
      http_only: true,
      secure: Application.get_env(:nosilence, :secure_cookies, true),
      same_site: "Lax"
    )
  end
end
