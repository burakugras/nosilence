defmodule Nosilence.Repo do
  use Ecto.Repo,
    otp_app: :nosilence,
    adapter: Ecto.Adapters.Postgres

  import Ecto.Query, only: [from: 2]

  @doc """
  Runs `fun` while no one else changes the same thing (ADR 0189): the rows
  `ids` of `schema` are locked first, in one order, so requests that arrive
  together take turns and each one checks what the one before it left.
  Everything `fun` decides on has to be read inside it.

  Returns what `fun` returns. An `{:error, _}` does not undo anything (this
  also runs inside other transactions), so `fun` refuses before it writes.
  Messages and joins go on meanwhile: it is not a key lock.
  """
  def in_turn(schema, ids, fun) do
    ids = ids |> List.wrap() |> Enum.sort()

    {:ok, result} =
      transaction(fn ->
        all(
          from r in schema,
            where: r.id in ^ids,
            order_by: r.id,
            select: r.id,
            lock: "FOR NO KEY UPDATE"
        )

        fun.()
      end)

    result
  end

  @held {__MODULE__, :held}

  @doc """
  A transaction whose news waits for its end (ADR 0195): what runs through
  `after_commit/1` meanwhile happens once everything is saved, in its order,
  and not at all when it was undone. Returns what `transaction/1` returns.
  """
  def settled(fun) do
    Process.put(@held, [])

    {result, held} =
      try do
        result = transaction(fun)
        {result, Process.get(@held)}
      after
        Process.delete(@held)
      end

    if match?({:ok, _}, result), do: held |> Enum.reverse() |> Enum.each(& &1.())
    result
  end

  @doc "Runs `fun` now, or once the `settled/1` around it is saved. `:ok`."
  def after_commit(fun) do
    case Process.get(@held) do
      nil -> fun.()
      held -> Process.put(@held, [fun | held])
    end

    :ok
  end

  @doc "Whether a `settled/1` is going on."
  def settling?, do: Process.get(@held) != nil

  @doc """
  Deletes a row: `:ok`, or `{:error, :not_found}` when another request deleted
  it a moment ago, as if this one had come after it.
  """
  def remove(struct) do
    case delete(struct, stale_error_field: :id) do
      {:ok, _} -> :ok
      {:error, _} -> {:error, :not_found}
    end
  end
end
