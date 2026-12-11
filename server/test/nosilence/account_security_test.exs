# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.AccountSecurityTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures

  alias Nosilence.{Accounts, AccountSecurity, Repo}
  alias Nosilence.Accounts.{TOTP, User}

  describe "TOTP" do
    # RFC 6238, appendix B (SHA-1): the 8-digit codes' last six digits.
    test "matches the RFC test vectors" do
      secret = "12345678901234567890"
      assert TOTP.code(secret, TOTP.step(59)) == "287082"
      assert TOTP.code(secret, TOTP.step(1_111_111_109)) == "081804"
      assert TOTP.code(secret, TOTP.step(2_000_000_000)) == "279037"
    end

    test "accepts one step of drift, never an old or reused step" do
      secret = TOTP.new_secret()
      now = 1_800_000_000
      step = TOTP.step(now)

      assert {:ok, ^step} = TOTP.verify(secret, TOTP.code(secret, step), nil, now)
      assert {:ok, _} = TOTP.verify(secret, TOTP.code(secret, step - 1), nil, now)
      assert {:ok, _} = TOTP.verify(secret, TOTP.code(secret, step + 1), nil, now)
      assert :error = TOTP.verify(secret, TOTP.code(secret, step - 2), nil, now)
      assert :error = TOTP.verify(secret, TOTP.code(secret, step), step, now)
      assert :error = TOTP.verify(secret, "12345", nil, now)
      assert :error = TOTP.verify(secret, "abcdef", nil, now)
    end

    test "the otpauth link names the app and the account" do
      uri = TOTP.uri(TOTP.new_secret(), "a@example.com")
      assert uri =~ "otpauth://totp/Nosilence%3Aa%40example.com?"
      assert uri =~ "issuer=Nosilence"
    end
  end

  defp enabled_user do
    user = confirmed_user_fixture()
    %{secret: text, setup: setup} = AccountSecurity.begin_setup(user)
    secret = Base.decode32!(text, padding: false)
    {:ok, user, codes} = AccountSecurity.enable(user, setup, TOTP.code(secret, TOTP.step()))
    %{user: user, secret: secret, codes: codes}
  end

  describe "turning it on" do
    test "needs a right code; stores the secret encrypted and hashed recovery codes" do
      user = confirmed_user_fixture()
      %{secret: text, setup: setup, uri: uri} = AccountSecurity.begin_setup(user)
      assert uri =~ text
      secret = Base.decode32!(text, padding: false)

      assert {:error, :invalid_code} = AccountSecurity.enable(user, setup, "000000")
      refute AccountSecurity.enabled?(Repo.get!(User, user.id))

      assert {:ok, user, codes} =
               AccountSecurity.enable(user, setup, TOTP.code(secret, TOTP.step()))

      assert AccountSecurity.enabled?(user)
      assert length(codes) == 10
      assert Enum.all?(codes, &(&1 =~ ~r/\A[a-z2-7]{4}-[a-z2-7]{4}\z/))

      stored = Repo.get!(User, user.id)
      refute stored.totp_secret =~ secret
      refute Enum.any?(stored.recovery_codes, &(&1 in codes))

      assert AccountSecurity.status(stored) == %{
               enabled: true,
               recovery_codes_left: 10,
               recovery_at: nil
             }
    end

    test "a setup only works for the account that started it" do
      user = confirmed_user_fixture()
      %{secret: text, setup: setup} = AccountSecurity.begin_setup(user)
      code = TOTP.code(Base.decode32!(text, padding: false), TOTP.step())

      assert {:error, :setup_expired} =
               AccountSecurity.enable(confirmed_user_fixture(), setup, code)

      assert {:error, :setup_expired} = AccountSecurity.enable(user, "forged", code)
    end
  end

  describe "codes" do
    test "an authenticator code works once" do
      %{user: user, secret: secret} = enabled_user()
      code = TOTP.code(secret, TOTP.step() + 1)

      assert {:ok, user} = AccountSecurity.check_code(user, code)
      assert {:error, :invalid_code} = AccountSecurity.check_code(user, code)
      # Not even with the stale struct from before (the database decides).
      assert {:error, :invalid_code} =
               AccountSecurity.check_code(%{user | totp_last_step: nil}, code)
    end

    test "a recovery code works once, typed in any case" do
      %{user: user, codes: [code | _]} = enabled_user()

      assert {:ok, user} = AccountSecurity.check_code(user, String.upcase(code))
      assert {:error, :invalid_code} = AccountSecurity.check_code(user, code)
      assert AccountSecurity.status(Repo.get!(User, user.id)).recovery_codes_left == 9
    end

    test "new recovery codes replace the old ones; turning off clears everything" do
      %{user: user, codes: [old | _], secret: secret} = enabled_user()

      assert {:ok, user, [new | _]} =
               AccountSecurity.regenerate_recovery_codes(user, TOTP.code(secret, TOTP.step() + 1))

      assert {:error, :invalid_code} = AccountSecurity.check_code(user, old)
      assert {:ok, user} = AccountSecurity.disable(user, new)

      stored = Repo.get!(User, user.id)
      refute AccountSecurity.enabled?(stored)
      assert stored.totp_secret == nil and stored.recovery_codes == []
    end

    test "turning off needs a right code" do
      %{user: user} = enabled_user()
      assert {:error, :invalid_code} = AccountSecurity.disable(user, "000000")
      assert AccountSecurity.enabled?(Repo.get!(User, user.id))
    end
  end

  describe "sessions" do
    test "lists the user's sessions with their device; revokes one or all others" do
      user = confirmed_user_fixture()
      here = Accounts.create_session(user, "Firefox on Windows")
      there = Accounts.create_session(user, "Nosilence app on Windows")
      _other_user = Accounts.create_session(confirmed_user_fixture())

      {here_row, _} = Accounts.get_session(here)
      {there_row, _} = Accounts.get_session(there)

      devices = user |> AccountSecurity.list_sessions() |> Enum.map(& &1.device) |> Enum.sort()
      assert devices == ["Firefox on Windows", "Nosilence app on Windows"]

      assert {:error, :not_found} = AccountSecurity.revoke_session(user, "not-a-uuid")

      assert {:error, :not_found} =
               AccountSecurity.revoke_session(confirmed_user_fixture(), there_row.id)

      assert :ok = AccountSecurity.revoke_session(user, there_row.id)
      refute Accounts.get_user_by_session(there)

      third = Accounts.create_session(user)
      assert [_] = AccountSecurity.revoke_other_sessions(user, here_row.id)
      refute Accounts.get_user_by_session(third)
      assert Accounts.get_user_by_session(here)
    end
  end
end
