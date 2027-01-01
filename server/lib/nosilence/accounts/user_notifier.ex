# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Accounts.UserNotifier do
  @moduledoc """
  Account emails. In development they land in the local mailbox at
  http://127.0.0.1:4000/dev/mailbox instead of being sent.
  """
  use Gettext, backend: NosilenceWeb.Gettext
  import Swoosh.Email

  alias Nosilence.Mailer

  @from {"Nosilence", "no-reply@nosilence.local"}

  def deliver_confirmation(user, url) do
    in_language(user, fn ->
      deliver(
        user.email,
        gettext("Confirm your Nosilence account"),
        gettext(
          """
          Hi %{name},

          Confirm your email address to finish creating your account:

          %{url}

          The page asks for the password you chose when signing up. The link works once and expires in 7 days.
          If you did not sign up, ignore this email: the account stays closed.
          """,
          name: user.display_name,
          url: url
        )
      )
    end)
  end

  @doc "Someone signed up with the address of an account (ADR 0196): only its owner hears it."
  def deliver_already_registered(user, url) do
    in_language(user, fn ->
      deliver(
        user.email,
        gettext("You already have a Nosilence account"),
        gettext(
          """
          Hi %{name},

          Someone tried to create a Nosilence account with this email address, but there already is one.

          If it was you, sign in as usual. If you do not know the password, set a new one with this link:

          %{url}

          The link works once and expires in 1 hour. If it was not you, ignore this email; nothing has changed.
          """,
          name: user.display_name,
          url: url
        )
      )
    end)
  end

  def deliver_password_reset(user, url) do
    in_language(user, fn ->
      deliver(
        user.email,
        gettext("Reset your Nosilence password"),
        gettext(
          """
          Hi %{name},

          Set a new password with this link:

          %{url}

          The link works once and expires in 1 hour. Resetting signs you out on all devices.
          If you did not ask for this, ignore this email; your password stays the same.
          """,
          name: user.display_name,
          url: url
        )
      )
    end)
  end

  def deliver_ownership_offer(user, community, deadline) do
    url = Application.fetch_env!(:nosilence, :app_url) <> "/c/" <> community.id

    in_language(user, fn ->
      deliver(
        user.email,
        gettext("You are offered ownership of %{community}", community: community.name),
        gettext(
          """
          Hi %{name},

          You have been offered ownership of the community "%{community}" on Nosilence.
          Accept or decline it in the app before %{deadline} UTC:

          %{url}

          If you do not answer by then, the next person on the list is asked.
          """,
          name: user.display_name,
          community: community.name,
          deadline: Calendar.strftime(deadline, "%Y-%m-%d %H:%M"),
          url: url
        )
      )
    end)
  end

  # Lost authenticator (ADR 0062).

  def deliver_two_factor_recovery(user, url) do
    in_language(user, fn ->
      deliver(
        user.email,
        gettext("Lost your Nosilence verification codes?"),
        gettext(
          """
          Hi %{name},

          Someone signed in with your password (or your Google account) and asked to
          turn off two-step verification, because the authenticator app and the
          recovery codes were lost.

          If it was you, start the request with this link:

          %{url}

          It then takes %{hours} hours, so that you can stop it if it was not you.
          The link works once and expires in 1 hour. If you did not ask, change your password.
          """,
          name: user.display_name,
          url: url,
          hours: Nosilence.AccountSecurity.recovery_wait_hours()
        )
      )
    end)
  end

  def deliver_two_factor_recovery_started(user, ready_at, cancel_url) do
    in_language(user, fn ->
      deliver(
        user.email,
        gettext("Two-step verification will be turned off"),
        gettext(
          """
          Hi %{name},

          A request to turn off two-step verification on your account was confirmed.
          It can be completed after %{time} UTC, by signing in
          with your password. Every device will then be signed out.

          If it was not you, cancel it now and change your password:

          %{url}

          Signing in with a code from your authenticator app also cancels it.
          """,
          name: user.display_name,
          time: Calendar.strftime(ready_at, "%Y-%m-%d %H:%M"),
          url: cancel_url
        )
      )
    end)
  end

  def deliver_two_factor_recovery_cancelled(user) do
    in_language(user, fn ->
      deliver(
        user.email,
        gettext("Two-step verification stays on"),
        gettext(
          """
          Hi %{name},

          The request to turn off two-step verification on your account was cancelled.
          Nothing changed.
          """,
          name: user.display_name
        )
      )
    end)
  end

  def deliver_two_factor_recovered(user) do
    in_language(user, fn ->
      deliver(
        user.email,
        gettext("Two-step verification was turned off"),
        gettext(
          """
          Hi %{name},

          Two-step verification on your account was turned off after the waiting
          time, and every other device was signed out. Turn it on again in
          Settings > Security with a new authenticator app.
          """,
          name: user.display_name
        )
      )
    end)
  end

  # Emails go out in the account's language (ADR 0084), whatever the request's.
  defp in_language(user, fun),
    do: Gettext.with_locale(NosilenceWeb.Gettext, Map.get(user, :locale) || "en", fun)

  defp deliver(to, subject, body) do
    email =
      new()
      |> to(to)
      |> from(@from)
      |> subject(subject)
      |> text_body(body)

    with {:ok, _meta} <- Mailer.deliver(email), do: {:ok, email}
  end
end
