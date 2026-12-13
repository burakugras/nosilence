# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ChangesetJSON do
  @moduledoc "Turns changeset errors into `%{errors: %{field => [message]}}`."

  def errors(%Ecto.Changeset{} = changeset) do
    %{
      errors: Ecto.Changeset.traverse_errors(changeset, &translate/1)
    }
  end

  @doc "One changeset message in the request's language (ADR 0084), its `%{…}` filled in."
  def translate({message, opts}) do
    # Values that are not text (a type, a list) stay out of the bindings.
    bindings = for {k, v} <- opts, is_binary(v) or is_number(v) or is_atom(v), do: {k, v}

    translated =
      case opts[:count] do
        nil ->
          Gettext.dgettext(NosilenceWeb.Gettext, "errors", message, bindings)

        count ->
          Gettext.dngettext(NosilenceWeb.Gettext, "errors", message, message, count, bindings)
      end

    Regex.replace(~r"%{(\w+)}", translated, fn _, key ->
      opts |> Keyword.get(String.to_existing_atom(key), key) |> to_string()
    end)
  end
end
