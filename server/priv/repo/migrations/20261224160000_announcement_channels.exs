# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.AnnouncementChannels do
  use Ecto.Migration

  # Announcement channels (ADR 0131): everyone reads, only moderators and the
  # owner write.
  def change do
    alter table(:channels) do
      add :announcement, :boolean, null: false, default: false
    end
  end
end
