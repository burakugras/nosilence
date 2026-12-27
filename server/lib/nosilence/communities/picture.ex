# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Communities.Picture do
  @moduledoc """
  A community's picture (ADR 0159): one WebP image, chosen by the owner and
  shown in place of the community's mark. Members see it, and anyone with a
  working invite (as they see the name); it is not end-to-end encrypted.
  """
  use Ecto.Schema
  import Ecto.Query, only: [from: 2]

  alias Nosilence.Accounts.User
  alias Nosilence.{Communities, Profiles, RateLimit, Repo}
  alias Nosilence.Communities.Community

  @primary_key {:community_id, :binary_id, autogenerate: false}

  schema "community_pictures" do
    field :image, :binary, redact: true
    timestamps(type: :utc_datetime)
  end

  @doc "Stores the picture (owner only): `{:ok, community}` or an error."
  def set(%User{} = user, community_id, image) when is_binary(image) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :rename_community),
         :ok <- Profiles.check_avatar(image),
         :ok <- allowed(user) do
      now = DateTime.utc_now(:second)

      {:ok, community} =
        Repo.transaction(fn ->
          community = locked(membership.community_id)

          Repo.insert!(
            %__MODULE__{
              community_id: community.id,
              image: image,
              inserted_at: now,
              updated_at: now
            },
            on_conflict: [set: [image: image, updated_at: now]],
            conflict_target: :community_id
          )

          put_version(community, Profiles.next_picture_version(community.picture_version))
        end)

      Communities.announce_style(community)
      {:ok, community}
    end
  end

  @doc "Removes the picture (owner only): the mark shows again."
  def remove(%User{} = user, community_id) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :rename_community) do
      {:ok, community} =
        Repo.transaction(fn ->
          with %__MODULE__{} = picture <- Repo.get(__MODULE__, membership.community_id),
               do: Repo.delete!(picture, allow_stale: true)

          membership.community_id |> locked() |> put_version(nil)
        end)

      Communities.announce_style(community)
      {:ok, community}
    end
  end

  @doc "The picture for a member: `{:ok, image}` or `{:error, :not_found}`."
  def fetch(%User{} = user, community_id) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :view),
         image when is_binary(image) <- image(membership.community_id) do
      {:ok, image}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc "The picture's bytes or nil; the caller has checked who asks."
  def image(community_id) do
    case Repo.get(__MODULE__, community_id) do
      %__MODULE__{image: image} -> image
      nil -> nil
    end
  end

  # One change at a time, so two uploads never share a version.
  defp locked(community_id),
    do: Repo.one!(from c in Community, where: c.id == ^community_id, lock: "FOR UPDATE")

  defp put_version(community, version),
    do: community |> Ecto.Changeset.change(picture_version: version) |> Repo.update!()

  # The same budget as a profile's changes.
  defp allowed(user) do
    case RateLimit.hit(:profile, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :profile, ms}
    end
  end
end
