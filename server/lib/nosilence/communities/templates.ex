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

  @doc """
  A template's draft welcome text and rules (ADR 0125), in the owner's
  language; the owner changes them in Community settings. Blank has none,
  so its members see no welcome screen.
  """
  def welcome(name, locale) when name in @names,
    do: Gettext.with_locale(NosilenceWeb.Gettext, locale || "en", fn -> welcome(name) end)

  defp welcome("blank"), do: {nil, []}

  defp welcome("gaming"),
    do:
      {gettext("Welcome! Find people to play with in #looking-for-group and jump into a squad."),
       [
         gettext("Be kind, also when you lose."),
         gettext("No cheating, and no cheats shared here."),
         gettext("Keep spoilers and clips of new games in #clips-and-screenshots.")
       ]}

  defp welcome("study"),
    do:
      {gettext("Welcome! Share what helps in #resources and ask anything in #questions."),
       [
         gettext("Be patient: everyone learns at their own pace."),
         gettext("Keep the Focus room quiet; talk in the Break room."),
         gettext("Help with understanding, not with cheating on exams.")
       ]}

  defp welcome("friends"),
    do:
      {gettext("Welcome! Make yourself at home."),
       [
         gettext("Be kind to each other."),
         gettext("Ask before sharing someone else's photos.")
       ]}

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
