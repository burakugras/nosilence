# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Accounts.UserNotifier do
  @moduledoc """
  Account emails. In development they land in the local mailbox at
  http://127.0.0.1:4000/dev/mailbox instead of being sent.
  """
  import Swoosh.Email

  alias Nosilence.Mailer

  @from {"Nosilence", "no-reply@nosilence.local"}

  def deliver_confirmation(user, url) do
    deliver(user.email, "Confirm your Nosilence account", """
    Hi #{user.display_name},

    Confirm your email address to finish creating your account:

    #{url}

    The link works once and expires in 7 days. If you did not sign up, ignore this email.
    """)
  end

  def deliver_password_reset(user, url) do
    deliver(user.email, "Reset your Nosilence password", """
    Hi #{user.display_name},

    Set a new password with this link:

    #{url}

    The link works once and expires in 1 hour. Resetting signs you out on all devices.
    If you did not ask for this, ignore this email; your password stays the same.
    """)
  end

  def deliver_ownership_offer(user, community, deadline) do
    url = Application.fetch_env!(:nosilence, :app_url) <> "/c/" <> community.id

    deliver(user.email, "You are offered ownership of #{community.name}", """
    Hi #{user.display_name},

    You have been offered ownership of the community "#{community.name}" on Nosilence.
    Accept or decline it in the app before #{Calendar.strftime(deadline, "%Y-%m-%d %H:%M")} UTC:

    #{url}

    If you do not answer by then, the next person on the list is asked.
    """)
  end

  # Lost authenticator (ADR 0062).

  def deliver_two_factor_recovery(user, url) do
    deliver(user.email, "Lost your Nosilence verification codes?", """
    Hi #{user.display_name},

    Someone signed in with your password (or your Google account) and asked to
    turn off two-step verification, because the authenticator app and the
    recovery codes were lost.

    If it was you, start the request with this link:

    #{url}

    It then takes #{Nosilence.AccountSecurity.recovery_wait_hours()} hours, so that you can stop it if it was not you.
    The link works once and expires in 1 hour. If you did not ask, change your password.
    """)
  end

  def deliver_two_factor_recovery_started(user, ready_at, cancel_url) do
    deliver(user.email, "Two-step verification will be turned off", """
    Hi #{user.display_name},

    A request to turn off two-step verification on your account was confirmed.
    It can be completed after #{Calendar.strftime(ready_at, "%Y-%m-%d %H:%M")} UTC, by signing in
    with your password. Every device will then be signed out.

    If it was not you, cancel it now and change your password:

    #{cancel_url}

    Signing in with a code from your authenticator app also cancels it.
    """)
  end

  def deliver_two_factor_recovery_cancelled(user) do
    deliver(user.email, "Two-step verification stays on", """
    Hi #{user.display_name},

    The request to turn off two-step verification on your account was cancelled.
    Nothing changed.
    """)
  end

  def deliver_two_factor_recovered(user) do
    deliver(user.email, "Two-step verification was turned off", """
    Hi #{user.display_name},

    Two-step verification on your account was turned off after the waiting
    time, and every other device was signed out. Turn it on again in
    Settings > Security with a new authenticator app.
    """)
  end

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
