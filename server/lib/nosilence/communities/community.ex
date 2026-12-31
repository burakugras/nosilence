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
    # The number its owner's app gave it (ADR 0198); never told.
    field :client_id, :binary_id
    # Chosen by the owner (ADR 0072); nil: the colour picked by its id.
    field :color, :string
    # Its picture's version (ADR 0159); nil: none, the mark shows.
    field :picture_version, :integer
    # Someone left: the next message goes with a new key version (ADR 0030).
    field :key_rotation_needed, :boolean, default: false
    # Sound effects in its calls (ADR 0052); the owner can turn them off.
    field :sound_effects, :boolean, default: true
    # The word filter (ADR 0053): sealed with the community's key, applied by
    # the members' apps; nil when there is none.
    field :word_filter, :string
    field :word_filter_version, :integer
    # The welcome screen (ADR 0125): plain, as the name is, since a new
    # member reads it before their app holds the community's key.
    field :welcome, :string
    field :rules, {:array, :string}, default: []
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

  @max_welcome 1000
  @max_rules 15
  @max_rule 300

  def welcome_limits, do: %{welcome: @max_welcome, rules: @max_rules, rule: @max_rule}

  @doc "The welcome text and the rules; blank rules are left out."
  def welcome_changeset(community, attrs) do
    community
    |> cast(attrs, [:welcome, :rules])
    |> update_change(:welcome, &(&1 && &1 |> String.replace("\r\n", "\n") |> String.trim()))
    |> update_change(:rules, fn rules ->
      for r <- rules || [], is_binary(r), r = String.trim(r), r != "", do: r
    end)
    |> validate_length(:welcome, max: @max_welcome)
    |> validate_length(:rules, max: @max_rules)
    |> validate_change(:rules, fn :rules, rules ->
      if Enum.all?(rules, &(String.length(&1) <= @max_rule)),
        do: [],
        else: [rules: "each rule can be at most #{@max_rule} characters"]
    end)
    # No control characters but the welcome's own line breaks.
    |> validate_format(:welcome, ~r/\A(?:[^\p{Cc}\p{Cf}]|\n)*\z/u,
      message: "has invalid characters"
    )
  end
end
