# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.NothingInTheWay do
  use Ecto.Migration

  # ADR 0208.
  def change do
    # When one that had to wait (slow mode) is tried again.
    alter table(:scheduled_messages) do
      add :try_at, :utc_datetime_usec
    end

    # A deleted file counts for the day it was uploaded, and then goes.
    alter table(:attachments) do
      add :deleted_at, :utc_datetime_usec
    end
  end
end
