# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Moderation.KeptTimeout do
  @moduledoc "The timeout of someone who left or was removed before it ended (ADR 0205)."
  use Ecto.Schema

  @primary_key false
  @foreign_key_type :binary_id

  schema "community_kept_timeouts" do
    field :community_id, :binary_id, primary_key: true
    field :user_id, :binary_id, primary_key: true
    field :until, :utc_datetime
  end
end
