# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.AccountSecurity do
  @moduledoc """
  Two-step verification and signed-in devices (ADR 0058).

  Two-step verification uses an authenticator app (TOTP, `Nosilence.Accounts.TOTP`).
  Turning it on takes two calls: `begin_setup/1` makes a secret and hands it
  to the app sealed in a 15-minute setup token (nothing is stored yet);
  `enable/3` checks a first code against it and only then stores the secret,
  so a setup someone abandons leaves nothing behind. Enabling also makes ten
  single-use recovery codes, shown once.

  With it on, signing in (password, Google, or the desktop app's Google
  handoff) gives a 10-minute sign-in ticket instead of a session; the session
  comes after `check_code/2` accepts an authenticator or recovery code.

  The secret is encrypted at rest with a key derived from the server's secret
  key base, so a copy of the database alone does not reveal it.
  """
  import Ecto.Query

  alias Nosilence.Accounts.{TOTP, User, UserNotifier, UserToken}
  alias Nosilence.Repo

  @setup_salt "totp setup"
  @setup_max_age 15 * 60
  @secret_salt "totp secret at rest"
  @recovery_count 10
  # A confirmed request to turn it off waits this long (ADR 0062).
  @recovery_wait_hours 72

  ## Status

  def enabled?(%User{totp_enabled_at: at}), do: not is_nil(at)

  def status(%User{} = user),
    do: %{
      enabled: enabled?(user),
      recovery_codes_left: length(user.recovery_codes),
      recovery_at: user.two_factor_recovery_at
    }

  ## Turning it on and off

  @doc """
  A new secret for the authenticator app: its Base32 text (to type in), the
  `otpauth://` link (for the QR code) and the sealed setup token.
  """
  def begin_setup(%User{} = user) do
    secret = TOTP.new_secret()

    %{
      secret: TOTP.encode(secret),
      uri: TOTP.uri(secret, user.email),
      setup: Phoenix.Token.encrypt(NosilenceWeb.Endpoint, @setup_salt, {user.id, secret})
    }
  end

  @doc """
  Turns two-step verification on once `code` matches the setup's secret.
  Returns `{:ok, user, recovery_codes}`; the codes are shown once.
  """
  def enable(%User{} = user, setup, code) when is_binary(setup) and is_binary(code) do
    user_id = user.id

    Repo.in_turn(User, user_id, fn ->
      enable_now(Repo.get!(User, user_id), setup, code)
    end)
    |> case do
      {:ok, user, codes} ->
        Nosilence.Accounts.tell_apps({:ok, user})
        {:ok, user, codes}

      error ->
        error
    end
  end

  def enable(_user, _setup, _code), do: {:error, :invalid_code}

  # The account as it is now: pressed twice, the second would replace the
  # recovery codes the first just showed (ADR 0208).
  defp enable_now(%User{id: user_id} = user, setup, code) do
    with false <- enabled?(user),
         {:ok, {^user_id, secret}} <-
           Phoenix.Token.decrypt(NosilenceWeb.Endpoint, @setup_salt, setup,
             max_age: @setup_max_age
           ),
         {:ok, step} <- TOTP.verify(secret, code, nil) do
      {codes, hashes} = new_recovery_codes()

      user =
        user
        |> Ecto.Changeset.change(
          totp_secret: seal(secret),
          totp_enabled_at: DateTime.utc_now(:second),
          totp_last_step: step,
          recovery_codes: hashes
        )
        |> Repo.update!()

      {:ok, user, codes}
    else
      true -> {:error, :already_enabled}
      :error -> {:error, :invalid_code}
      _ -> {:error, :setup_expired}
    end
  end

  @doc "Turns it off; needs a current code (or a recovery code)."
  def disable(%User{} = user, code) do
    with {:ok, user} <- check_code(user, code) do
      user
      |> Ecto.Changeset.change(
        totp_secret: nil,
        totp_enabled_at: nil,
        totp_last_step: nil,
        recovery_codes: [],
        two_factor_recovery_at: nil
      )
      |> Repo.update()
      |> Nosilence.Accounts.tell_apps()
    end
  end

  @doc "Ten new recovery codes in place of the old ones; needs a current code."
  def regenerate_recovery_codes(%User{} = user, code) do
    with {:ok, user} <- check_code(user, code) do
      {codes, hashes} = new_recovery_codes()
      user = user |> Ecto.Changeset.change(recovery_codes: hashes) |> Repo.update!()
      {:ok, user, codes}
    end
  end

  @doc """
  Accepts an authenticator code or an unused recovery code: `{:ok, user}`
  (a recovery code is used up) or `{:error, :invalid_code}`. Both are checked
  and spent with one conditional update each, so two requests racing with the
  same code cannot both succeed.
  """
  def check_code(%User{totp_secret: sealed} = user, code)
      when is_binary(sealed) and is_binary(code) do
    with {:ok, secret} <- unseal(sealed),
         {:ok, step} <- TOTP.verify(secret, code, user.totp_last_step),
         {1, _} <-
           Repo.update_all(
             from(u in User,
               where: u.id == ^user.id and (is_nil(u.totp_last_step) or u.totp_last_step < ^step)
             ),
             set: [totp_last_step: step]
           ) do
      {:ok, %{user | totp_last_step: step}}
    else
      _ -> use_recovery_code(user, code)
    end
  end

  def check_code(_user, _code), do: {:error, :invalid_code}

  defp use_recovery_code(user, code) do
    hash = recovery_hash(code)

    # Removed in the database, conditional on still being there: two requests
    # with the same code cannot both succeed.
    {count, _} =
      Repo.update_all(
        from(u in User,
          where: u.id == ^user.id and fragment("? = ANY(?)", ^hash, u.recovery_codes),
          update: [set: [recovery_codes: fragment("array_remove(?, ?)", u.recovery_codes, ^hash)]]
        ),
        []
      )

    if count == 1,
      do: {:ok, %{user | recovery_codes: List.delete(user.recovery_codes, hash)}},
      else: {:error, :invalid_code}
  end

  defp new_recovery_codes do
    codes =
      for _ <- 1..@recovery_count do
        <<a::binary-size(4), b::binary-size(4)>> =
          :crypto.strong_rand_bytes(5) |> Base.encode32(case: :lower, padding: false)

        a <> "-" <> b
      end

    {codes, Enum.map(codes, &recovery_hash/1)}
  end

  defp recovery_hash(code) do
    normal = code |> String.downcase() |> String.replace(~r/[\s-]/, "")
    :crypto.hash(:sha256, normal)
  end

  ## Lost authenticator and recovery codes (ADR 0062)
  #
  # The person must know the password (or sign in with Google), open a link
  # sent to the account's email, then wait `@recovery_wait_hours`. Meanwhile
  # the email has a link to cancel it, the signed-in devices show it, and
  # signing in with a code cancels it. Afterwards signing in turns two-step
  # verification off and signs every other device out.

  def recovery_wait_hours, do: @recovery_wait_hours

  @doc """
  For the user behind a sign-in ticket: emails the link that starts the wait.
  `{:ok, :sent}`, `{:ok, {:pending, at}}` when a request already waits, or
  `{:error, :not_enabled}`.
  """
  def request_recovery(%User{} = user) do
    cond do
      not enabled?(user) ->
        {:error, :not_enabled}

      at = user.two_factor_recovery_at ->
        {:ok, {:pending, at}}

      true ->
        # As for password resets: a few emails an hour per address, silently.
        with :ok <- Nosilence.RateLimit.hit(:email_address, String.downcase(user.email)) do
          {token, row} = UserToken.build(user, "two_factor_recovery", user.email)
          Repo.insert!(row)
          UserNotifier.deliver_two_factor_recovery(user, link("/recover-two-factor", token))
        end

        {:ok, :sent}
    end
  end

  @doc """
  The emailed link was opened: the wait starts (or goes on, if it had).
  `{:ok, user, ready_at}` or `:error` (a bad or old link, or two-step
  verification is off).
  """
  def confirm_recovery(token) when is_binary(token) do
    with {:ok, query} <- UserToken.verify_query(token, "two_factor_recovery"),
         %User{} = user <- Repo.one(query),
         true <- enabled?(user) do
      Repo.delete_all(UserToken.by_user_query(user, "two_factor_recovery"))

      case user.two_factor_recovery_at do
        nil -> start_recovery(user)
        at -> {:ok, user, at}
      end
    else
      _ -> :error
    end
  end

  def confirm_recovery(_token), do: :error

  defp start_recovery(user) do
    ready_at = DateTime.add(DateTime.utc_now(:second), @recovery_wait_hours, :hour)

    {count, _} =
      Repo.update_all(
        from(u in User,
          where:
            u.id == ^user.id and is_nil(u.two_factor_recovery_at) and
              not is_nil(u.totp_enabled_at)
        ),
        set: [two_factor_recovery_at: ready_at]
      )

    if count == 1 do
      {token, row} = UserToken.build(user, "cancel_recovery", user.email)
      Repo.insert!(row)

      UserNotifier.deliver_two_factor_recovery_started(
        user,
        ready_at,
        link("/cancel-two-factor-recovery", token)
      )

      announce(user, ready_at)
      {:ok, %{user | two_factor_recovery_at: ready_at}, ready_at}
    else
      # Another request started it a moment ago.
      user = Repo.get!(User, user.id)
      if at = user.two_factor_recovery_at, do: {:ok, user, at}, else: :error
    end
  end

  @doc "Stops a waiting request, if any; tells the user by email. Always `:ok`."
  def cancel_recovery(%User{} = user) do
    {count, _} =
      Repo.update_all(
        from(u in User, where: u.id == ^user.id and not is_nil(u.two_factor_recovery_at)),
        set: [two_factor_recovery_at: nil]
      )

    if count == 1 do
      Repo.delete_all(UserToken.by_user_query(user, ["two_factor_recovery", "cancel_recovery"]))
      UserNotifier.deliver_two_factor_recovery_cancelled(user)
      announce(user, nil)
    end

    :ok
  end

  @doc "Cancels with the link from the email: `:ok` or `:error` (a bad or old link)."
  def cancel_recovery_by_token(token) when is_binary(token) do
    with {:ok, query} <- UserToken.verify_query(token, "cancel_recovery"),
         %User{} = user <- Repo.one(query) do
      cancel_recovery(user)
    else
      _ -> :error
    end
  end

  def cancel_recovery_by_token(_token), do: :error

  @doc """
  After the wait, for the user behind a sign-in ticket: two-step verification
  goes off and every session is signed out. `{:ok, user, signed_out_ids}`,
  `{:error, {:not_ready, at}}` or `{:error, :no_request}`.
  """
  def complete_recovery(%User{two_factor_recovery_at: nil}), do: {:error, :no_request}

  def complete_recovery(%User{two_factor_recovery_at: at} = user) do
    if DateTime.after?(at, DateTime.utc_now()) do
      {:error, {:not_ready, at}}
    else
      off = [
        totp_secret: nil,
        totp_enabled_at: nil,
        totp_last_step: nil,
        recovery_codes: [],
        two_factor_recovery_at: nil
      ]

      # Only the request that was waiting: one cancelled meanwhile does nothing.
      case Repo.update_all(
             from(u in User, where: u.id == ^user.id and u.two_factor_recovery_at == ^at),
             set: off
           ) do
        {1, _} ->
          {_, ids} =
            Repo.delete_all(
              from(t in UserToken.by_user_query(user, ["session", "cancel_recovery"]),
                select: {t.context, t.id}
              )
            )

          UserNotifier.deliver_two_factor_recovered(user)
          announce(user, nil)
          {:ok, struct(user, off), for({"session", id} <- ids, do: id)}

        _ ->
          {:error, :no_request}
      end
    end
  end

  # The signed-in devices show a waiting request (or that it went).
  defp announce(user, ready_at) do
    NosilenceWeb.Endpoint.broadcast("user:" <> user.id, "two_factor_recovery", %{
      recovery_at: ready_at
    })
  end

  defp link(path, token),
    do: Application.fetch_env!(:nosilence, :app_url) <> path <> "?token=" <> token

  ## Sign-in tickets

  @doc """
  A ticket for the second step of signing in. `desktop` remembers that the
  desktop app asked, so the session token is handed back in the reply there.
  """
  def create_ticket(%User{} = user, desktop?) do
    {ticket, row} = UserToken.build(user, "two_factor", if(desktop?, do: "desktop", else: "web"))
    Nosilence.Accounts.insert_sign_in(user, row)
    ticket
  end

  @doc "The user behind a valid ticket: `{:ok, ticket_row, user}` or `:error`."
  def ticket_user(ticket) when is_binary(ticket) do
    with {:ok, query} <- UserToken.verify_query(ticket, "two_factor"),
         {row, user} <- Repo.one(query) do
      {:ok, row, user}
    else
      _ -> :error
    end
  end

  def ticket_user(_ticket), do: :error

  @doc "Uses the ticket up once the code was accepted."
  def spend_ticket(%UserToken{id: id}) do
    {count, _} = Repo.delete_all(from t in UserToken, where: t.id == ^id)
    if count == 1, do: :ok, else: :error
  end

  ## Signed-in devices

  @doc "The user's sessions, the most recently used first."
  def list_sessions(%User{} = user) do
    Repo.all(
      from t in UserToken.by_user_query(user, "session"),
        where: t.inserted_at > ago(^UserToken.session_validity_days(), "day"),
        order_by: [desc_nulls_last: t.last_seen_at, desc: t.inserted_at]
    )
  end

  @doc """
  Keeps the session just made (`new_id`) and the last used of the others, up to
  `max_sessions`. The new one is named: several of one second have no order.
  Without this a script signing in all day would fill the table and the list
  with devices (ADR 0198).
  """
  def end_old_sessions(%User{} = user, new_id) do
    most = Application.fetch_env!(:nosilence, __MODULE__) |> Keyword.fetch!(:max_sessions)

    old =
      from t in UserToken.by_user_query(user, "session"),
        where: t.id != ^new_id,
        order_by: [desc: coalesce(t.last_seen_at, t.inserted_at), desc: t.inserted_at],
        offset: ^(most - 1),
        select: t.id

    {_, ended} =
      Repo.delete_all(from t in UserToken, where: t.id in subquery(old), select: t.id)

    Enum.each(ended, &NosilenceWeb.Gateway.Socket.disconnect_session/1)
  end

  @doc "Signs one of the user's sessions out: `:ok` or `{:error, :not_found}`."
  def revoke_session(%User{} = user, session_id) do
    query = from t in UserToken.by_user_query(user, "session"), where: t.id == ^session_id

    case Ecto.UUID.cast(session_id) do
      {:ok, _} ->
        case Repo.delete_all(query) do
          {1, _} -> :ok
          _ -> {:error, :not_found}
        end

      :error ->
        {:error, :not_found}
    end
  end

  @doc """
  A new password from Settings (ADR 0107): the current one must match, then
  the new login key and salt are saved and every other session is signed out.
  Returns `{:ok, user, signed_out_ids}`, `{:error, :current_password}`,
  `{:error, :no_password}` (a Google-only account) or `{:error, changeset}`.
  """
  def change_password(%User{hashed_password: nil}, _current, _attrs, _keep_id),
    do: {:error, :no_password}

  def change_password(%User{} = user, current, attrs, keep_id) do
    if User.valid_password?(user, current) do
      Repo.in_turn(User, user.id, fn -> save_password(user, attrs, keep_id) end)
    else
      {:error, :current_password}
    end
  end

  # Only from the password that was checked: changed meanwhile (by the owner,
  # from another device), the old one is worth nothing any more (ADR 0189).
  defp save_password(user, attrs, keep_id) do
    now = Repo.one(from u in User, where: u.id == ^user.id, select: u.hashed_password)

    with true <- now == user.hashed_password || {:error, :current_password},
         {:ok, user} <- Repo.update(User.password_changeset(user, attrs)) do
      Repo.delete_all(UserToken.by_user_query(user, Nosilence.Accounts.sign_in_contexts()))
      {:ok, user, revoke_other_sessions(user, keep_id)}
    end
  end

  @doc "Signs out every session but `keep_id`. Returns the ids signed out."
  def revoke_other_sessions(%User{} = user, keep_id) do
    {_, ids} =
      Repo.delete_all(
        from(t in UserToken.by_user_query(user, "session"),
          where: t.id != ^keep_id,
          select: t.id
        )
      )

    ids
  end

  ## The secret at rest

  defp seal(secret) do
    {key, sign} = keys()
    Plug.Crypto.MessageEncryptor.encrypt(secret, key, sign)
  end

  defp unseal(sealed) do
    {key, sign} = keys()
    Plug.Crypto.MessageEncryptor.decrypt(sealed, key, sign)
  end

  defp keys do
    base = NosilenceWeb.Endpoint.config(:secret_key_base)

    {Plug.Crypto.KeyGenerator.generate(base, @secret_salt, length: 32),
     Plug.Crypto.KeyGenerator.generate(base, @secret_salt <> " signing", length: 32)}
  end
end
