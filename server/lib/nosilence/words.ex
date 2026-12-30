# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Words do
  @moduledoc """
  The rules for words people write that the server keeps as they are: names,
  a status, an event's title (ADR 0196).

  A length is what a reader counts: a family emoji is one, though it is seven
  characters to the database, whose columns therefore set no limit of their
  own. So that one of what a reader counts cannot be made endless, there is a
  limit on characters too, and on the marks piled on a letter: a tower of them
  is drawn over the lines above.
  """
  import Ecto.Changeset

  # Control characters, and those that turn the direction of what follows.
  @forbidden ~r/[\x{0000}-\x{0008}\x{000B}-\x{001F}\x{007F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u
  # Real words pile up to four (Hebrew with vowels and accents, Thai, Vietnamese).
  @tower ~r/\p{M}{5}/u
  # Letters that are drawn as nothing, though they are not spaces.
  @unseen ~r/\A[\p{Z}\p{C}\p{M}\s\x{115F}\x{1160}\x{2800}\x{3164}\x{FFA0}]*\z/u
  @characters_each 10

  @doc "Whether `text` may be kept: at most `max` long as a reader counts, with nothing hidden."
  def fine?(text, max) do
    String.valid?(text) and allowed?(text) and seen?(text) and
      length(String.to_charlist(text)) <= max * @characters_each and String.length(text) <= max
  end

  @doc "No control characters and no towers of marks."
  def allowed?(text),
    do: String.valid?(text) and not (text =~ @forbidden) and not (text =~ @tower)

  @doc "Whether there is anything to see in it."
  def seen?(text), do: not (text =~ @unseen)

  @doc """
  An optional text from a request, trimmed: `{:ok, text}`, `{:ok, nil}` for
  nothing, or `:error`.
  """
  def optional(nil, _max), do: {:ok, nil}

  def optional(text, max) when is_binary(text) do
    text = if String.valid?(text), do: String.trim(text), else: text

    cond do
      text == "" -> {:ok, nil}
      fine?(text, max) -> {:ok, text}
      true -> :error
    end
  end

  def optional(_text, _max), do: :error

  @doc "Checks a changed `field` of a changeset (its presence is checked elsewhere)."
  def validate(changeset, field, max: max) do
    changeset = validate_length(changeset, field, max: max)

    # Too long says so; the rest is one message.
    if changeset.errors[field],
      do: changeset,
      else:
        validate_change(changeset, field, fn ^field, value ->
          if fine?(value, max), do: [], else: [{field, "has invalid characters"}]
        end)
  end
end
