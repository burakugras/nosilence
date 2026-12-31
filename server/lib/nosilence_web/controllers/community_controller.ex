# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.CommunityController do
  use NosilenceWeb, :controller

  alias Nosilence.{AutoModeration, Communities}
  alias Nosilence.Communities.Categories
  alias Nosilence.Voice
  alias NosilenceWeb.ChangesetJSON

  action_fallback NosilenceWeb.FallbackController

  import NosilenceWeb.RateLimited, only: [per_user: 2]

  # What every member's app hears of (ADR 0198).
  plug :per_user,
       :community_change
       when action in [
              :update,
              :set_welcome,
              :delete,
              :remove_member,
              :set_role,
              :disconnect_voice,
              :rename_channel,
              :slow_mode,
              :announcement,
              :word_filter,
              :delete_channel,
              :reorder_channels,
              :create_channel,
              :create_category,
              :rename_category,
              :delete_category,
              :set_layout
            ]

  def index(conn, _params) do
    user = conn.assigns.current_user
    communities = Communities.list_communities(user)
    channels = Communities.message_channels_of(Enum.map(communities, & &1.community.id))
    all_channels = channels |> Map.values() |> List.flatten()
    unread = Nosilence.Messaging.unread_counted(user, all_channels)
    mentions = Nosilence.Messaging.mentions_counted(user, all_channels)

    json(conn, %{
      communities:
        Enum.map(communities, fn %{community: c, role: role} ->
          # Unread messages from others in all its text channels, and those that
          # mention the user (the rail: a dot, and a red count; ADR 0018).
          ids = Map.get(channels, c.id, [])
          {total, unread_to} = together(ids, unread)
          {mentioned, mentions_to} = together(ids, mentions)

          %{
            id: c.id,
            name: c.name,
            color: c.color,
            picture: c.picture_version,
            role: role,
            unread: min(total, 100),
            unread_to: unread_to,
            mentions: min(mentioned, 100),
            mentions_to: mentions_to
          }
        end)
    })
  end

  # The counts of several channels as one, and the newest message in them.
  defp together(ids, counted) do
    counts = Enum.map(ids, &counted[&1])
    newest = for {_count, to} when to != nil <- counts, do: to
    {counts |> Enum.map(&elem(&1, 0)) |> Enum.sum(), Enum.max(newest, fn -> nil end)}
  end

  @doc """
  Every channel in the user's communities, with unread and mention counts:
  the quick switcher's places (ADR 0051).
  """
  def places(conn, _params) do
    user = conn.assigns.current_user
    communities = Communities.list_communities(user)
    channels = Communities.channels_of(Enum.map(communities, & &1.community.id))
    ids = Enum.map(channels, & &1.id)
    unread = Nosilence.Messaging.unread_counts(user, ids)
    mentions = Nosilence.Messaging.mention_counts(user, ids)

    json(conn, %{
      communities:
        Enum.map(
          communities,
          &%{
            id: &1.community.id,
            name: &1.community.name,
            color: &1.community.color,
            picture: &1.community.picture_version
          }
        ),
      channels:
        Enum.map(channels, fn ch ->
          %{
            id: ch.id,
            name: ch.name,
            kind: ch.kind,
            community_id: ch.community_id,
            unread: min(unread[ch.id] || 0, 100),
            mentions: min(mentions[ch.id] || 0, 100)
          }
        end)
    })
  end

  def create(conn, params) do
    case Communities.create_community(
           conn.assigns.current_user,
           Map.take(params, ["name", "template", "client_id"])
         ) do
      {:ok, community} ->
        conn
        |> put_status(:created)
        |> json(%{community: %{id: community.id, name: community.name}})

      # Also a changeset: the fallback words them all.
      error ->
        error
    end
  end

  def show(conn, %{"id" => id}) do
    with {:ok, %{community: c, categories: categories, channels: channels, membership: m}} <-
           Communities.get_community(conn.assigns.current_user, id) do
      ids = Enum.map(channels, & &1.id)
      unread = Nosilence.Messaging.unread_counted(conn.assigns.current_user, ids)
      mentions = Nosilence.Messaging.mentions_counted(conn.assigns.current_user, ids)

      json(conn, %{
        community: %{
          id: c.id,
          name: c.name,
          color: c.color,
          picture: c.picture_version,
          role: m.role,
          sound_effects: c.sound_effects,
          word_filter: AutoModeration.filter_json(c.word_filter, c.word_filter_version),
          # The welcome screen (ADR 0125), and whether this member went through it.
          welcome: c.welcome,
          rules: c.rules,
          onboarded: not is_nil(m.onboarded_at)
        },
        categories: Enum.map(categories, &%{id: &1.id, name: &1.name}),
        channels:
          Enum.map(channels, fn ch ->
            {unread, unread_to} = unread[ch.id]
            {mentions, mentions_to} = mentions[ch.id]

            Map.merge(channel_json(ch), %{
              unread: unread,
              unread_to: unread_to,
              mentions: mentions,
              mentions_to: mentions_to
            })
          end)
      })
    end
  end

  def update(conn, %{"id" => id} = params) do
    with {:ok, community} <-
           Communities.update_community(conn.assigns.current_user, id, params),
         do:
           json(conn, %{
             community: %{
               id: community.id,
               name: community.name,
               color: community.color,
               sound_effects: community.sound_effects
             }
           })
  end

  def set_welcome(conn, %{"id" => id} = params) do
    case Communities.set_welcome(conn.assigns.current_user, id, params) do
      {:ok, c} ->
        json(conn, %{welcome: c.welcome, rules: c.rules})

      {:error, %Ecto.Changeset{} = changeset} ->
        conn |> put_status(:unprocessable_entity) |> json(ChangesetJSON.errors(changeset))

      error ->
        error
    end
  end

  def finish_onboarding(conn, %{"id" => id} = params) do
    with :ok <-
           Communities.finish_onboarding(conn.assigns.current_user, id, params["muted"] || []),
         do: send_resp(conn, :no_content, "")
  end

  def delete(conn, %{"id" => id}) do
    with {:ok, %{voice_rooms: rooms}} <-
           Communities.delete_community(conn.assigns.current_user, id) do
      Voice.close_rooms(rooms)
      send_resp(conn, :no_content, "")
    end
  end

  def members(conn, %{"id" => id}) do
    with {:ok, members} <- Communities.list_members(conn.assigns.current_user, id) do
      json(conn, %{members: members})
    end
  end

  def remove_member(conn, %{"id" => id, "user_id" => user_id}) do
    with {:ok, %{voice_rooms: rooms}} <-
           Communities.remove_member(conn.assigns.current_user, id, user_id) do
      # Removed members lose voice at once, not only when their token expires.
      Voice.remove_from_rooms(rooms, user_id)
      send_resp(conn, :no_content, "")
    end
  end

  def leave(conn, %{"id" => id}) do
    with :ok <- Communities.leave_community(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def set_role(conn, %{"id" => id, "user_id" => user_id} = params) do
    with :ok <- Communities.set_role(conn.assigns.current_user, id, user_id, params["role"]),
         do: send_resp(conn, :no_content, "")
  end

  @doc "Disconnects someone from the community's voice channels (moderators and owner)."
  def disconnect_voice(conn, %{"id" => id, "user_id" => user_id}) do
    with {:ok, target} <-
           Communities.act_on(conn.assigns.current_user, id, user_id, :disconnect_voice) do
      rooms = Communities.voice_room_ids(target.community_id)
      Voice.remove_from_rooms(rooms, target.user_id)
      for room <- rooms, do: Nosilence.Voice.Watchdog.left(room, target.user_id)
      send_resp(conn, :no_content, "")
    end
  end

  def rename_channel(conn, %{"channel_id" => channel_id} = params) do
    case Communities.rename_channel(conn.assigns.current_user, channel_id, params["name"]) do
      {:ok, ch} ->
        json(conn, %{channel: channel_json(ch)})

      {:error, %Ecto.Changeset{} = cs} ->
        conn |> put_status(:unprocessable_entity) |> json(ChangesetJSON.errors(cs))

      error ->
        error
    end
  end

  # Automatic moderation (ADR 0053): moderators and the owner.

  def slow_mode(conn, %{"channel_id" => channel_id} = params) do
    with {:ok, ch} <-
           AutoModeration.set_slow_mode(conn.assigns.current_user, channel_id, params["seconds"]),
         do: json(conn, %{channel: channel_json(ch)})
  end

  # Announcement channels (ADR 0131): owner only.
  def announcement(conn, %{"channel_id" => channel_id} = params) do
    with {:ok, ch} <-
           Communities.set_announcement(conn.assigns.current_user, channel_id, params["on"]),
         do: json(conn, %{channel: channel_json(ch)})
  end

  # The owner's statistics (ADR 0132); `offset`: their UTC offset in minutes.
  def stats(conn, %{"id" => id} = params) do
    offset =
      case Integer.parse(params["offset"] || "0") do
        {n, ""} -> n
        _ -> nil
      end

    with {:ok, stats} <-
           Nosilence.CommunityStats.summary(conn.assigns.current_user, id, offset),
         do: json(conn, %{stats: stats})
  end

  def word_filter(conn, %{"id" => id} = params) do
    with {:ok, filter} <-
           AutoModeration.put_word_filter(conn.assigns.current_user, id, params),
         do: json(conn, %{word_filter: filter})
  end

  def delete_channel(conn, %{"channel_id" => channel_id}) do
    with {:ok, channel} <- Communities.delete_channel(conn.assigns.current_user, channel_id) do
      if channel.kind == "voice", do: Voice.close_rooms([channel.id])
      send_resp(conn, :no_content, "")
    end
  end

  def reorder_channels(conn, %{"id" => id} = params) do
    with :ok <- Communities.reorder_channels(conn.assigns.current_user, id, params["ids"]),
         do: send_resp(conn, :no_content, "")
  end

  def create_channel(conn, %{"id" => id} = params) do
    case Communities.create_channel(conn.assigns.current_user, id, params) do
      {:ok, channel} ->
        conn |> put_status(:created) |> json(%{channel: channel_json(channel)})

      {:error, %Ecto.Changeset{} = cs} ->
        conn |> put_status(:unprocessable_entity) |> json(ChangesetJSON.errors(cs))

      error ->
        error
    end
  end

  defp channel_json(ch),
    do: %{
      id: ch.id,
      name: ch.name,
      kind: ch.kind,
      capacity: ch.capacity,
      category_id: ch.category_id,
      slow_mode: ch.slow_mode,
      announcement: ch.announcement
    }

  # Categories and the channel list's order (ADR 0036). Owner only.

  def create_category(conn, %{"id" => id} = params) do
    case Categories.create(conn.assigns.current_user, id, params["name"], params) do
      {:ok, cat} ->
        conn |> put_status(:created) |> json(%{category: %{id: cat.id, name: cat.name}})

      {:error, %Ecto.Changeset{} = cs} ->
        conn |> put_status(:unprocessable_entity) |> json(ChangesetJSON.errors(cs))

      error ->
        error
    end
  end

  def rename_category(conn, %{"category_id" => id} = params) do
    case Categories.rename(conn.assigns.current_user, id, params["name"]) do
      {:ok, cat} ->
        json(conn, %{category: %{id: cat.id, name: cat.name}})

      {:error, %Ecto.Changeset{} = cs} ->
        conn |> put_status(:unprocessable_entity) |> json(ChangesetJSON.errors(cs))

      error ->
        error
    end
  end

  def delete_category(conn, %{"category_id" => id}) do
    with :ok <- Categories.delete(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def set_layout(conn, %{"id" => id} = params) do
    with :ok <-
           Categories.set_layout(
             conn.assigns.current_user,
             id,
             Map.take(params, ["categories", "channels"])
           ),
         do: send_resp(conn, :no_content, "")
  end
end
