# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.WhatStaysAfter do
  use Ecto.Migration

  def change do
    # The timeout of someone who left before it was over (ADR 0205).
    create table(:community_kept_timeouts, primary_key: false) do
      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all),
        primary_key: true

      add :until, :utc_datetime, null: false
    end

    create index(:community_kept_timeouts, [:user_id])

    # A webhook whose link stopped with whoever held it (ADR 0205).
    alter table(:webhooks) do
      add :stopped_at, :utc_datetime_usec
    end
  end
end
