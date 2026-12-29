# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Steady do
  @moduledoc """
  Work done on a clock that must go on whatever happens to one piece of it
  (ADR 0183).

  A worker that crashes is started again, and after a few crashes in a short
  time its supervisor gives up and takes the whole server along: a database away
  for a few seconds was enough. So a failure is caught here, logged and left
  for the next round. One bad row does not hold up those after it.

  The log names the kind of error and where it happened, never its message: a
  database error may quote what was being written.
  """
  require Logger

  @doc "Runs `fun`. `{:ok, result}`, or `{:error, kind}` when it raised, threw or exited."
  def run(name, fun) do
    {:ok, fun.()}
  rescue
    error ->
      log(name, inspect(error.__struct__), __STACKTRACE__)
      {:error, error.__struct__}
  catch
    kind, _reason ->
      log(name, inspect(kind), __STACKTRACE__)
      {:error, kind}
  end

  @doc "Runs `fun` for each item; one that fails does not stop the others."
  def each(items, name, fun), do: Enum.each(items, fn item -> run(name, fn -> fun.(item) end) end)

  defp log(name, kind, stacktrace),
    do: Logger.error("#{name} failed: #{kind} in #{place(stacktrace)}; it goes on")

  # The first place in our own code, as Module.function/arity.
  defp place(stacktrace) do
    Enum.find_value(stacktrace, "unknown", fn {module, function, arity, _} ->
      if module != __MODULE__ and String.starts_with?(inspect(module), "Nosilence"),
        do: "#{inspect(module)}.#{function}/#{if is_list(arity), do: length(arity), else: arity}"
    end)
  end
end
