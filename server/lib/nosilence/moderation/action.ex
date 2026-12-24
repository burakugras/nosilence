# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Moderation.Action do
  @moduledoc "One line of a community's moderation log, kept for 90 days (ADR 0034)."
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  @actions ~w(remove ban unban timeout end_timeout resolve_report slow_mode word_filter webhook)

  schema "moderation_actions" do
    belongs_to :community, Nosilence.Communities.Community
    belongs_to :actor, Nosilence.Accounts.User
    belongs_to :target, Nosilence.Accounts.User
    field :action, :string
    field :reason, :string
    field :details, :map, default: %{}
    timestamps(type: :utc_datetime_usec, updated_at: false)
  end

  def actions, do: @actions
end
