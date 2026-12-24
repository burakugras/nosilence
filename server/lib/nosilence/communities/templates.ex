# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities.Templates do
  @moduledoc """
  A new community's starting layout (ADR 0124): its categories and channels,
  named in the owner's language (ADR 0084). "blank" is the layout every
  community had before (ADR 0036): one text and one voice channel.
  """
  use Gettext, backend: NosilenceWeb.Gettext

  @names ~w(blank gaming study friends)

  def names, do: @names

  @doc """
  The categories of template `name`, in order, each `{category, channels}`
  with channels as `{kind, name, capacity}` (nil: the default capacity).
  """
  def layout(name, locale) when name in @names,
    do: Gettext.with_locale(NosilenceWeb.Gettext, locale || "en", fn -> layout(name) end)

  # Text channel names are lower case, like a #tag; voice rooms are titled.
  defp layout("blank"),
    do: [
      {gettext("Text channels"), [{"text", gettext("general"), nil}]},
      {gettext("Voice channels"), [{"voice", gettext("General"), nil}]}
    ]

  defp layout("gaming"),
    do: [
      {gettext("Text channels"),
       [
         {"text", gettext("general"), nil},
         {"text", gettext("looking-for-group"), nil},
         {"text", gettext("clips-and-screenshots"), nil}
       ]},
      {gettext("Voice channels"),
       [
         {"voice", gettext("Game room"), nil},
         {"voice", gettext("Squad 1"), 5},
         {"voice", gettext("Squad 2"), 5}
       ]}
    ]

  defp layout("study"),
    do: [
      {gettext("Text channels"),
       [
         {"text", gettext("general"), nil},
         {"text", gettext("resources"), nil},
         {"text", gettext("questions"), nil}
       ]},
      {gettext("Voice channels"),
       [
         {"voice", gettext("Focus room"), nil},
         {"voice", gettext("Break room"), nil}
       ]}
    ]

  defp layout("friends"),
    do: [
      {gettext("Text channels"),
       [
         {"text", gettext("general"), nil},
         {"text", gettext("photos"), nil},
         {"text", gettext("plans"), nil}
       ]},
      {gettext("Voice channels"),
       [
         {"voice", gettext("Hangout"), nil},
         {"voice", gettext("Movie night"), nil}
       ]}
    ]
end
