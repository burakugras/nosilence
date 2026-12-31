# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Once do
  @moduledoc """
  Something is made once, however often it is asked for (ADR 0196, 0198). The
  user's app gives what it makes a number (`"client_id"`, a UUID). When the
  answer was lost on the way it asks again with the same one, and gets what
  was made. The number is kept with the row, under a unique index, so this
  also holds across a restart of the server and for two asked at one moment.

  Only what is the user's own is found by a number: `find` looks among that.
  """

  @doc """
  `find.(id)` answers what was made with the number, or nil; `make.(id)` makes
  it, and keeps the number (nil when the app gave none).
  """
  def run(params, find, make) do
    case params["client_id"] do
      nil -> make.(nil)
      given -> with {:ok, id} <- number(given), do: find.(id) || try_to_make(id, find, make)
    end
  end

  defp number(given) do
    with :error <- Ecto.UUID.cast(given), do: {:error, {:invalid, "client_id"}}
  end

  defp try_to_make(id, find, make) do
    make.(id)
  rescue
    # Both arrived at the same moment, or the number is someone else's.
    e in Ecto.ConstraintError ->
      if e.constraint =~ "client_id",
        do: find.(id) || {:error, {:invalid, "client_id"}},
        else: reraise(e, __STACKTRACE__)
  end
end
