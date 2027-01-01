# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.AccountsFixtures do
  @moduledoc "Test helpers for accounts."

  alias Nosilence.Accounts

  def unique_email, do: "user#{System.unique_integer([:positive])}@example.com"

  @doc """
  Gives `user` a username starting with `base` and returns it. Usernames are
  unique: two tests running side by side that both take "owner" would wait on
  each other's transaction (ADR 0147).
  """
  def username_fixture(user, base) do
    name = "#{base}#{System.unique_integer([:positive])}"
    {:ok, _} = Nosilence.Social.set_username(user, name)
    name
  end

  # What the apps send as the password is a login key derived from it (ADR 0029);
  # for the server it is just a secret string, with the salt it came from.
  def valid_password, do: "correct horse battery"
  def key_salt, do: Base.encode64(:binary.copy(<<7>>, 16))

  def valid_attrs(attrs \\ %{}) do
    Enum.into(attrs, %{
      "email" => unique_email(),
      "display_name" => "Burak",
      "password" => valid_password(),
      "key_salt" => key_salt(),
      "age_confirmed" => true
    })
  end

  @doc "A registered but unconfirmed user."
  def user_fixture(attrs \\ %{}) do
    {:ok, user} = attrs |> valid_attrs() |> Accounts.register_user()
    user
  end

  @doc "A registered user who has confirmed their email."
  # Confirms through the emailed link, like a real user, which also consumes that email.
  def confirmed_user_fixture(attrs \\ %{}) do
    user = user_fixture(attrs)
    password = attrs["password"] || valid_password()
    {:ok, user} = user.email |> token_from_email() |> Accounts.confirm_user(password)
    user
  end

  @doc """
  Takes the next email sent to `email` (the Swoosh test adapter delivers it as a
  message to the test process) and returns the token in its link.
  """
  def token_from_email(email) do
    receive do
      {:email, %Swoosh.Email{to: [{_, ^email}], text_body: body}} ->
        [_, token] = Regex.run(~r/token=([A-Za-z0-9_-]+)/, body)
        token
    after
      1_000 -> raise "no email for #{email}"
    end
  end
end
