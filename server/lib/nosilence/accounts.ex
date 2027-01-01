# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Accounts do
  @moduledoc """
  Accounts context: sign-up, email confirmation, sessions and password reset.

  Other parts of the app use only the functions in this module.
  """

  import Ecto.Query, only: [from: 2]

  alias Ecto.Multi
  alias Nosilence.Accounts.{User, UserNotifier, UserToken}
  alias Nosilence.Repo

  ## Sign-up and confirmation

  @doc """
  Creates an unconfirmed account and emails a confirmation link.
  The user cannot sign in until the email is confirmed.
  """
  # Whether an address is registered is told to its owner only, by email
  # (ADR 0196): `{:error, :registered}`, for which the caller answers as usual.
  def register_user(attrs) do
    # Unique is asked of the insert alone: asked before, the password would not
    # be hashed for a known address, and the answer come sooner.
    changeset =
      %User{}
      |> User.registration_changeset(attrs, validate_unique: false)
      |> Ecto.Changeset.unique_constraint(:email)

    case Repo.insert(changeset) do
      {:ok, user} ->
        later(fn -> deliver_confirmation(user) end)
        {:ok, user}

      {:error, %{valid?: false, errors: [email: {_, [constraint: :unique, constraint_name: _]}]}} ->
        email = Ecto.Changeset.get_field(changeset, :email)
        later(fn -> tell_registered(email) end)
        {:error, :registered}

      {:error, changeset} ->
        {:error, changeset}
    end
  end

  # Emails go out after the answer: it would take longer for an address there is.
  defp later(fun) do
    if Application.get_env(:nosilence, :emails_after_answer, true),
      do:
        Task.Supervisor.start_child(Nosilence.TaskSupervisor, fn ->
          Nosilence.Steady.run("An email", fun)
        end),
      else: fun.()

    :ok
  end

  # The link sets a new password, which also confirms the address: an account
  # someone else made with it is theirs then.
  defp tell_registered(email) do
    with %User{} = user <- get_user_by_email(email),
         :ok <- email_allowed(user.email) do
      {token, row} = UserToken.build(user, "reset_password", user.email)
      Repo.insert!(row)
      UserNotifier.deliver_already_registered(user, link("/reset-password", token))
    end
  end

  def change_registration(attrs \\ %{}),
    do: User.registration_changeset(%User{}, attrs, hash_password: false, validate_unique: false)

  @doc """
  Sends a new confirmation link if the account exists and is unconfirmed.
  Always returns `:ok`, so the answer does not reveal which emails are registered.
  """
  def resend_confirmation(email) when is_binary(email) do
    later(fn ->
      with %User{confirmed_at: nil} = user <- get_user_by_email(email),
           do: deliver_confirmation(user)
    end)
  end

  @doc """
  The unconfirmed account behind a confirmation link, for the page that asks
  for its password: `{:ok, user}` or `{:error, :invalid_token}`.
  """
  def confirmation(token) when is_binary(token) do
    with {:ok, query} <- UserToken.verify_query(token, "confirm"),
         # Confirmed meanwhile, by a new password or Google: nothing to ask.
         %User{confirmed_at: nil} = user <- Repo.one(query) do
      {:ok, user}
    else
      _ -> {:error, :invalid_token}
    end
  end

  def confirmation(_), do: {:error, :invalid_token}

  @doc """
  Confirms the email behind a confirmation token, which works once, with the
  password chosen at sign-up (ADR 0212): the link shows that the address is
  theirs, the password that the account is. Without it, whoever signed up with
  someone else's address would be let in by that person's click.
  `{:error, :wrong_password}` leaves the link as it is.
  """
  def confirm_user(token, password) do
    with {:ok, user} <- confirmation(token),
         true <- User.valid_password?(user, password) || {:error, :wrong_password},
         {:ok, %{user: user}} <-
           Multi.new()
           |> Multi.update(:user, User.confirm_changeset(user))
           |> Multi.delete_all(:tokens, UserToken.by_user_query(user, "confirm"))
           |> Repo.transaction() do
      {:ok, user}
    else
      {:error, :wrong_password} -> {:error, :wrong_password}
      _ -> {:error, :invalid_token}
    end
  end

  defp deliver_confirmation(user) do
    with :ok <- email_allowed(user.email) do
      {token, row} = UserToken.build(user, "confirm", user.email)
      Repo.insert!(row)
      UserNotifier.deliver_confirmation(user, link("/confirm", token))
    end
  end

  # At most a few emails per address and hour (ADR 0009). Over the limit nothing
  # is sent, but the caller answers as usual: the response must not reveal
  # whether an account exists.
  defp email_allowed(email) do
    case Nosilence.RateLimit.hit(:email_address, String.downcase(email)) do
      :ok -> :ok
      {:error, :rate_limited, _} -> :skipped
    end
  end

  ## Sessions

  @doc """
  Checks email and password. Unconfirmed accounts cannot sign in.
  Takes the same time whether or not the email exists.
  """
  def authenticate(email, password) when is_binary(email) and is_binary(password) do
    user = get_user_by_email(email)

    cond do
      not User.valid_password?(user, password) -> {:error, :invalid_credentials}
      is_nil(user.confirmed_at) -> {:error, :unconfirmed}
      true -> {:ok, user}
    end
  end

  def authenticate(_, _), do: {:error, :invalid_credentials}

  @doc """
  Creates a session and returns the raw token for the client. `device` is the
  label the sessions list shows (ADR 0058), such as "Firefox on Windows".
  Raises `PasswordChanged` if the password was changed since `user` was read.
  """
  def create_session(%User{} = user, device \\ nil) do
    {token, row} = UserToken.build(user, "session")
    now = DateTime.utc_now(:second)
    %{id: id} = insert_sign_in(user, %{row | device: device, last_seen_at: now})
    Nosilence.AccountSecurity.end_old_sessions(user, id)
    token
  end

  defmodule PasswordChanged do
    @moduledoc """
    The password changed while someone was signing in with the old one: the
    change signed everyone out, so this sign-in does not go on (ADR 0189).
    """
    defexception message: "the password changed during the sign-in", plug_status: 401
  end

  @doc """
  Saves a token that signs `user` in (a session, a ticket, a code), if the
  password is still the one they signed in with. The row is held until then, so
  a change of password either comes first, or finds the token and deletes it.
  """
  def insert_sign_in(%User{id: id, hashed_password: password}, %UserToken{} = row) do
    {:ok, saved} =
      Repo.transaction(fn ->
        now = from u in User, where: u.id == ^id, select: {u.hashed_password}, lock: "FOR SHARE"
        if Repo.one(now) == {password}, do: Repo.insert!(row)
      end)

    saved || raise PasswordChanged
  end

  @doc "What a new password ends, besides sessions: sign-ins half done and reset links."
  def sign_in_contexts, do: ["two_factor", "desktop_handoff", "reset_password"]

  def get_user_by_session(token) do
    case get_session(token) do
      {_session, user} -> user
      nil -> nil
    end
  end

  @doc "Whether a session, by its id, is still signed in (nil: a connection of no session)."
  def session_open?(nil), do: true

  def session_open?(id),
    do: Repo.exists?(from t in UserToken, where: t.id == ^id and t.context == "session")

  # How often a session's "last used" time is written: not on every request.
  @seen_every_seconds 5 * 60

  @doc """
  The session row and its user for a valid token, or nil. Notes when the
  session was used, at most every few minutes.
  """
  def get_session(token) when is_binary(token) do
    with {:ok, query} <- UserToken.verify_query(token, "session"),
         {session, user} <- Repo.one(query) do
      {touch(session), user}
    else
      _ -> nil
    end
  end

  def get_session(_), do: nil

  defp touch(%UserToken{last_seen_at: seen} = session) do
    now = DateTime.utc_now(:second)

    if is_nil(seen) or DateTime.diff(now, seen) >= @seen_every_seconds do
      Repo.update_all(from(t in UserToken, where: t.id == ^session.id),
        set: [last_seen_at: now]
      )

      %{session | last_seen_at: now}
    else
      session
    end
  end

  ## Desktop app

  @doc """
  After Google sign-in in the system browser, a one-time code for the desktop
  app. It is bound to the app's PKCE `code_challenge`, so only the app that
  started the sign-in (and holds the verifier) can redeem it.
  """
  def create_desktop_handoff(%User{} = user, code_challenge) when is_binary(code_challenge) do
    {code, row} = UserToken.build(user, "desktop_handoff", code_challenge)
    insert_sign_in(user, row)
    code
  end

  @doc """
  Redeems a handoff code once: `{:ok, user}` or `:error`. The caller signs the
  user in (or asks for the authenticator code first, ADR 0058).
  """
  def redeem_desktop_handoff(code, verifier) when is_binary(code) and is_binary(verifier) do
    with {:ok, query} <- UserToken.verify_query(code, "desktop_handoff"),
         {row, user} <- Repo.one(query),
         # Single use, whatever happens next.
         {1, _} <- Repo.delete_all(from t in UserToken, where: t.id == ^row.id),
         true <- Plug.Crypto.secure_compare(row.sent_to, pkce_challenge(verifier)) do
      {:ok, user}
    else
      _ -> :error
    end
  end

  def redeem_desktop_handoff(_, _), do: :error

  @doc "Whether `verifier` is the PKCE verifier of `challenge` (S256, RFC 7636)."
  def pkce_matches?(challenge, verifier) when is_binary(challenge) and is_binary(verifier),
    do: Plug.Crypto.secure_compare(challenge, pkce_challenge(verifier))

  def pkce_matches?(_, _), do: false

  defp pkce_challenge(verifier),
    do: :crypto.hash(:sha256, verifier) |> Base.url_encode64(padding: false)

  ## Account deletion

  @doc """
  Checks that the person deleting the account means it: they type the account's
  email, and accounts with a password must give it. `:ok` or `{:error, field}`.
  """
  def verify_deletion(%User{} = user, attrs) do
    confirm = attrs["confirm_email"]

    cond do
      not is_binary(confirm) or
          String.downcase(String.trim(confirm)) != String.downcase(user.email) ->
        {:error, :confirm_email}

      user.hashed_password && not User.valid_password?(user, attrs["password"]) ->
        {:error, :password}

      true ->
        :ok
    end
  end

  @doc "Deletes the user row; sessions, codes and memberships go with it."
  def delete_user(%User{} = user) do
    Repo.delete!(user)
    :ok
  end

  @doc """
  After a change of the account's own settings: the user's other apps load the
  account again (ADR 0195). Says nothing of what changed. Passes the result on.
  """
  def tell_apps(result) do
    with {:ok, %User{id: id}} <- result,
         do: Nosilence.Events.to_user(id, "account_changed", %{})

    result
  end

  @doc "Facts about the account itself, for the data export."
  def export_account(%User{} = user) do
    sessions =
      Repo.all(
        from t in UserToken,
          where: t.user_id == ^user.id and t.context == "session",
          order_by: t.inserted_at,
          select: t.inserted_at
      )

    %{
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      username: user.username,
      friend_requests_from: user.friend_requests_from,
      community_members_can_message: user.community_members_can_message,
      created_at: user.inserted_at,
      email_confirmed_at: user.confirmed_at,
      over_18_confirmed_at: user.age_confirmed_at,
      signs_in_with_password: not is_nil(user.hashed_password),
      signs_in_with_google: not is_nil(user.google_sub),
      sessions_started_at: sessions
    }
  end

  @doc "The user with this id, or nil."
  def get_user(id) do
    case Ecto.UUID.cast(id) do
      {:ok, id} -> Repo.get(User, id)
      :error -> nil
    end
  end

  def delete_session(token) when is_binary(token) do
    Repo.delete_all(UserToken.by_token_query(token, "session"))
    :ok
  end

  ## Google

  @doc """
  Signs in a verified Google identity:

    * `{:ok, user}` when an account has this Google id, or has the same email
      (the Google id is then linked to it);
    * `{:new, identity}` when there is no account yet; the user must still
      choose a display name and confirm being 18+ (`register_google_user/2`).
  """
  def sign_in_with_google(%{sub: sub, email: email} = identity) do
    cond do
      user = Repo.get_by(User, google_sub: sub) ->
        {:ok, user}

      user = get_user_by_email(email) ->
        user |> User.link_google_changeset(sub) |> Repo.update()

      true ->
        {:new, identity}
    end
  end

  def register_google_user(identity, attrs) do
    %User{}
    |> User.google_registration_changeset(
      identity,
      Map.take(attrs, ["display_name", "age_confirmed"])
    )
    |> Repo.insert()
  end

  ## Password reset

  @doc "Emails a reset link if the account exists. Always returns `:ok`."
  def request_password_reset(email) when is_binary(email) do
    later(fn ->
      with %User{} = user <- get_user_by_email(email),
           :ok <- email_allowed(user.email) do
        {token, row} = UserToken.build(user, "reset_password", user.email)
        Repo.insert!(row)
        UserNotifier.deliver_password_reset(user, link("/reset-password", token))
      end
    end)
  end

  @doc "Whether a reset link still works, without using it (ADR 0107)."
  def reset_token_valid?(token) when is_binary(token) do
    case UserToken.verify_query(token, "reset_password") do
      {:ok, query} -> Repo.exists?(query)
      _ -> false
    end
  end

  def reset_token_valid?(_), do: false

  @doc """
  Sets a new password from a reset token and signs the user out everywhere:
  all sessions and reset links are deleted. Resetting also proves the user
  controls the email, so an unconfirmed account becomes confirmed.
  """
  def reset_password(token, attrs) when is_binary(token) do
    with {:ok, query} <- UserToken.verify_query(token, "reset_password"),
         %User{} = user <- Repo.one(query) do
      changeset = user |> User.password_changeset(attrs) |> confirm_if_needed(user)
      ended = UserToken.by_user_query(user, ["session" | sign_in_contexts()])

      # The link first, and once: of two requests with it, one finds it gone.
      Multi.new()
      |> Multi.delete_all(:link, UserToken.by_token_query(token, "reset_password"))
      |> Multi.run(:once, fn _repo, %{link: {count, _}} ->
        if count == 1, do: {:ok, :spent}, else: {:error, :invalid_token}
      end)
      |> Multi.update(:user, changeset)
      |> Multi.delete_all(:tokens, ended)
      |> Repo.transaction()
      |> case do
        {:ok, %{user: user}} -> {:ok, user}
        {:error, _step, reason, _} -> {:error, reason}
      end
    else
      _ -> {:error, :invalid_token}
    end
  end

  defp confirm_if_needed(changeset, %User{confirmed_at: nil}),
    do: Ecto.Changeset.put_change(changeset, :confirmed_at, DateTime.utc_now(:second))

  defp confirm_if_needed(changeset, _user), do: changeset

  ## Helpers

  def get_user_by_email(email) when is_binary(email) do
    Repo.get_by(User, email: String.trim(email))
  end

  def get_user_by_email(_), do: nil

  @doc "Deletes sessions and email/sign-in codes past their validity. Returns how many."
  def delete_expired_tokens do
    {count, _} = Repo.delete_all(UserToken.expired_query())
    count
  end

  defp link(path, token) do
    base = Application.fetch_env!(:nosilence, :app_url)
    "#{base}#{path}?token=#{token}"
  end
end
