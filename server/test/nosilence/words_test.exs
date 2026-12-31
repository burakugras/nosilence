# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.WordsTest do
  use ExUnit.Case, async: true

  alias Nosilence.Words

  @family "👨‍👩‍👧‍👦"

  test "a length is what a reader counts" do
    assert Words.fine?(String.duplicate(@family, 50), 50)
    assert Words.fine?(String.duplicate("❤️", 50), 50)
    refute Words.fine?(String.duplicate("a", 51), 50)
  end

  test "words of many languages are fine" do
    for text <- ["Şükrü İpek", "Tiếng Việt", "שָׁלוֹם", "ที่นี่", "नमस्ते", "Ёлка й", "한국어", "محمّد"],
        do: assert(Words.fine?(text, 50), text)
  end

  test "towers of marks, hidden and blank ones are not" do
    for text <- [
          "a" <> String.duplicate("\u0301", 300),
          String.duplicate("a" <> String.duplicate("\u0301", 8), 32),
          "\u3164",
          "\u2800 \u115F",
          "\u200B",
          "a\0b",
          "a\u202Eb",
          <<255>>
        ],
        do: refute(Words.fine?(text, 50), inspect(text))
  end

  test "an optional text" do
    assert Words.optional(nil, 5) == {:ok, nil}
    assert Words.optional("  ", 5) == {:ok, nil}
    assert Words.optional(" hi ", 5) == {:ok, "hi"}
    assert Words.optional("longer", 5) == :error
    assert Words.optional(<<255>>, 5) == :error
    assert Words.optional(3, 5) == :error
  end
end
