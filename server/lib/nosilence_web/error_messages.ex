# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ErrorMessages do
  @moduledoc """
  The changeset messages our own contexts write, listed so that
  `mix gettext.extract` puts them in the errors domain (ADR 0084).
  `NosilenceWeb.ChangesetJSON` translates them when it answers.
  """
  use Gettext, backend: NosilenceWeb.Gettext

  @doc false
  def all do
    [
      dgettext_noop("errors", "can only contain letters, digits, _ and ."),
      dgettext_noop("errors", "cannot start or end with a dot or have two dots in a row"),
      dgettext_noop("errors", "choose a voice channel or a place, not both"),
      dgettext_noop("errors", "choose a voice channel or write a place"),
      dgettext_noop("errors", "contains characters that are not allowed"),
      dgettext_noop("errors", "has invalid characters"),
      dgettext_noop("errors", "has the wrong size"),
      dgettext_noop("errors", "is not a known time zone"),
      dgettext_noop("errors", "is not a language we speak"),
      dgettext_noop("errors", "is not a voice channel here"),
      dgettext_noop("errors", "is taken"),
      dgettext_noop("errors", "is too far away"),
      dgettext_noop("errors", "must be a valid email"),
      dgettext_noop("errors", "must be after the start, within a day"),
      dgettext_noop("errors", "must be in the future"),
      dgettext_noop("errors", "must be in the next year"),
      dgettext_noop("errors", "must be on or after the first day"),
      dgettext_noop("errors", "you must be 18 or older")
    ]
  end
end
