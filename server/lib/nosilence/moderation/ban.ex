# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Moderation.Ban do
  @moduledoc "Someone who may not join a community again until unbanned (ADR 0034)."
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "community_bans" do
    belongs_to :community, Nosilence.Communities.Community
    belongs_to :user, Nosilence.Accounts.User
    belongs_to :banned_by, Nosilence.Accounts.User
    field :reason, :string
    timestamps(type: :utc_datetime, updated_at: false)
  end
end
