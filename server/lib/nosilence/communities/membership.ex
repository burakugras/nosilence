# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities.Membership do
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  @type t :: %__MODULE__{}

  @roles ~w(owner moderator member)

  schema "memberships" do
    field :role, :string
    # A timeout (ADR 0034): until then, reading only.
    field :timed_out_until, :utc_datetime
    # Through the welcome screen (ADR 0125); nil: not yet. While its
    # community has rules, a member who has not cannot write or react.
    field :onboarded_at, :utc_datetime
    belongs_to :community, Nosilence.Communities.Community
    belongs_to :user, Nosilence.Accounts.User
    timestamps(type: :utc_datetime)
  end

  def roles, do: @roles
end
