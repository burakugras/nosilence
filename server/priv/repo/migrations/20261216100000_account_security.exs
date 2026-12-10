# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AccountSecurity do
  use Ecto.Migration

  # Two-step verification and the list of signed-in devices (ADR 0058).
  # The authenticator secret is stored encrypted with a key derived from the
  # server's secret key base. `totp_last_step` is the last time step a code was
  # accepted for, so one code works only once. Recovery codes are kept as
  # SHA-256 hashes; a used one is removed from the list.
  def change do
    alter table(:users) do
      add :totp_secret, :binary
      add :totp_enabled_at, :utc_datetime
      add :totp_last_step, :bigint
      add :recovery_codes, {:array, :binary}, null: false, default: []
    end

    # What the sessions list shows: a device label made from the browser's
    # user agent (the agent itself is not kept) and when it was last used.
    alter table(:users_tokens) do
      add :device, :string
      add :last_seen_at, :utc_datetime
    end
  end
end
