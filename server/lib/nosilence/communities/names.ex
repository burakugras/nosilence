# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities.Names do
  @moduledoc false
  import Ecto.Changeset

  # Trimmed, non-empty, bounded, no control or invisible formatting characters.
  def validate(changeset, field, max: max) do
    changeset
    # A blank name arrives as nil (Ecto empties whitespace): required catches it.
    |> update_change(field, &(&1 && String.trim(&1)))
    |> validate_required([field])
    |> validate_format(field, ~r/\A[^\p{Cc}\p{Cf}]*\z/u, message: "has invalid characters")
    |> Nosilence.Words.validate(field, max: max)
  end
end
