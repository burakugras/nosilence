# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.TwoFactorRecoveryTest do
  @moduledoc "Lost authenticator and recovery codes: email, wait, cancel, finish (ADR 0062)."
  use NosilenceWeb.ConnCase, async: true

  import Ecto.Query

  import Nosilence.AccountsFixtures

  alias Nosilence.{Accounts, AccountSecurity, Repo}
  alias Nosilence.Accounts.{TOTP, User}
  alias NosilenceWeb.UserAuth

  @desktop "http://desktop.test"

  defp json_conn(origin \\ nil) do
    conn = build_conn() |> put_req_header("content-type", "application/json")
    if origin, do: put_req_header(conn, "origin", origin), else: conn
  end

  defp authed(token), do: json_conn() |> put_req_cookie(UserAuth.cookie_name(), token)

  # A user with two-step verification on and one signed-in device.
  defp enabled_user do
    user = confirmed_user_fixture()
    %{secret: text, setup: setup} = AccountSecurity.begin_setup(user)
    secret = Base.decode32!(text, padding: false)
    {:ok, user, _codes} = AccountSecurity.enable(user, setup, TOTP.code(secret, TOTP.step()))
    %{user: user, secret: secret, device: Accounts.create_session(user)}
  end

  defp ticket(user) do
    %{"two_factor" => true, "ticket" => ticket} =
      json_conn(@desktop)
      |> post(~p"/api/session", %{email: user.email, password: valid_password()})
      |> json_response(200)

    ticket
  end

  defp email_with_subject(email, subject) do
    receive do
      {:email, %Swoosh.Email{to: [{_, ^email}], subject: ^subject} = mail} -> mail
    after
      1_000 -> raise "no email #{inspect(subject)} for #{email}"
    end
  end

  # Asks for the link and opens it: the wait starts.
  defp start(user) do
    assert %{"status" => "sent"} =
             json_conn(@desktop)
             |> post(~p"/api/session/two-factor/recovery", %{ticket: ticket(user)})
             |> json_response(200)

    link = token_from_email(user.email)

    %{"recovery_at" => at} =
      json_conn()
      |> post(~p"/api/two-factor-recovery/confirm", %{token: link})
      |> json_response(200)

    cancel = token_from_email(user.email)
    {at, cancel}
  end

  defp make_ready(user),
    do:
      Repo.update_all(from(u in User, where: u.id == ^user.id),
        set: [two_factor_recovery_at: DateTime.add(DateTime.utc_now(:second), -60)]
      )

  test "after the wait, signing in turns it off and signs every device out" do
    %{user: user, device: device} = enabled_user()
    NosilenceWeb.Endpoint.subscribe("user:" <> user.id)

    {at, _cancel} = start(user)
    {:ok, at, _} = DateTime.from_iso8601(at)
    hours = DateTime.diff(at, DateTime.utc_now(), :hour)
    assert hours in 71..72
    # The signed-in device is told, and sees it in its settings.
    assert_receive %Phoenix.Socket.Broadcast{
      event: "two_factor_recovery",
      payload: %{recovery_at: ^at}
    }

    assert %{"enabled" => true, "recovery_at" => shown} =
             authed(device) |> get(~p"/api/account/two-factor") |> json_response(200)

    assert shown == DateTime.to_iso8601(at)

    # Signing in shows the waiting request; finishing it early is refused.
    assert %{"recovery_at" => _} =
             json_conn(@desktop)
             |> post(~p"/api/session", %{email: user.email, password: valid_password()})
             |> json_response(200)

    early =
      json_conn(@desktop) |> post(~p"/api/session/two-factor/recover", %{ticket: ticket(user)})

    assert %{"recovery_at" => _} = json_response(early, 409)

    make_ready(user)

    done =
      json_conn(@desktop) |> post(~p"/api/session/two-factor/recover", %{ticket: ticket(user)})

    assert %{"token" => token} = json_response(done, 200)
    reloaded = Repo.get!(User, user.id)
    refute AccountSecurity.enabled?(reloaded)
    assert reloaded.recovery_codes == [] and is_nil(reloaded.two_factor_recovery_at)
    # The other device is signed out; the new session works; the owner is told.
    assert Accounts.get_session(device) == nil
    assert {_, _} = Accounts.get_session(token)
    email_with_subject(user.email, "Two-step verification was turned off")

    # Next time, the password alone signs in.
    assert %{"token" => _} =
             json_conn(@desktop)
             |> post(~p"/api/session", %{email: user.email, password: valid_password()})
             |> json_response(200)
  end

  test "the cancel link stops it, and finishing then finds nothing" do
    %{user: user} = enabled_user()
    {_at, cancel} = start(user)

    assert json_conn()
           |> post(~p"/api/two-factor-recovery/cancel", %{token: cancel})
           |> response(204)

    email_with_subject(user.email, "Two-step verification stays on")

    gone =
      json_conn(@desktop) |> post(~p"/api/session/two-factor/recover", %{ticket: ticket(user)})

    assert json_response(gone, 404)
    assert AccountSecurity.enabled?(Repo.get!(User, user.id))
    # The link worked once.
    assert json_conn()
           |> post(~p"/api/two-factor-recovery/cancel", %{token: cancel})
           |> json_response(404)
  end

  test "a signed-in device cancels it" do
    %{user: user, device: device} = enabled_user()
    start(user)

    assert %{"recovery_at" => nil, "enabled" => true} =
             authed(device)
             |> post(~p"/api/account/two-factor/recovery/cancel")
             |> json_response(200)

    assert is_nil(Repo.get!(User, user.id).two_factor_recovery_at)
    email_with_subject(user.email, "Two-step verification stays on")
  end

  test "signing in with a code cancels it: the code was not lost after all" do
    %{user: user, secret: secret} = enabled_user()
    start(user)
    # A later step than the one used to turn it on.
    code = TOTP.code(secret, TOTP.step() + 1)

    assert %{"token" => _} =
             json_conn(@desktop)
             |> post(~p"/api/session/two-factor", %{ticket: ticket(user), code: code})
             |> json_response(200)

    assert is_nil(Repo.get!(User, user.id).two_factor_recovery_at)
    email_with_subject(user.email, "Two-step verification stays on")
  end

  test "asking again while it waits sends nothing new; bad links and tickets are refused" do
    %{user: user} = enabled_user()
    {at, _cancel} = start(user)

    assert %{"status" => "waiting", "recovery_at" => ^at} =
             json_conn(@desktop)
             |> post(~p"/api/session/two-factor/recovery", %{ticket: ticket(user)})
             |> json_response(200)

    refute_received {:email, _}

    assert json_conn()
           |> post(~p"/api/two-factor-recovery/confirm", %{token: "nope"})
           |> json_response(404)

    assert json_conn(@desktop)
           |> post(~p"/api/session/two-factor/recovery", %{ticket: "nope"})
           |> json_response(410)
  end

  test "on the web the ticket comes from the cookie" do
    %{user: user} = enabled_user()

    first =
      json_conn() |> post(~p"/api/session", %{email: user.email, password: valid_password()})

    cookie = first.resp_cookies["_nosilence_two_factor"].value

    assert %{"status" => "sent"} =
             json_conn()
             |> put_req_cookie("_nosilence_two_factor", cookie)
             |> post(~p"/api/session/two-factor/recovery")
             |> json_response(200)

    assert is_binary(token_from_email(user.email))
  end

  test "a link from before two-step verification was turned off does nothing" do
    %{user: user, secret: secret} = enabled_user()

    json_conn(@desktop)
    |> post(~p"/api/session/two-factor/recovery", %{ticket: ticket(user)})
    |> json_response(200)

    link = token_from_email(user.email)

    {:ok, _} =
      AccountSecurity.disable(Repo.get!(User, user.id), TOTP.code(secret, TOTP.step() + 1))

    assert json_conn()
           |> post(~p"/api/two-factor-recovery/confirm", %{token: link})
           |> json_response(404)

    assert is_nil(Repo.get!(User, user.id).two_factor_recovery_at)
  end
end
