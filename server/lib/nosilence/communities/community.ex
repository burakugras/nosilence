# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities.Community do
  use Ecto.Schema
  import Ecto.Changeset

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  # The palette a community's colour comes from (ADR 0072); the client holds
  # the two shades of each.
  @colors ~w(blossom lilac mint sun sky rose sage peach)
  def colors, do: @colors

  schema "communities" do
    field :name, :string
    # Chosen by the owner (ADR 0072); nil: the colour picked by its id.
    field :color, :string
    # Someone left: the next message goes with a new key version (ADR 0030).
    field :key_rotation_needed, :boolean, default: false
    # Sound effects in its calls (ADR 0052); the owner can turn them off.
    field :sound_effects, :boolean, default: true
    # The word filter (ADR 0053): sealed with the community's key, applied by
    # the members' apps; nil when there is none.
    field :word_filter, :string
    field :word_filter_version, :integer
    has_many :memberships, Nosilence.Communities.Membership
    has_many :channels, Nosilence.Communities.Channel
    timestamps(type: :utc_datetime)
  end

  def changeset(community, attrs) do
    community
    |> cast(attrs, [:name, :sound_effects, :color])
    |> Nosilence.Communities.Names.validate(:name, max: 50)
    |> validate_inclusion(:color, @colors)
  end
end
