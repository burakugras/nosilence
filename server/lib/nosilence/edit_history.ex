# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.EditHistory do
  @moduledoc """
  Edit history (ADR 0122): an edit keeps what the message said before, as
  it was sealed, so its author and (in a community) the people who may
  delete anyone's messages can see the earlier versions. The server never
  reads them. They go when the message goes, or is emptied.
  """
  import Ecto.Query

  alias Nosilence.Repo

  defmodule Version do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id

    schema "message_versions" do
      field :message_id, :binary_id
      field :conversation_message_id, :binary_id
      field :content, :binary
      field :key_version, :integer
      field :written_at, :utc_datetime_usec
      field :replaced_at, :utc_datetime_usec
    end
  end

  @doc """
  Edits a message (`schema`, kept under `field`) in one transaction: the row
  is locked, the version it had is kept, then `set` replaces it and the edit
  is counted, while fewer than `max` edits were made. `{1, [message]}`, or
  `{0, []}` at the limit (or when it is gone).
  """
  def edit(schema, field, id, max, set) do
    {:ok, result} =
      Repo.transaction(fn ->
        query = from m in schema, where: m.id == ^id and m.edit_count < ^max, lock: "FOR UPDATE"

        case Repo.one(query, log: false) do
          nil ->
            {0, []}

          old ->
            now = DateTime.utc_now()

            Repo.insert!(
              struct(Version, [
                {field, old.id},
                content: old.content,
                key_version: old.key_version,
                written_at: old.edited_at || old.inserted_at,
                replaced_at: now
              ]),
              log: false
            )

            from(m in schema, where: m.id == ^id, select: m)
            # `log: false`: the query log would print the new content.
            |> Repo.update_all([set: Keyword.put(set, :edited_at, now), inc: [edit_count: 1]],
              log: false
            )
        end
      end)

    result
  end

  @doc "A message's earlier versions, oldest first (`:message_id` or `:conversation_message_id`)."
  def versions(field, id) do
    Repo.all(
      from(v in Version, where: field(v, ^field) == ^id, order_by: v.written_at),
      log: false
    )
    |> Enum.map(
      &%{
        ciphertext: Base.encode64(&1.content),
        key_version: &1.key_version,
        written_at: &1.written_at,
        replaced_at: &1.replaced_at
      }
    )
  end

  @doc "Forgets the earlier versions of channel messages that were emptied (ADR 0040)."
  def forget(_field, []), do: :ok

  def forget(field, ids) do
    Repo.delete_all(from v in Version, where: field(v, ^field) in ^ids)
    :ok
  end
end
