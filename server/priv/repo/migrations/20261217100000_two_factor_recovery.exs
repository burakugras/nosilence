# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.TwoFactorRecovery do
  use Ecto.Migration

  # Getting back into an account whose owner lost the authenticator and every
  # recovery code (ADR 0062): when a confirmed request may turn two-step
  # verification off. Nil when there is no request.
  def change do
    alter table(:users) do
      add :two_factor_recovery_at, :utc_datetime
    end
  end
end
