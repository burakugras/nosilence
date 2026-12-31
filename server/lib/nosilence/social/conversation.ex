# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Social.Conversation do
  @moduledoc "A direct (two people) or group (up to ten) conversation."
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "conversations" do
    field :kind, :string
    field :name, :string
    field :client_id, :binary_id
    field :direct_key, :string
    # Someone left the group: the next message goes with a new key (ADR 0031).
    field :key_rotation_needed, :boolean, default: false
    belongs_to :owner, Nosilence.Accounts.User
    has_many :members, Nosilence.Social.ConversationMember
    timestamps(type: :utc_datetime)
  end
end
