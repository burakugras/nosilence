# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.AccountSecurityControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures

  alias Nosilence.{Accounts, AccountSecurity}
  alias Nosilence.Accounts.TOTP
  alias NosilenceWeb.UserAuth

  @desktop "http://desktop.test"
  @firefox "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"

  defp json_conn(origin \\ nil) do
    conn =
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_header("user-agent", @firefox)

    if origin, do: put_req_header(conn, "origin", origin), else: conn
  end

  defp authed(token), do: json_conn() |> put_req_cookie(UserAuth.cookie_name(), token)

  # Turns two-step verification on through the API, as the settings page does.
  defp turn_on(token) do
    %{"secret" => text, "setup" => setup} =
      authed(token) |> post(~p"/api/account/two-factor/setup") |> json_response(200)

    secret = Base.decode32!(text, padding: false)

    %{"enabled" => true, "recovery_codes" => codes} =
      authed(token)
      |> post(~p"/api/account/two-factor", %{setup: setup, code: TOTP.code(secret, TOTP.step())})
      |> json_response(200)

    {secret, codes}
  end

  defp sign_in(conn, user),
    do: post(conn, ~p"/api/session", %{email: user.email, password: valid_password()})

  test "turning it on, then signing in on the web asks for the code" do
    user = confirmed_user_fixture()
    token = Accounts.create_session(user)

    assert %{"enabled" => false} =
             authed(token) |> get(~p"/api/account/two-factor") |> json_response(200)

    {secret, _codes} = turn_on(token)

    first = sign_in(json_conn(), user)
    assert %{"two_factor" => true} = body = json_response(first, 200)
    # The web never sees the ticket nor gets a session before the code.
    refute body["ticket"]
    refute first.resp_cookies[UserAuth.cookie_name()]
    ticket = first.resp_cookies["_nosilence_two_factor"]
    assert ticket.http_only

    wrong =
      json_conn()
      |> put_req_cookie("_nosilence_two_factor", ticket.value)
      |> post(~p"/api/session/two-factor", %{code: "000000"})

    assert json_response(wrong, 401)

    ok =
      json_conn()
      |> put_req_cookie("_nosilence_two_factor", ticket.value)
      |> post(~p"/api/session/two-factor", %{code: TOTP.code(secret, TOTP.step() + 1)})

    assert %{"user" => %{"id" => id}} = json_response(ok, 200)
    assert id == user.id
    assert Accounts.get_user_by_session(ok.resp_cookies[UserAuth.cookie_name()].value)

    # The ticket is used up.
    again =
      json_conn()
      |> put_req_cookie("_nosilence_two_factor", ticket.value)
      |> post(~p"/api/session/two-factor", %{code: "123456"})

    assert json_response(again, 410)
  end

  test "the desktop app gets the ticket and then the session token; recovery codes work" do
    user = confirmed_user_fixture()
    {_secret, [recovery | _]} = turn_on(Accounts.create_session(user))

    assert %{"two_factor" => true, "ticket" => ticket} =
             json_conn(@desktop) |> sign_in(user) |> json_response(200)

    ok =
      json_conn(@desktop)
      |> post(~p"/api/session/two-factor", %{ticket: ticket, code: recovery})

    assert %{"token" => token} = json_response(ok, 200)
    {session, _} = Accounts.get_session(token)
    assert session.device == "Nosilence app on Windows"
  end

  test "wrong codes are limited per account" do
    user = confirmed_user_fixture()
    turn_on(Accounts.create_session(user))

    %{"two_factor" => true, "ticket" => ticket} =
      json_conn(@desktop) |> sign_in(user) |> json_response(200)

    statuses =
      for _ <- 1..6 do
        json_conn(@desktop)
        |> post(~p"/api/session/two-factor", %{ticket: ticket, code: "000000"})
        |> Map.fetch!(:status)
      end

    # Five tries a minute per account; turning it on above was the first.
    assert statuses == [401, 401, 401, 401, 429, 429]
  end

  test "turning it off and new recovery codes need a right code" do
    user = confirmed_user_fixture()
    token = Accounts.create_session(user)
    {secret, [r1 | _]} = turn_on(token)

    assert authed(token)
           |> post(~p"/api/account/two-factor/disable", %{code: "000000"})
           |> json_response(401)

    assert %{"recovery_codes" => [_ | _], "recovery_codes_left" => 10} =
             authed(token)
             |> post(~p"/api/account/two-factor/recovery-codes", %{
               code: TOTP.code(secret, TOTP.step() + 1)
             })
             |> json_response(200)

    # The old codes no longer work.
    assert authed(token)
           |> post(~p"/api/account/two-factor/disable", %{code: r1})
           |> json_response(401)

    assert authed(token)
           |> post(~p"/api/account/two-factor/setup")
           |> json_response(409)
  end

  describe "a new password (ADR 0107)" do
    test "the current one must match; then other devices are signed out, this one stays" do
      user = confirmed_user_fixture()
      here = json_conn() |> sign_in(user)
      token = here.resp_cookies[UserAuth.cookie_name()].value
      other = Accounts.create_session(user, "Nosilence app on Windows")
      salt = Base.encode64(:crypto.strong_rand_bytes(16))
      new = "a brand new login key here"

      assert %{"errors" => %{"current_password" => [_]}} =
               authed(token)
               |> put(~p"/api/account/password", %{
                 current_password: "not it at all, no",
                 password: new,
                 key_salt: salt
               })
               |> json_response(422)

      assert %{"errors" => %{"password" => [_]}} =
               authed(token)
               |> put(~p"/api/account/password", %{
                 current_password: valid_password(),
                 password: "short",
                 key_salt: salt
               })
               |> json_response(422)

      assert %{"signed_out" => 1} =
               authed(token)
               |> put(~p"/api/account/password", %{
                 current_password: valid_password(),
                 password: new,
                 key_salt: salt
               })
               |> json_response(200)

      assert Accounts.get_user_by_session(token)
      refute Accounts.get_user_by_session(other)
      assert {:ok, _} = Accounts.authenticate(user.email, new)
      assert {:error, _} = Accounts.authenticate(user.email, valid_password())
      assert Accounts.get_user(user.id).key_salt == Base.decode64!(salt)
    end

    test "an account without a password cannot set one this way; a bad request is refused" do
      user = confirmed_user_fixture()
      token = Accounts.create_session(user)

      assert %{"error" => _} =
               authed(token) |> put(~p"/api/account/password", %{}) |> json_response(422)

      {:ok, _} = user |> Ecto.Changeset.change(hashed_password: nil) |> Nosilence.Repo.update()

      assert %{"error" => _} =
               authed(token)
               |> put(~p"/api/account/password", %{
                 current_password: "anything at all here",
                 password: "a brand new login key here",
                 key_salt: Base.encode64(:crypto.strong_rand_bytes(16))
               })
               |> json_response(422)
    end
  end

  describe "signed-in devices" do
    test "lists sessions, marks this one, signs others out" do
      user = confirmed_user_fixture()
      %{"user" => _} = json_conn() |> sign_in(user) |> json_response(200)
      here = json_conn() |> sign_in(user)
      token = here.resp_cookies[UserAuth.cookie_name()].value
      other = Accounts.create_session(user, "Nosilence app on Windows")
      {other_row, _} = Accounts.get_session(other)
      {here_row, _} = Accounts.get_session(token)

      assert %{"sessions" => sessions} =
               authed(token) |> get(~p"/api/account/sessions") |> json_response(200)

      assert length(sessions) == 3

      assert [%{"device" => "Firefox on Windows", "current" => true}] =
               Enum.filter(sessions, & &1["current"])

      NosilenceWeb.Endpoint.subscribe("user:" <> user.id)

      assert authed(token) |> delete(~p"/api/account/sessions/#{other_row.id}") |> response(204)
      other_id = other_row.id
      assert_receive %Phoenix.Socket.Broadcast{event: "session_ended", payload: %{id: ^other_id}}
      refute Accounts.get_user_by_session(other)

      assert authed(token)
             |> delete(~p"/api/account/sessions/#{here_row.id}")
             |> json_response(422)

      assert %{"signed_out" => 1} =
               authed(token)
               |> post(~p"/api/account/sessions/sign-out-others")
               |> json_response(200)

      assert [%{"current" => true}] =
               authed(token)
               |> get(~p"/api/account/sessions")
               |> json_response(200)
               |> Map.fetch!("sessions")
    end

    test "another user's session cannot be signed out" do
      mine = Accounts.create_session(confirmed_user_fixture())
      theirs = Accounts.create_session(confirmed_user_fixture())
      {row, _} = Accounts.get_session(theirs)

      assert authed(mine) |> delete(~p"/api/account/sessions/#{row.id}") |> json_response(404)
      assert Accounts.get_user_by_session(theirs)
    end
  end

  test "the device label comes from the user agent" do
    label = fn agent, desktop? ->
      build_conn() |> put_req_header("user-agent", agent) |> UserAuth.device(desktop?)
    end

    edge =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"

    safari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

    assert label.(edge, false) == "Edge on Windows"
    assert label.(safari, false) == "Safari on iOS"
    assert label.(edge, true) == "Nosilence app on Windows"
    assert label.("curl/8.0", false) == nil
    assert AccountSecurity.enabled?(confirmed_user_fixture()) == false
  end
end
