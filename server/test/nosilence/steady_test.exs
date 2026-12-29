# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.SteadyTest do
  # Work on a clock goes on whatever happens to one piece of it (ADR 0183).
  use ExUnit.Case, async: true

  import ExUnit.CaptureLog

  alias Nosilence.Steady

  test "gives the result, or the kind of failure" do
    assert Steady.run("Work", fn -> 7 end) == {:ok, 7}

    capture_log(fn ->
      assert Steady.run("Work", fn -> raise ArgumentError, "x" end) == {:error, ArgumentError}
      assert Steady.run("Work", fn -> exit(:gone) end) == {:error, :exit}
      assert Steady.run("Work", fn -> throw(:it) end) == {:error, :throw}
    end)
  end

  test "one that fails does not stop those after it" do
    me = self()

    capture_log(fn ->
      Steady.each([1, 2, 3], "Work", fn n -> if n == 2, do: raise("no"), else: send(me, n) end)
    end)

    assert_received 1
    assert_received 3
  end

  test "the log says what kind of error, never its message" do
    log = capture_log(fn -> Steady.run("Work", fn -> raise "a secret message" end) end)
    assert log =~ "Work failed: RuntimeError"
    refute log =~ "secret"
  end

  test "the workers outlive a database that is away" do
    # No sandbox connection for this process: every query fails.
    workers = [
      Nosilence.Reminders.Worker,
      Nosilence.ScheduledMessages.Worker,
      Nosilence.ScheduledEvents.Worker,
      Nosilence.Communities.SuccessionWorker,
      Nosilence.Retention
    ]

    log =
      capture_log(fn ->
        for worker <- workers do
          {:ok, pid} = GenServer.start(worker, nil)
          send(pid, if(worker == Nosilence.Retention, do: :run, else: :tick))
          # Answers only after the message before it was handled.
          assert :sys.get_state(pid, 30_000) == nil
          GenServer.stop(pid)
        end
      end)

    assert log =~ "failed:"
  end
end
