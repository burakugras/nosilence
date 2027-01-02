# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Profiles do
  @moduledoc """
  Profile picture and status (ADR 0017).

  The picture is cropped and redrawn by the app (256×256 WebP, which also drops
  any location or camera data); the server checks it is a still WebP of at most
  256×256 and 256 KB and stores it. Only people who share a community or a
  conversation with its owner, or are their friends, can load it.

  The status is a choice (`online`, `dnd` for do not disturb, `invisible`) and an
  optional short text with an optional end. "Idle" is not stored: each app
  reports it on its live connection. Invisible people are never sent to others
  as online (`NosilenceWeb.Gateway.CommunityChannel`).
  """

  import Ecto.Changeset
  import Ecto.Query, only: [from: 2]

  alias Nosilence.Accounts.User
  alias Nosilence.Communities.Membership
  alias Nosilence.{Accounts, Events, Repo, Social}
  alias Nosilence.Profiles.{Avatar, Webp}

  @max_avatar_bytes 256 * 1024
  @avatar_px 256
  @min_avatar_px 16
  @statuses ~w(online dnd invisible)
  @max_status_text 60
  @max_status_days 30
  @max_bio 190
  @max_bio_lines 6
  # The client draws them (`ui/colors.ts`).
  @patterns ~w(hill split corners bands ring moon)
  @colours ~w(sky rose leaf apricot violet honey mint orchid)

  def max_avatar_bytes, do: @max_avatar_bytes

  @doc "Stores a new profile picture. `{:ok, user}` or `{:error, reason}`."
  def set_avatar(%User{} = user, image) when is_binary(image) do
    with :ok <- check_avatar(image),
         :ok <- profile_allowed(user) do
      now = DateTime.utc_now(:second)

      {:ok, user} =
        Repo.transaction(fn ->
          Repo.insert!(
            %Avatar{user_id: user.id, image: image, inserted_at: now, updated_at: now},
            on_conflict: [set: [image: image, updated_at: now]],
            conflict_target: :user_id
          )

          user
          |> change(avatar_version: next_picture_version(user.avatar_version))
          |> Repo.update!()
        end)

      announce(user)
      tell_who_shows(user)
      {:ok, user}
    end
  end

  def set_avatar(_user, _image), do: {:error, :invalid_image}

  # Seconds since then: small enough for the column for decades.
  @version_epoch 1_767_225_600

  @doc """
  A version number for a new picture, never one used before: apps keep a
  picture by its version for long, and a picture set after a removal must not
  bring the old one back (ADR 0159).
  """
  def next_picture_version(previous),
    do: max(System.os_time(:second) - @version_epoch, (previous || 0) + 1)

  @doc "Removes the profile picture."
  def remove_avatar(%User{} = user) do
    Repo.delete_all(from a in Avatar, where: a.user_id == ^user.id)
    user = user |> change(avatar_version: nil) |> Repo.update!()
    announce(user)
    tell_who_shows(user)
    {:ok, user}
  end

  @doc """
  The picture of `user_id` for `viewer`: `{:ok, image}`, or `{:error, :not_found}`
  when there is none or the viewer may not see it (never told apart).
  """
  def get_avatar(%User{id: viewer}, user_id) do
    with {:ok, id} <- Ecto.UUID.cast(user_id),
         true <- may_see?(viewer, id),
         %Avatar{image: image} <- Repo.get(Avatar, id) do
      {:ok, image}
    else
      _ -> {:error, :not_found}
    end
  end

  defp may_see?(viewer, viewer), do: true

  defp may_see?(viewer, id),
    do:
      Social.friends?(viewer, id) or Social.share_community?(viewer, id) or
        Social.share_conversation?(viewer, id)

  @doc "The picture, for the user's own data export (Base64), or nil."
  def avatar_export(%User{id: id}) do
    case Repo.get(Avatar, id) do
      %Avatar{image: image} -> %{format: "image/webp", base64: Base.encode64(image)}
      nil -> nil
    end
  end

  @doc false
  def check_avatar(image) when byte_size(image) > @max_avatar_bytes,
    do: {:error, :image_too_large}

  def check_avatar(image) do
    case Webp.dimensions(image) do
      {:ok, {w, h}} when w in @min_avatar_px..@avatar_px and h in @min_avatar_px..@avatar_px ->
        :ok

      {:ok, _} ->
        {:error, :invalid_image}

      {:error, _} ->
        {:error, :invalid_image}
    end
  end

  @doc """
  A new display name (ADR 0106). Others see it at once: the user's connections
  update their presence, and each of the user's communities is told the member
  changed, so its members list loads again. Messages carry the author's
  current name when they are loaded; those already on a screen change with
  `person_changed` (ADR 0215).
  """
  def set_display_name(%User{} = user, name) when is_binary(name) do
    changeset = User.display_name_changeset(user, %{display_name: name})

    with :ok <- profile_allowed(user),
         {:ok, user} <- changeset |> Repo.update() |> Accounts.tell_apps() do
      announce(user)
      tell_who_shows(user)

      for {community_id, role} <-
            Repo.all(
              from m in Membership, where: m.user_id == ^user.id, select: {m.community_id, m.role}
            ),
          do: Events.broadcast(community_id, "member_updated", %{user_id: user.id, role: role})

      {:ok, user}
    end
  end

  def set_display_name(_user, _name), do: {:error, {:invalid, "display_name"}}

  @doc """
  What the user says about themselves on their card (ADR 0160): up to
  #{@max_bio} characters on #{@max_bio_lines} lines, empty for none. Others
  load it when they open the card; the user's own apps hear of it.
  """
  def set_bio(%User{} = user, text) when is_binary(text) do
    text = text |> String.replace("\r\n", "\n") |> String.trim()

    changeset =
      user
      |> cast(%{bio: text}, [:bio])
      |> validate_length(:bio, max: @max_bio)
      |> validate_change(:bio, fn :bio, value ->
        cond do
          length(String.split(value, "\n")) > @max_bio_lines ->
            [bio: "has too many lines"]

          match?({:error, _}, Nosilence.Messaging.validate_text(value)) ->
            [bio: "contains characters that are not allowed"]

          true ->
            []
        end
      end)

    with :ok <- profile_allowed(user),
         {:ok, user} <- Repo.update(changeset) do
      Events.to_user(user.id, "profile_changed", own_fields(user))
      {:ok, user}
    end
  end

  def set_bio(_user, _text), do: {:error, {:invalid, "bio"}}

  @doc """
  What `user_id` says about themselves, and the ids of the communities both are
  in (ADR 0172); seen by those who see their picture.
  """
  def get_about(%User{id: viewer}, user_id) do
    with {:ok, id} <- Ecto.UUID.cast(user_id),
         true <- may_see?(viewer, id),
         %User{} = user <- Repo.get(User, id) do
      shared =
        Repo.all(
          from m in Membership,
            join: o in Membership,
            on: o.community_id == m.community_id and o.user_id == ^viewer,
            where: m.user_id == ^id,
            order_by: m.community_id,
            select: m.community_id
        )

      {:ok, %{bio: user.bio, communities: shared}}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc """
  The pattern and colour of the user's card and generated picture, as
  "pattern.colour" (ADR 0160), or nil for the ones their id gives.
  """
  def set_look(%User{} = user, look) when is_binary(look) or is_nil(look) do
    with true <- (is_nil(look) or known_look?(look)) || {:error, {:invalid, "look"}},
         :ok <- look_allowed(user) do
      user = user |> change(look: look) |> Repo.update!()
      announce(user)
      {:ok, user}
    end
  end

  def set_look(_user, _look), do: {:error, {:invalid, "look"}}

  defp known_look?(look) do
    case String.split(look, ".") do
      [pattern, colour] -> pattern in @patterns and colour in @colours
      _ -> false
    end
  end

  @doc "The account's language (ADR 0084): en, de, tr or ru."
  def set_locale(%User{} = user, locale) do
    user |> User.locale_changeset(%{locale: locale}) |> Repo.update() |> Accounts.tell_apps()
  end

  @doc """
  Sets the status: `"status"` (online, dnd, invisible), `"text"` (up to 60
  characters, empty for none) and `"expires_at"` (ISO time, when the text goes
  away; empty for never, at most 30 days ahead).
  """
  def set_status(%User{} = user, attrs) when is_map(attrs) do
    text = if is_binary(attrs["text"]), do: String.trim(attrs["text"]), else: attrs["text"]

    changeset =
      user
      |> cast(
        %{status: attrs["status"], status_text: text, status_expires_at: attrs["expires_at"]},
        [
          :status,
          :status_text,
          :status_expires_at
        ]
      )
      |> validate_required([:status])
      |> validate_inclusion(:status, @statuses)
      |> validate_length(:status_text, max: @max_status_text)
      |> validate_change(:status_text, fn :status_text, value ->
        case Nosilence.Messaging.validate_text(value) do
          {:ok, _} -> []
          {:error, _} -> [status_text: "contains characters that are not allowed"]
        end
      end)
      |> validate_change(:status_expires_at, fn :status_expires_at, at ->
        now = DateTime.utc_now()

        cond do
          DateTime.compare(at, now) != :gt ->
            [status_expires_at: "must be in the future"]

          DateTime.diff(at, now, :day) >= @max_status_days ->
            [status_expires_at: "is too far away"]

          true ->
            []
        end
      end)
      # No text, no end.
      |> then(fn cs ->
        if get_field(cs, :status_text) in [nil, ""],
          do: cs |> put_change(:status_text, nil) |> put_change(:status_expires_at, nil),
          else: cs
      end)

    with :ok <- profile_allowed(user),
         {:ok, user} <- Repo.update(changeset) do
      announce(user)
      {:ok, user}
    end
  end

  def set_status(_user, _attrs), do: {:error, {:invalid, "status"}}

  @doc "The status text, or nil once it has ended."
  def status_text(%User{status_text: nil}), do: nil
  def status_text(%User{status_expires_at: nil, status_text: text}), do: text

  def status_text(%User{status_expires_at: at, status_text: text}),
    do: if(DateTime.compare(at, DateTime.utc_now()) == :gt, do: text)

  @doc "The profile fields the gateway shows next to a user (presence)."
  def presence_fields(%User{} = user) do
    text = status_text(user)

    %{
      display_name: user.display_name,
      avatar: user.avatar_version,
      look: user.look,
      status: user.status,
      status_text: text,
      status_expires_at: text && user.status_expires_at
    }
  end

  @doc "Server-side topic of a user's profile changes (never sent to clients as is)."
  def topic(user_id), do: "profile:" <> user_id

  # The user's community connections update what others see (CommunityChannel,
  # through the server-only topic); the user's own apps get the public fields.
  defp announce(user) do
    fields = presence_fields(user)
    Phoenix.PubSub.broadcast(Nosilence.PubSub, topic(user.id), {:profile_changed, fields})
    Events.to_user(user.id, "profile_changed", own_fields(user))
  end

  # Everyone whose app may show the user's name or picture now: their friends,
  # who they have a conversation with, their communities and their own apps.
  # Each of them could ask for both already.
  defp tell_who_shows(user) do
    shown = %{user_id: user.id, display_name: user.display_name, avatar: user.avatar_version}

    for id <- Social.acquaintances(user.id),
        do: Events.to_user(id, "person_changed", shown)

    for id <- Repo.all(from m in Membership, where: m.user_id == ^user.id, select: m.community_id),
        do: Events.broadcast(id, "person_changed", shown)
  end

  # Only the user's own apps get what they wrote about themselves unasked.
  defp own_fields(user), do: user |> presence_fields() |> Map.put(:bio, user.bio)

  defp profile_allowed(user), do: allowed(:profile, user)
  # Trying patterns and colours on takes more changes than a name does.
  defp look_allowed(user), do: allowed(:profile_look, user)

  defp allowed(limit, user) do
    case Nosilence.RateLimit.hit(limit, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :profile, ms}
    end
  end
end
