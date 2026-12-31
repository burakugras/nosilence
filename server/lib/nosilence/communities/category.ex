# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities.Category do
  @moduledoc "A named group of channels, text and voice alike (ADR 0036)."
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "channel_categories" do
    field :name, :string
    field :client_id, :binary_id
    # Order among the community's categories, chosen by the owner.
    field :position, :integer, default: 0
    belongs_to :community, Nosilence.Communities.Community
    timestamps(type: :utc_datetime)
  end

  def changeset(category, attrs) do
    category
    |> cast(attrs, [:name])
    |> Nosilence.Communities.Names.validate(:name, max: 32)
  end
end
