# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Reports.Report do
  @moduledoc "A member's report of a message or a member, for the moderators (ADR 0053)."
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "reports" do
    belongs_to :community, Nosilence.Communities.Community
    belongs_to :reporter, Nosilence.Accounts.User
    belongs_to :target, Nosilence.Accounts.User
    belongs_to :message, Nosilence.Messaging.Message
    belongs_to :channel, Nosilence.Communities.Channel
    field :kind, :string
    field :category, :string
    field :note, :string
    # The message as it was stored when reported, sealed (ADR 0030).
    field :content, :binary
    field :key_version, :integer
    field :message_at, :utc_datetime_usec
    field :status, :string, default: "open"
    field :resolution, :string
    belongs_to :resolved_by, Nosilence.Accounts.User
    field :resolved_at, :utc_datetime_usec
    timestamps(type: :utc_datetime_usec, updated_at: false)
  end
end
