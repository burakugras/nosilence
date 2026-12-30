# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.QueryGrowthTest do
  @moduledoc """
  Reading does not ask the database more as there is more to read (ADR 0194).
  Every GET route, taken from the router, is asked in a small world and again
  after it grew: the queries of one request are counted both times. One query a
  row is not seen with a few friends, and brings a server down with many.
  """
  use NosilenceWeb.ConnCase, async: false

  import NosilenceWeb.World

  # A page may take a query or two more for something it had none of before.
  @more 3

  setup do
    without_limits()
    small()
  end

  defp value("communities", w), do: w.community.id
  defp value("channels", w), do: w.channel
  defp value("messages", w), do: w.root
  defp value("conversations", w), do: w.conversation
  defp value("conversation-messages", w), do: w.dm
  defp value("users", w), do: w.first
  defp value("reactions", _w), do: "%F0%9F%91%8D"
  defp value("poll", _w), do: "0"
  defp value(_, _w), do: nil

  defp paths(w) do
    for %{verb: :get, path: "/api/" <> _ = path} <- Phoenix.Router.routes(NosilenceWeb.Router),
        segments = String.split(path, "/"),
        filled =
          Enum.zip_with([nil | segments], segments, fn
            before, ":" <> _ -> value(before, w)
            _, segment -> segment
          end),
        Enum.all?(filled),
        do: {path, Enum.join(filled, "/")}
  end

  defp count(user, path) do
    conn = authed(user)
    me = self()
    ref = make_ref()

    :telemetry.attach(
      ref,
      [:nosilence, :repo, :query],
      fn _, _, meta, _ -> send(me, {ref, meta.query}) end,
      nil
    )

    status = get(conn, path).status
    :telemetry.detach(ref)
    {status, drain(ref, [])}
  end

  defp drain(ref, seen) do
    receive do
      {^ref, query} -> drain(ref, [query | seen])
    after
      0 -> seen
    end
  end

  test "no route asks once for every row", %{owner: owner, world: w} do
    for i <- 1..2, do: grow(owner, w, i)
    before = Map.new(paths(w), fn {route, path} -> {route, count(owner, path)} end)
    for i <- 3..12, do: grow(owner, w, i)

    grown =
      for {route, path} <- paths(w),
          {_, small} = before[route],
          {status, large} = count(owner, path),
          length(large) - length(small) > @more or status >= 500 do
        {query, times} = (large -- small) |> Enum.frequencies() |> Enum.max_by(&elem(&1, 1))

        "#{route}: #{length(small)} -> #{length(large)}, #{times} times #{String.slice(query, 0, 200)}"
      end

    assert grown == []
    # The world is one the routes find something in.
    assert Enum.count(before, fn {_, {status, _}} -> status == 200 end) > 45
  end
end
