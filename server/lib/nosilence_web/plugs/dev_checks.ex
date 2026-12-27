# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Plugs.DevChecks do
  @moduledoc """
  Development only: Phoenix's checks before a request (has the code changed,
  are migrations waiting), at most once a second instead of on every request.
  They run one at a time and take about 50 ms, and one page asks the API many
  things at once (ADR 0156).

  Only a check that passed counts: a compile error or a missing migration shows
  on every request until it is fixed.
  """
  @behaviour Plug

  @impl true
  def init(opts) do
    checks =
      Enum.map(Keyword.fetch!(opts, :checks), fn {plug, plug_opts} ->
        {plug, plug.init(plug_opts)}
      end)

    %{checks: checks, every: Keyword.get(opts, :every, 1_000), key: opts[:key] || __MODULE__}
  end

  @impl true
  def call(conn, %{checks: checks, every: every, key: key}) do
    if fresh?(:persistent_term.get(key, nil), every) do
      conn
    else
      conn = run(checks, conn)
      # An atomic, not a new term each time: replacing a term is costly.
      unless conn.halted, do: passed(key)
      conn
    end
  end

  defp fresh?(nil, _every), do: false
  defp fresh?(at, every), do: now() - :atomics.get(at, 1) < every

  defp run(checks, conn) do
    Enum.reduce_while(checks, conn, fn {plug, opts}, conn ->
      conn = plug.call(conn, opts)
      if conn.halted, do: {:halt, conn}, else: {:cont, conn}
    end)
  end

  defp passed(key) do
    at = :persistent_term.get(key, nil) || :atomics.new(1, signed: true)
    :atomics.put(at, 1, now())
    :persistent_term.put(key, at)
  end

  defp now, do: System.monotonic_time(:millisecond)
end
