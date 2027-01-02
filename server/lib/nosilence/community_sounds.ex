# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunitySounds do
  @moduledoc """
  A community's own sound effects (ADR 0052, part 2). The owner and
  moderators add them; everyone in the community's calls can play them
  (`"c:" <> id` in the call's encrypted data message).

  Like its emoji (ADR 0038): the sound (at most 5 s, which the app turns into
  a mono WAV) is encrypted by the app and put straight into the object store
  through a signed link. Its name, emoji and key are sealed with the
  community's key (`ciphertext`, `key_version`): the server sees only an id
  and a size.

  Two steps: `create_upload/3` reserves a row and gives the upload link;
  `finish/4` stores the sealed description once the sound is in the store.
  At most 24 a community; a sound at most 256 KB.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Events
  alias Nosilence.Repo
  alias Nosilence.Storage

  @max_per_community 24
  # 5 s of 24 kHz 16-bit mono WAV (240 KB), with the encryption's 16 bytes.
  @max_bytes 256 * 1024 + 16
  @max_ciphertext 4096
  @pending_minutes 60

  def max_per_community, do: @max_per_community

  defmodule Sound do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id
    schema "community_sounds" do
      field :community_id, :binary_id
      field :created_by_id, :binary_id
      field :bytes, :integer
      field :ciphertext, :string
      field :key_version, :integer
      timestamps(type: :utc_datetime_usec)
    end
  end

  @doc "Where a sound lives in the store."
  def key(id), do: "s/#{id}"

  @doc "The community's finished sounds, oldest first, each with a link to its file."
  def list(%User{} = user, community_id) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :view) do
      {:ok,
       Repo.all(
         from e in Sound,
           where: e.community_id == ^membership.community_id and not is_nil(e.ciphertext),
           order_by: [asc: e.inserted_at]
       )
       |> Enum.map(&to_payload/1)}
    end
  end

  @doc "Reserves a sound and its upload link: `{:ok, id, upload_url}`."
  def create_upload(%User{} = user, community_id, bytes) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_sounds),
         :ok <- check_bytes(bytes),
         :ok <- room_for_one(membership.community_id),
         :ok <- allowed(user) do
      sound =
        Repo.insert!(%Sound{
          community_id: membership.community_id,
          created_by_id: user.id,
          bytes: bytes
        })

      {:ok, sound.id, Storage.upload_url(key(sound.id), bytes)}
    end
  end

  @doc """
  Stores the sealed name, emoji and key of an uploaded sound (`finish`), or of one
  being renamed: the members are told at once.
  """
  def finish(%User{} = user, community_id, sound_id, params) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_sounds),
         {:ok, sound} <- get(membership.community_id, sound_id),
         {:ok, ciphertext, version} <- sealed(params),
         :ok <- stored(sound),
         {:ok, sound} <- keep(sound, ciphertext, version) do
      Events.broadcast(sound.community_id, "sounds_changed", %{})
      {:ok, to_payload(sound)}
    end
  end

  # In turn (ADR 0213), as for emoji.
  defp keep(%Sound{community_id: cid} = sound, ciphertext, version) do
    Communities.in_turn(cid, fn ->
      with {:ok, sound} <- get(cid, sound.id),
           :ok <- if(sound.ciphertext, do: :ok, else: room_for_one(cid)) do
        {:ok,
         sound
         |> Ecto.Changeset.change(ciphertext: ciphertext, key_version: version)
         |> Repo.update!()}
      end
    end)
  end

  @doc "Deletes a sound and its file."
  def delete(%User{} = user, community_id, sound_id) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_sounds),
         {:ok, sound} <- get(membership.community_id, sound_id),
         :ok <- Repo.remove(sound) do
      Storage.delete(key(sound.id))

      Events.broadcast(sound.community_id, "sounds_changed", %{})
      :ok
    end
  end

  @doc "Deletes the files of a community about to be deleted (its rows go with it)."
  def delete_files(community_id) do
    Repo.all(from e in Sound, where: e.community_id == ^community_id, select: e.id)
    |> Enum.map(&key/1)
    |> Storage.delete()
  end

  @doc "The daily clean-up (Nosilence.Retention): uploads never finished."
  def delete_unfinished do
    before = DateTime.add(DateTime.utc_now(), -@pending_minutes * 60)

    ids =
      Repo.all(
        from e in Sound,
          where: is_nil(e.ciphertext) and e.inserted_at < ^before,
          select: e.id
      )

    ids |> Enum.map(&key/1) |> Storage.delete()
    {count, _} = Repo.delete_all(from e in Sound, where: e.id in ^ids)
    count
  end

  defp to_payload(%Sound{} = e) do
    %{
      id: e.id,
      ciphertext: e.ciphertext,
      key_version: e.key_version,
      url: Storage.download_url(key(e.id))
    }
  end

  defp get(community_id, sound_id) do
    with {:ok, id} <- Ecto.UUID.cast(sound_id),
         %Sound{} = sound <-
           Repo.one(from e in Sound, where: e.id == ^id and e.community_id == ^community_id) do
      {:ok, sound}
    else
      _ -> {:error, :not_found}
    end
  end

  defp check_bytes(bytes) when is_integer(bytes) and bytes > 16 and bytes <= @max_bytes, do: :ok
  defp check_bytes(_), do: {:error, :sound_too_large}

  defp room_for_one(community_id) do
    count =
      Repo.one(
        from e in Sound,
          where: e.community_id == ^community_id and not is_nil(e.ciphertext),
          select: count()
      )

    if count < @max_per_community, do: :ok, else: {:error, :too_many_sounds}
  end

  defp sealed(%{"ciphertext" => c, "key_version" => v})
       when is_binary(c) and byte_size(c) in 1..@max_ciphertext do
    if Nosilence.GroupKeys.version?(v),
      do: {:ok, c, v},
      else: {:error, {:invalid, "key_version"}}
  end

  defp sealed(_), do: {:error, {:invalid, "ciphertext"}}

  defp stored(sound) do
    if Storage.size(key(sound.id)) == {:ok, sound.bytes},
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
