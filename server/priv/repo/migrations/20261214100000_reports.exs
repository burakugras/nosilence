# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Repo.Migrations.Reports do
  use Ecto.Migration

  # Members report a message or a member to the community's moderators (ADR
  # 0053). A message report keeps a copy of the message as stored, still
  # sealed with the community's key (`content`, `key_version`): moderators'
  # apps open it even after the message is edited or deleted; the server never
  # can. Who reported is shown to the moderators only.
  def change do
    create table(:reports, primary_key: false) do
      add :id, :binary_id, primary_key: true

      add :community_id, references(:communities, type: :binary_id, on_delete: :delete_all),
        null: false

      add :reporter_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :target_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :message_id, references(:messages, type: :binary_id, on_delete: :nilify_all)
      add :channel_id, references(:channels, type: :binary_id, on_delete: :nilify_all)
      # "message" or "member".
      add :kind, :string, null: false
      add :category, :string, null: false
      add :note, :string, size: 300
      add :content, :binary
      add :key_version, :integer
      add :message_at, :utc_datetime_usec
      # "open" or "closed"; a closed one says how (`resolution`) and who.
      add :status, :string, null: false, default: "open"
      add :resolution, :string
      add :resolved_by_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :resolved_at, :utc_datetime_usec
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end

    create index(:reports, [:community_id, :status, :inserted_at])
    create index(:reports, [:reporter_id])
    create index(:reports, [:target_id])
    create index(:reports, [:message_id])

    # One open report per person and thing.
    create unique_index(:reports, [:reporter_id, :message_id],
             where: "status = 'open' AND kind = 'message'",
             name: :reports_open_message
           )

    create unique_index(:reports, [:reporter_id, :community_id, :target_id],
             where: "status = 'open' AND kind = 'member'",
             name: :reports_open_member
           )
  end
end
