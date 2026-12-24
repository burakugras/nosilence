# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityStats.VoiceSession do
  @moduledoc "Someone's time in a voice channel (ADR 0132); `ended_at` nil while there."
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "voice_sessions" do
    belongs_to :community, Nosilence.Communities.Community
    belongs_to :channel, Nosilence.Communities.Channel
    belongs_to :user, Nosilence.Accounts.User
    field :started_at, :utc_datetime
    field :ended_at, :utc_datetime
  end
end
