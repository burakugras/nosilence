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
