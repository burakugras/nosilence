# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityStats.MembershipChange do
  @moduledoc """
  Someone joined (by `invite`) or left a community (ADR 0132). Who is not
  stored.
  """
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "membership_changes" do
    belongs_to :community, Nosilence.Communities.Community
    belongs_to :invite, Nosilence.Communities.Invite
    field :kind, :string
    field :inserted_at, :utc_datetime
  end
end
