# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityStats do
  @moduledoc """
  A community's statistics for its owner (ADR 0132): numbers only.

  The server cannot read messages, but it knows when and where they were
  written; it also notes when someone is in a voice channel and when someone
  joins or leaves (not who). From these: active members (wrote or talked),
  messages per day and per channel, minutes in voice per day and per hour
  of the day, and members coming and going, with the invites they came by.

  Days and hours are the owner's own: their app sends its UTC offset.
  Voice sessions and membership changes are deleted after 90 days.
  """
  import Ecto.Query

  alias Nosilence.{Communities, Repo}
  alias Nosilence.Accounts.User
  alias Nosilence.Communities.{Channel, Invite, Membership}
  alias Nosilence.CommunityStats.{MembershipChange, VoiceSession}
  alias Nosilence.Messaging.Message

  @days 30
  @keep_days 90
  # A session left open (the server stopped meanwhile) counts at most this long.
  @longest_hours 12

  ## Recording

  @doc "Notes that `user_id` is in a voice channel now. Returns the session's id."
  def voice_started(%Channel{} = channel, user_id) do
    Repo.insert!(%VoiceSession{
      community_id: channel.community_id,
      channel_id: channel.id,
      user_id: user_id,
      started_at: now()
    }).id
  end

  @doc "Notes that the session ended."
  def voice_ended(nil), do: :ok

  def voice_ended(session_id) do
    Repo.update_all(from(s in VoiceSession, where: s.id == ^session_id and is_nil(s.ended_at)),
      set: [ended_at: now()]
    )

    :ok
  end

  @doc "Notes that someone joined (by `invite_id`) or left."
  def member_joined(community_id, invite_id \\ nil), do: change(community_id, "joined", invite_id)
  def member_left(community_id), do: change(community_id, "left", nil)

  defp change(community_id, kind, invite_id) do
    Repo.insert!(%MembershipChange{
      community_id: community_id,
      kind: kind,
      invite_id: invite_id,
      inserted_at: now()
    })

    :ok
  end

  @doc "Deletes what is older than 90 days. Returns how many rows."
  def delete_old do
    before = DateTime.add(now(), -@keep_days, :day)
    {sessions, _} = Repo.delete_all(from(s in VoiceSession, where: s.started_at < ^before))
    {changes, _} = Repo.delete_all(from(c in MembershipChange, where: c.inserted_at < ^before))
    sessions + changes
  end

  ## Reading

  @doc """
  The last 30 days, for the owner. `offset` is the owner's UTC offset in
  minutes (their days and hours).
  """
  def summary(%User{} = user, community_id, offset \\ 0) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :view_stats),
         {:ok, offset} <- offset(offset) do
      {:ok, build(membership.community_id, offset)}
    end
  end

  defp offset(value) when is_integer(value) and value in -720..840, do: {:ok, value}
  defp offset(_), do: {:error, {:invalid, "offset"}}

  defp build(cid, offset) do
    local_now = DateTime.add(now(), offset, :minute)
    first = Date.add(DateTime.to_date(local_now), -(@days - 1))
    days = Date.range(first, DateTime.to_date(local_now)) |> Enum.to_list()
    since = DateTime.new!(first, ~T[00:00:00]) |> DateTime.add(-offset, :minute)

    messages = message_rows(cid, since, offset)
    voice = voice_rows(cid, since, offset)
    changes = change_rows(cid, since, offset)

    # Who did something on which day: wrote or talked.
    active =
      (Enum.map(messages.authors, &{&1.day, &1.user_id}) ++
         Enum.map(voice.people, &{&1.day, &1.user_id}))
      |> Enum.uniq()

    week = Date.add(DateTime.to_date(local_now), -6)
    by_day = &Map.new(&1, fn r -> {r.day, r.value} end)

    per_day = %{
      messages: by_day.(messages.days),
      voice: by_day.(voice.days),
      joined: by_day.(changes.joined),
      left: by_day.(changes.left),
      active: active |> Enum.frequencies_by(&elem(&1, 0))
    }

    %{
      days:
        Enum.map(days, fn d ->
          %{
            day: Date.to_iso8601(d),
            messages: Map.get(per_day.messages, d, 0),
            active: Map.get(per_day.active, d, 0),
            voice_minutes: round(Map.get(per_day.voice, d, 0)),
            joined: Map.get(per_day.joined, d, 0),
            left: Map.get(per_day.left, d, 0)
          }
        end),
      hours:
        Enum.map(0..23, fn h ->
          round(Enum.find_value(voice.hours, 0, &(&1.hour == h && &1.value)))
        end),
      active_7: active |> Enum.filter(&(Date.compare(elem(&1, 0), week) != :lt)) |> distinct(),
      active_30: distinct(active),
      members: Repo.aggregate(from(m in Membership, where: m.community_id == ^cid), :count),
      channels: messages.channels,
      invites: invite_rows(cid, since)
    }
  end

  defp distinct(pairs), do: pairs |> Enum.map(&elem(&1, 1)) |> Enum.uniq() |> length()

  defp message_rows(cid, since, offset) do
    base =
      from m in Message,
        join: c in Channel,
        on: c.id == m.channel_id,
        where: c.community_id == ^cid and m.inserted_at >= ^since

    days =
      from([m] in base,
        group_by: selected_as(:local_day),
        select: %{
          day:
            selected_as(
              fragment("(? + make_interval(mins => ?))::date", m.inserted_at, ^offset),
              :local_day
            ),
          value: count(m.id)
        }
      )
      |> Repo.all()

    authors =
      from([m] in base,
        where: not is_nil(m.author_id),
        distinct: true,
        select: %{
          day: fragment("(? + make_interval(mins => ?))::date", m.inserted_at, ^offset),
          user_id: m.author_id
        }
      )
      |> Repo.all()

    channels =
      from([m, c] in base,
        group_by: [c.id, c.name, c.kind],
        order_by: [desc: count(m.id), asc: c.name],
        limit: 5,
        select: %{id: c.id, name: c.name, kind: c.kind, messages: count(m.id)}
      )
      |> Repo.all()

    %{days: days, authors: authors, channels: channels}
  end

  # Each session split into the owner's hours, so time past midnight or over
  # several hours lands where it was spent.
  # Reviewed (ADR 0150): a constant query, every value a parameter.
  # sobelow_skip ["SQL.Query"]
  defp voice_rows(cid, since, offset) do
    sql = """
    WITH s AS (
      SELECT user_id,
             GREATEST(started_at, $3) + make_interval(mins => $2) AS a,
             LEAST(COALESCE(ended_at, now() AT TIME ZONE 'UTC'),
                   started_at + make_interval(hours => $4),
                   now() AT TIME ZONE 'UTC') + make_interval(mins => $2) AS b
      FROM voice_sessions
      WHERE community_id = $1
        AND COALESCE(ended_at, now() AT TIME ZONE 'UTC') > $3
    ), h AS (
      SELECT s.user_id, g AS hour,
             EXTRACT(EPOCH FROM LEAST(s.b, g + interval '1 hour') - GREATEST(s.a, g)) / 60 AS mins
      FROM s, generate_series(date_trunc('hour', s.a), s.b, interval '1 hour') AS g
      WHERE s.b > s.a
    )
    SELECT hour::date, EXTRACT(HOUR FROM hour)::int, user_id, SUM(mins)::float
    FROM h WHERE h.mins > 0
    GROUP BY 1, 2, 3
    """

    %{rows: rows} =
      Repo.query!(sql, [Ecto.UUID.dump!(cid), offset, DateTime.to_naive(since), @longest_hours])

    rows =
      Enum.map(rows, fn [day, hour, user, mins] -> {day, hour, Ecto.UUID.load!(user), mins} end)

    %{
      days: sum_by(rows, &elem(&1, 0)) |> Enum.map(fn {k, v} -> %{day: k, value: v} end),
      hours: sum_by(rows, &elem(&1, 1)) |> Enum.map(fn {k, v} -> %{hour: k, value: v} end),
      people: rows |> Enum.map(&%{day: elem(&1, 0), user_id: elem(&1, 2)}) |> Enum.uniq()
    }
  end

  defp sum_by(rows, key),
    do: rows |> Enum.group_by(key, &elem(&1, 3)) |> Enum.map(fn {k, v} -> {k, Enum.sum(v)} end)

  defp change_rows(cid, since, offset) do
    rows =
      from(c in MembershipChange,
        where: c.community_id == ^cid and c.inserted_at >= ^since,
        group_by: [selected_as(:local_day), c.kind],
        select: %{
          day:
            selected_as(
              fragment("(? + make_interval(mins => ?))::date", c.inserted_at, ^offset),
              :local_day
            ),
          kind: c.kind,
          value: count(c.id)
        }
      )
      |> Repo.all()

    %{
      joined: Enum.filter(rows, &(&1.kind == "joined")),
      left: Enum.filter(rows, &(&1.kind == "left"))
    }
  end

  # The invites people came by, most first: who made each and whether it
  # still works.
  defp invite_rows(cid, since) do
    from(c in MembershipChange,
      join: i in Invite,
      on: i.id == c.invite_id,
      left_join: u in assoc(i, :created_by),
      where: c.community_id == ^cid and c.kind == "joined" and c.inserted_at >= ^since,
      group_by: [i.id, u.display_name],
      order_by: [desc: count(c.id), desc: i.inserted_at],
      limit: 5,
      select: %{
        id: i.id,
        created_by: u.display_name,
        created_at: i.inserted_at,
        active:
          is_nil(i.revoked_at) and (is_nil(i.expires_at) or i.expires_at > ^now()) and
            (is_nil(i.max_uses) or i.uses < i.max_uses),
        joined: count(c.id)
      }
    )
    |> Repo.all()
  end

  defp now, do: DateTime.utc_now() |> DateTime.truncate(:second)
end
