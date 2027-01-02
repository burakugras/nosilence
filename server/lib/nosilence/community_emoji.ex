# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityEmoji do
  @moduledoc """
  A community's own emoji (ADR 0038) and stickers (ADR 0065). The owner and
  moderators add them; every member uses them: an emoji in messages
  (`<:name:id>` inside the sealed text) and as reactions (`"c:" <> id`), a
  sticker as a message of its own (its id inside the sealed message).

  Like an attachment, the picture (an emoji is a 128 px PNG the app draws
  again; a sticker may also be an animated GIF or PNG) is encrypted by the app and put straight into the object store through a signed
  link. Its name and the picture's key are sealed with the community's key
  (`ciphertext`, `key_version`): the server sees only an id and a size.

  Two steps: `create_upload/3` reserves a row and gives the upload link;
  `finish/4` stores the sealed description once the picture is in the store.
  At most 50 emoji a community, each picture at most 64 KB; at most 30
  stickers, each at most 512 KB.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Events
  alias Nosilence.Repo
  alias Nosilence.Storage

  # How many a community keeps, and the encrypted picture's largest size
  # (with the encryption's 16 bytes).
  @limits %{
    "emoji" => %{max: 50, bytes: 64 * 1024 + 16},
    "sticker" => %{max: 30, bytes: 512 * 1024 + 16}
  }
  @max_ciphertext 4096
  @pending_minutes 60

  def max_per_community(kind \\ "emoji"), do: @limits[kind].max

  defmodule Emoji do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id
    schema "community_emoji" do
      field :community_id, :binary_id
      field :created_by_id, :binary_id
      field :bytes, :integer
      field :ciphertext, :string
      field :key_version, :integer
      field :kind, :string, default: "emoji"
      timestamps(type: :utc_datetime_usec)
    end
  end

  @doc "Where a picture lives in the store."
  def key(id), do: "e/#{id}"

  @doc """
  The community's finished emoji (or stickers, `kind`), oldest first, each
  with a link to its picture.
  """
  def list(%User{} = user, community_id, kind \\ "emoji") do
    with {:ok, membership} <- Communities.authorize(user, community_id, :view) do
      {:ok,
       Repo.all(
         from e in Emoji,
           where:
             e.community_id == ^membership.community_id and e.kind == ^kind and
               not is_nil(e.ciphertext),
           order_by: [asc: e.inserted_at]
       )
       |> Enum.map(&to_payload/1)}
    end
  end

  @doc "Reserves an emoji (or a sticker) and its upload link: `{:ok, id, upload_url}`."
  def create_upload(%User{} = user, community_id, bytes, kind \\ "emoji") do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_emoji),
         :ok <- check_bytes(bytes, kind),
         :ok <- room_for_one(membership.community_id, kind),
         :ok <- allowed(user) do
      emoji =
        Repo.insert!(%Emoji{
          community_id: membership.community_id,
          created_by_id: user.id,
          bytes: bytes,
          kind: kind
        })

      {:ok, emoji.id, Storage.upload_url(key(emoji.id), bytes)}
    end
  end

  @doc """
  Stores the sealed name and key of an uploaded emoji (`finish`), or of one
  being renamed: the members are told at once.
  """
  def finish(%User{} = user, community_id, emoji_id, params, kind \\ "emoji") do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_emoji),
         {:ok, emoji} <- get(membership.community_id, emoji_id, kind),
         {:ok, ciphertext, version} <- sealed(params),
         :ok <- stored(emoji),
         {:ok, emoji} <- keep(emoji, ciphertext, version) do
      Events.broadcast(emoji.community_id, changed(kind), %{})
      {:ok, to_payload(emoji)}
    end
  end

  # In turn (ADR 0213): however many were begun, only as many are finished as
  # there is room for.
  defp keep(%Emoji{community_id: cid, kind: kind} = emoji, ciphertext, version) do
    Communities.in_turn(cid, fn ->
      with {:ok, emoji} <- get(cid, emoji.id, kind),
           :ok <- if(emoji.ciphertext, do: :ok, else: room_for_one(cid, kind)) do
        {:ok,
         emoji
         |> Ecto.Changeset.change(ciphertext: ciphertext, key_version: version)
         |> Repo.update!()}
      end
    end)
  end

  @doc """
  Deletes an emoji, its picture and the reactions made with it; or a
  sticker and its picture (its messages then show that it is gone).
  """
  def delete(%User{} = user, community_id, emoji_id, kind \\ "emoji") do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_emoji),
         {:ok, emoji} <- get(membership.community_id, emoji_id, kind),
         :ok <- Repo.remove(emoji) do
      Storage.delete(key(emoji.id))

      if kind == "emoji",
        do:
          Repo.delete_all(
            from r in Nosilence.Reactions.ChannelReaction, where: r.emoji == ^reaction(emoji.id)
          )

      Events.broadcast(emoji.community_id, changed(kind), %{})
      :ok
    end
  end

  @doc "The reaction a custom emoji makes: `\"c:\" <> id`."
  def reaction(id), do: "c:" <> id

  @doc "True if `reaction` names a finished emoji of the community."
  def reaction?(community_id, "c:" <> id) do
    case Ecto.UUID.cast(id) do
      {:ok, id} ->
        Repo.exists?(
          from e in Emoji,
            where:
              e.id == ^id and e.community_id == ^community_id and e.kind == "emoji" and
                not is_nil(e.ciphertext)
        )

      :error ->
        false
    end
  end

  def reaction?(_community_id, _), do: false

  @doc "Deletes the pictures of a community about to be deleted (its rows go with it)."
  def delete_pictures(community_id) do
    Repo.all(from e in Emoji, where: e.community_id == ^community_id, select: e.id)
    |> Enum.map(&key/1)
    |> Storage.delete()
  end

  @doc "The daily clean-up (Nosilence.Retention): uploads never finished."
  def delete_unfinished do
    before = DateTime.add(DateTime.utc_now(), -@pending_minutes * 60)

    ids =
      Repo.all(
        from e in Emoji,
          where: is_nil(e.ciphertext) and e.inserted_at < ^before,
          select: e.id
      )

    ids |> Enum.map(&key/1) |> Storage.delete()
    {count, _} = Repo.delete_all(from e in Emoji, where: e.id in ^ids)
    count
  end

  defp to_payload(%Emoji{} = e) do
    %{
      id: e.id,
      ciphertext: e.ciphertext,
      key_version: e.key_version,
      url: Storage.download_url(key(e.id))
    }
  end

  defp changed("emoji"), do: "emoji_changed"
  defp changed("sticker"), do: "stickers_changed"

  defp get(community_id, emoji_id, kind) do
    with {:ok, id} <- Ecto.UUID.cast(emoji_id),
         %Emoji{} = emoji <-
           Repo.one(
             from e in Emoji,
               where: e.id == ^id and e.community_id == ^community_id and e.kind == ^kind
           ) do
      {:ok, emoji}
    else
      _ -> {:error, :not_found}
    end
  end

  defp check_bytes(bytes, kind) do
    if is_integer(bytes) and bytes > 16 and bytes <= @limits[kind].bytes,
      do: :ok,
      else: {:error, if(kind == "emoji", do: :emoji_too_large, else: :sticker_too_large)}
  end

  defp room_for_one(community_id, kind) do
    count =
      Repo.one(
        from e in Emoji,
          where: e.community_id == ^community_id and e.kind == ^kind and not is_nil(e.ciphertext),
          select: count()
      )

    cond do
      count < @limits[kind].max -> :ok
      kind == "emoji" -> {:error, :too_many_emoji}
      true -> {:error, :too_many_stickers}
    end
  end

  defp sealed(%{"ciphertext" => c, "key_version" => v})
       when is_binary(c) and byte_size(c) in 1..@max_ciphertext do
    if Nosilence.GroupKeys.version?(v),
      do: {:ok, c, v},
      else: {:error, {:invalid, "key_version"}}
  end

  defp sealed(_), do: {:error, {:invalid, "ciphertext"}}

  defp stored(emoji) do
    if Storage.size(key(emoji.id)) == {:ok, emoji.bytes},
      do: :ok,
      else: {:error, :upload_missing}
  end

  defp allowed(user) do
    case Nosilence.RateLimit.hit(:upload, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :upload, ms}
    end
  end
end
