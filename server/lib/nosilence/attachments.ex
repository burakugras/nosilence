# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Attachments do
  @moduledoc """
  Files in messages (ADR 0027). The app encrypts a file (AES-GCM, a new key
  for each), asks here to upload it, and puts it straight into the store
  through a signed link bound to its exact size. Sending the message then
  binds the file to it, with what the apps need to open it (name, type, size,
  key, nonce): kept with the message, so whoever may read the message may
  open the file, and nobody else.

  Limits against abuse (Burak, 3B): a file at most 25 MB, five in a message,
  2 GB stored per person, 500 MB a day, ten uploads a minute.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Repo
  alias Nosilence.Storage

  defmodule Attachment do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id
    schema "attachments" do
      field :bytes, :integer
      belongs_to :uploader, User
      field :message_id, :binary_id
      field :conversation_message_id, :binary_id
      # Gone from the store; the row counts for the day, then goes too (ADR 0208).
      field :deleted_at, :utc_datetime_usec
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  # Unsent uploads count against the quota for this long, then are removed.
  @pending_minutes 60
  @day_seconds 86_400

  defp limits, do: Application.fetch_env!(:nosilence, __MODULE__)
  def per_message, do: limits()[:per_message]

  @doc "Where a file lives in the store."
  def key(id), do: "a/#{id}"

  @doc """
  Prepares an upload of `bytes` bytes (the encrypted size): `{:ok, id,
  upload_url}`, or the limit it breaks.
  """
  def create_upload(%User{} = user, bytes) when is_integer(bytes),
    # In turn (ADR 0189): uploads begun at once do not share the same room.
    do: Repo.in_turn(User, user.id, fn -> begin_upload(user, bytes) end)

  def create_upload(_user, _bytes), do: {:error, {:invalid, "bytes"}}

  defp begin_upload(user, bytes) do
    l = limits()

    cond do
      bytes < 1 or bytes > l[:max_bytes] + 1024 ->
        {:error, :too_large}

      used(user, :all) + bytes > l[:quota_bytes] ->
        {:error, :quota_full}

      used(user, :day) + bytes > l[:daily_bytes] ->
        {:error, :daily_limit}

      true ->
        with :ok <- allowed(user) do
          attachment = Repo.insert!(%Attachment{uploader_id: user.id, bytes: bytes})
          {:ok, attachment.id, Storage.upload_url(key(attachment.id), bytes)}
        end
    end
  end

  @doc "Bytes the user stores (`:all`) or uploaded in the last day (`:day`)."
  def used(%User{id: user_id}, :all) do
    pending_since = DateTime.add(DateTime.utc_now(), -@pending_minutes * 60)

    Repo.one(
      from a in Attachment,
        where:
          a.uploader_id == ^user_id and is_nil(a.deleted_at) and
            (not is_nil(a.message_id) or not is_nil(a.conversation_message_id) or
               a.inserted_at > ^pending_since),
        select: type(coalesce(sum(a.bytes), 0), :integer)
    )
  end

  def used(%User{id: user_id}, :day) do
    since = DateTime.add(DateTime.utc_now(), -@day_seconds)

    Repo.one(
      from a in Attachment,
        where: a.uploader_id == ^user_id and a.inserted_at > ^since,
        select: type(coalesce(sum(a.bytes), 0), :integer)
    )
  end

  @doc "What the settings show: stored bytes and the quota."
  def usage(%User{} = user), do: %{used: used(user, :all), quota: limits()[:quota_bytes]}

  @doc """
  Checks the files a message is about to carry: the user's own unsent uploads,
  in the store at their size. Returns the clean descriptions to keep with the
  message (`{:ok, [map]}`), or an error.
  """
  def prepare(user, list, kind \\ :described)
  def prepare(_user, nil, _kind), do: {:ok, []}
  def prepare(_user, [], _kind), do: {:ok, []}

  # `:refs`: an encrypted message (ADR 0030) keeps only the file ids; their
  # names, types and keys travel inside its ciphertext.
  def prepare(%User{} = user, list, kind) when is_list(list) do
    with true <- length(list) <= per_message() || {:error, :too_many_files},
         {:ok, metas} <- if(kind == :refs, do: refs(list), else: clean(list)),
         ids = Enum.map(metas, & &1["id"]),
         rows =
           Repo.all(
             from a in Attachment,
               where:
                 a.id in ^ids and a.uploader_id == ^user.id and is_nil(a.message_id) and
                   is_nil(a.conversation_message_id) and is_nil(a.deleted_at)
           ),
         true <- length(rows) == length(Enum.uniq(ids)) || {:error, {:invalid, "attachments"}},
         :ok <- all_stored(rows) do
      {:ok, metas}
    end
  end

  def prepare(_user, _, _kind), do: {:error, {:invalid, "attachments"}}

  @doc """
  Saves the message `row` (`:message` or `:conversation_message`) and binds its
  checked files to it: `{:ok, message}`. A file goes with one message only: if
  another one sent at the same moment took it, nothing is saved.
  """
  def insert_with(row, [], _field), do: {:ok, Repo.insert!(row, log: false)}

  def insert_with(row, metas, field) do
    ids = metas |> Enum.map(& &1["id"]) |> Enum.uniq()

    {:ok, result} =
      Repo.transaction(fn ->
        free =
          Repo.all(
            from a in Attachment,
              where: a.id in ^ids and is_nil(a.message_id) and is_nil(a.conversation_message_id),
              where: is_nil(a.deleted_at),
              order_by: a.id,
              select: a.id,
              lock: "FOR UPDATE"
          )

        if length(free) == length(ids) do
          message = Repo.insert!(row, log: false)

          Repo.update_all(from(a in Attachment, where: a.id in ^ids),
            set: [{field_column(field), message.id}]
          )

          {:ok, message}
        else
          {:error, {:invalid, "attachments"}}
        end
      end)

    result
  end

  @doc "Deletes a message's files now (the message is being deleted)."
  def delete_for(field, message_id) do
    column = field_column(field)
    drop(from a in Attachment, where: field(a, ^column) == ^message_id)
    :ok
  end

  # Takes the files out of the store. Their rows stay for the day they count
  # for: deleting gives room back, not the day's uploads (ADR 0208).
  defp drop(query) do
    ids = Repo.all(from a in query, select: a.id)
    ids |> Enum.map(&key/1) |> Storage.delete()

    {count, _} =
      Repo.update_all(from(a in Attachment, where: a.id in ^ids),
        set: [message_id: nil, conversation_message_id: nil, deleted_at: DateTime.utc_now()]
      )

    count
  end

  @doc "The account goes: so do the rows of files it deleted."
  def forget_deleted(%User{id: user_id}) do
    Repo.delete_all(
      from a in Attachment, where: a.uploader_id == ^user_id and not is_nil(a.deleted_at)
    )

    :ok
  end

  @doc """
  The daily clean-up: uploads never sent, and files whose message is gone
  (a deleted community, conversation or account), with their stored objects.
  """
  def delete_unowned do
    before = DateTime.add(DateTime.utc_now(), -@pending_minutes * 60)

    count =
      drop(
        from a in Attachment,
          where:
            is_nil(a.message_id) and is_nil(a.conversation_message_id) and
              is_nil(a.deleted_at) and a.inserted_at < ^before
      )

    day_ago = DateTime.add(DateTime.utc_now(), -@day_seconds)

    Repo.delete_all(
      from a in Attachment,
        where: not is_nil(a.deleted_at),
        where: a.inserted_at < ^day_ago or is_nil(a.uploader_id)
    )

    count
  end

  @doc "A message's files for the apps, each with a link to download it."
  def to_payload(attachments) when is_list(attachments),
    do: Enum.map(attachments, &Map.put(&1, "url", Storage.download_url(key(&1["id"]))))

  def to_payload(_), do: []

  defp field_column(:message), do: :message_id
  defp field_column(:conversation_message), do: :conversation_message_id

  defp all_stored(rows) do
    if Enum.all?(rows, fn a -> Storage.size(key(a.id)) == {:ok, a.bytes} end),
      do: :ok,
      else: {:error, :upload_missing}
  end

  defp refs(list) do
    ids =
      Enum.map(list, fn
        %{"id" => id} -> with {:ok, id} <- Ecto.UUID.cast(id), do: %{"id" => id}
        _ -> :error
      end)

    if Enum.member?(ids, :error), do: {:error, {:invalid, "attachments"}}, else: {:ok, ids}
  end

  # Only the fields the apps use, of sane sizes.
  defp clean(list) do
    metas =
      Enum.map(list, fn
        %{"id" => id, "name" => name, "type" => type, "size" => size, "key" => key, "iv" => iv} =
            m
        when is_binary(name) and is_binary(type) and is_integer(size) and is_binary(key) and
               is_binary(iv) ->
          with {:ok, id} <- Ecto.UUID.cast(id),
               true <- byte_size(name) in 1..255 and byte_size(type) <= 100,
               true <- byte_size(key) <= 64 and byte_size(iv) <= 32,
               true <- size >= 0 and size <= limits()[:max_bytes] do
            %{
              "id" => id,
              "name" => name,
              "type" => type,
              "size" => size,
              "key" => key,
              "iv" => iv
            }
            |> put_dimension(m, "width")
            |> put_dimension(m, "height")
          else
            _ -> :invalid
          end

        _ ->
          :invalid
      end)

    if Enum.member?(metas, :invalid), do: {:error, {:invalid, "attachments"}}, else: {:ok, metas}
  end

  defp put_dimension(meta, m, name) do
    case m[name] do
      v when is_integer(v) and v > 0 and v <= 20_000 -> Map.put(meta, name, v)
      _ -> meta
    end
  end

  defp allowed(user) do
    case Nosilence.RateLimit.hit(:upload, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :upload, ms}
    end
  end
end
