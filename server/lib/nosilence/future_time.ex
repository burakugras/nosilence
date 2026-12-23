# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.FutureTime do
  @moduledoc """
  A time the user picks ahead (a reminder, ADR 0120; a scheduled message,
  ADR 0121): ISO 8601, in the future and at most a year ahead.
  """

  # A year, and a day for a leap year.
  @ahead 366 * 86_400

  @doc "`{:ok, at}` to the microsecond, or `{:error, {:invalid, field}}`."
  def parse(at, field) when is_binary(at) do
    now = DateTime.utc_now()

    case DateTime.from_iso8601(at) do
      {:ok, %DateTime{microsecond: {us, _}} = at, _} ->
        # A browser sends milliseconds: kept to the microsecond, as stored.
        at = %{at | microsecond: {us, 6}}

        cond do
          DateTime.compare(at, now) != :gt -> {:error, {:invalid, field}}
          DateTime.diff(at, now) > @ahead -> {:error, {:invalid, field}}
          true -> {:ok, at}
        end

      _ ->
        {:error, {:invalid, field}}
    end
  end

  def parse(_at, field), do: {:error, {:invalid, field}}
end
