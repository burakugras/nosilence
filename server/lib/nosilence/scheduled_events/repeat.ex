# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ScheduledEvents.Repeat do
  @moduledoc """
  The times of a repeating event (ADR 0066), on the wall clock of its time
  zone: every day, every week, every two weeks, or every month on the same
  weekday of the month ("the second Tuesday"; a fifth one means the last).
  A time that falls in a summer-time gap moves to just after it; one that
  falls twice (autumn) is the first.
  """

  @rules ~w(daily weekly biweekly monthly)

  def rules, do: @rules

  def valid_zone?(zone) when is_binary(zone),
    do: match?({:ok, _}, DateTime.now(zone))

  def valid_zone?(_), do: false

  @doc """
  The first time of the series after `after_utc` (strictly), or nil when it
  would be after `until` (a date on the zone's calendar).
  """
  def next(rule, zone, series_start, after_utc, until \\ nil) when rule in @rules do
    first = DateTime.shift_zone!(series_start, zone)
    i = max(estimate(rule, first, DateTime.shift_zone!(after_utc, zone)) - 1, 0)
    found = find(rule, zone, first, after_utc, i)

    if until && Date.compare(DateTime.to_date(DateTime.shift_zone!(found, zone)), until) == :gt,
      do: nil,
      else: found
  end

  defp find(rule, zone, first, after_utc, i) do
    at = nth(rule, zone, first, i)

    if DateTime.compare(at, after_utc) == :gt,
      do: at,
      else: find(rule, zone, first, after_utc, i + 1)
  end

  # How many times fit between the first and `local` (a little under, never over by much).
  defp estimate("monthly", first, local),
    do: (local.year - first.year) * 12 + local.month - first.month

  defp estimate(rule, first, local),
    do: div(Date.diff(DateTime.to_date(local), DateTime.to_date(first)), step(rule))

  defp step("daily"), do: 1
  defp step("weekly"), do: 7
  defp step("biweekly"), do: 14

  @doc "The `i`-th time of the series (0 is the first), in UTC."
  def nth(rule, zone, %DateTime{} = first, i) do
    date =
      case rule do
        "monthly" -> monthly(DateTime.to_date(first), i)
        _ -> Date.add(DateTime.to_date(first), i * step(rule))
      end

    at_wall_clock(date, DateTime.to_time(first), zone)
  end

  # The same weekday of the month as the first: the n-th one, or the last
  # when the first was a fifth.
  defp monthly(first, i) do
    n = div(first.day - 1, 7) + 1
    month = first.year * 12 + first.month - 1 + i
    year = div(month, 12)
    month = rem(month, 12) + 1
    weekday = Date.day_of_week(first)

    if n == 5 do
      last = Date.new!(year, month, Date.days_in_month(Date.new!(year, month, 1)))
      Date.add(last, -rem(Date.day_of_week(last) - weekday + 7, 7))
    else
      start = Date.new!(year, month, 1)
      Date.add(start, rem(weekday - Date.day_of_week(start) + 7, 7) + (n - 1) * 7)
    end
  end

  defp at_wall_clock(date, time, zone) do
    naive = NaiveDateTime.new!(date, %{time | microsecond: {0, 0}})

    case DateTime.from_naive(naive, zone) do
      {:ok, at} -> at
      {:ambiguous, first, _} -> first
      {:gap, _, just_after} -> just_after
    end
    |> DateTime.shift_zone!("Etc/UTC")
  end
end
