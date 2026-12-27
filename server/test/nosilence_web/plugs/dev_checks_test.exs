# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Plugs.DevChecksTest do
  use ExUnit.Case, async: true
  import Plug.Test

  alias NosilenceWeb.Plugs.DevChecks

  defmodule Check do
    @behaviour Plug
    @impl true
    def init(opts), do: opts

    @impl true
    def call(conn, opts) do
      send(opts[:to], {:checked, opts[:name]})
      if Agent.get(opts[:broken], & &1), do: Plug.Conn.halt(conn), else: conn
    end
  end

  setup do
    %{broken: start_supervised!({Agent, fn -> false end})}
  end

  defp plug(broken, every) do
    check = fn name -> {Check, to: self(), name: name, broken: broken} end
    DevChecks.init(checks: [check.(:code), check.(:repo)], every: every, key: make_ref())
  end

  defp request(plug), do: DevChecks.call(conn(:get, "/"), plug)

  test "checks once, then not until the time is over", %{broken: broken} do
    plug = plug(broken, 60_000)
    refute request(plug).halted
    assert_received {:checked, :code}
    assert_received {:checked, :repo}

    refute request(plug).halted
    refute_received {:checked, _}
  end

  test "checks again once the time is over", %{broken: broken} do
    plug = plug(broken, 0)
    request(plug)
    assert_received {:checked, :code}
    request(plug)
    assert_received {:checked, :code}
  end

  test "a failed check stops the request, every time until it passes", %{broken: broken} do
    plug = plug(broken, 60_000)
    Agent.update(broken, fn _ -> true end)

    for _ <- 1..2 do
      assert request(plug).halted
      assert_received {:checked, :code}
      refute_received {:checked, :repo}
    end

    Agent.update(broken, fn _ -> false end)
    refute request(plug).halted
    assert_received {:checked, :code}
  end
end
