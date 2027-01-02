# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ScheduledEvents do
  @moduledoc """
  Scheduled events (ADR 0045): a community's gatherings, in one of its voice
  channels or somewhere else (a short free text). An event may repeat
  (ADR 0066): one row per series, moved to its next time when a time ends;
  those interested stay interested.

  Moderators and the owner create, edit, start, end and delete them; every
  member sees them and may say they are interested. An event starts by itself
  at its time (or earlier, when started by hand) and ends at its end time, or
  three hours after it started when it has none. When it starts, those
  interested are told on their own topic. Titles and descriptions are stored
  as written, like channel names, so the server can say what starts.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.{Channel, Community, Membership}
  alias Nosilence.{Events, Repo}
  alias Nosilence.ScheduledEvents.Repeat

  @default_length 3 * 3600
  @max_length 24 * 3600
  @max_ahead 366 * 86_400
  @max_open 50
  @keep_ended 7 * 86_400
  @upcoming_days 7

  defmodule Event do
    @moduledoc false
    use Ecto.Schema
    import Ecto.Changeset

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id

    schema "community_events" do
      field :community_id, :binary_id
      belongs_to :creator, Nosilence.Accounts.User
      field :client_id, :binary_id
      field :title, :string
      field :description, :string
      field :channel_id, :binary_id
      field :location, :string
      field :starts_at, :utc_datetime
      field :ends_at, :utc_datetime
      field :started_at, :utc_datetime
      field :ended_at, :utc_datetime
      field :start_notified_at, :utc_datetime
      field :repeat, :string
      field :time_zone, :string
      field :series_start, :utc_datetime
      field :repeat_until, :date
      timestamps(type: :utc_datetime_usec)
    end

    @fields [
      :title,
      :description,
      :channel_id,
      :location,
      :starts_at,
      :ends_at,
      :repeat,
      :time_zone,
      :repeat_until
    ]

    def changeset(event, params) do
      event
      |> cast(trimmed(params), @fields)
      |> validate_required([:title, :starts_at])
      |> Nosilence.Words.validate(:title, max: 100)
      |> Nosilence.Words.validate(:description, max: 1000)
      |> Nosilence.Words.validate(:location, max: 100)
      |> validate_inclusion(:repeat, Repeat.rules())
      |> validate_repeat()
    end

    # A repeating event names its time zone; its last day is not before its first.
    defp validate_repeat(cs) do
      repeat = get_field(cs, :repeat)
      zone = get_field(cs, :time_zone)
      until = get_field(cs, :repeat_until)
      starts = get_field(cs, :starts_at)

      cond do
        is_nil(repeat) ->
          cs |> put_change(:time_zone, nil) |> put_change(:repeat_until, nil)

        not Repeat.valid_zone?(zone) ->
          add_error(cs, :time_zone, "is not a known time zone")

        until && starts &&
            Date.compare(until, DateTime.to_date(DateTime.shift_zone!(starts, zone))) == :lt ->
          add_error(cs, :repeat_until, "must be on or after the first day")

        true ->
          cs
      end
    end

    defp trimmed(params) when is_map(params) do
      Map.new(params, fn
        {k, v} when k in ["title", "description", "location"] and is_binary(v) ->
          {k, String.trim(v)}

        pair ->
          pair
      end)
    end

    defp trimmed(_), do: %{}
  end

  defmodule Interest do
    @moduledoc false
    use Ecto.Schema

    @primary_key false
    @foreign_key_type :binary_id

    schema "community_event_interests" do
      field :event_id, :binary_id, primary_key: true
      field :user_id, :binary_id, primary_key: true
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  def max_open, do: @max_open

  @doc "The community's events that have not ended, soonest first."
  def list(%User{} = user, community_id) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :view) do
      now = now()

      events =
        from(e in Event,
          where: e.community_id == ^membership.community_id and is_nil(e.ended_at),
          order_by: [asc: e.starts_at],
          preload: [:creator]
        )
        |> Repo.all()
        |> Enum.reject(&(status(&1, now) == "ended"))

      interested = interested(Enum.map(events, & &1.id), membership.community_id)
      {:ok, Enum.map(events, &view(&1, Map.get(interested, &1.id, []), now))}
    end
  end

  @doc """
  For the home page: across the user's communities, the events on now and those
  starting within a week, and further ones the user is interested in. Live
  first, then soonest; at most `limit`. Each carries its community's and its
  voice channel's names.
  """
  def upcoming(%User{id: user_id}, limit \\ 10, now \\ now()) do
    soon = DateTime.add(now, @upcoming_days * 86_400, :second)

    mine =
      from(i in Interest, where: i.user_id == ^user_id and i.event_id == parent_as(:e).id)

    rows =
      from(e in Event,
        as: :e,
        join: m in Membership,
        on: m.community_id == e.community_id and m.user_id == ^user_id,
        join: c in Community,
        on: c.id == e.community_id,
        left_join: ch in Channel,
        on: ch.id == e.channel_id,
        where: is_nil(e.ended_at),
        where: not is_nil(e.started_at) or e.starts_at <= ^soon or exists(subquery(mine)),
        order_by: [asc: e.starts_at],
        preload: [:creator],
        select: {e, c.name, ch.name}
      )
      |> Repo.all()
      |> Enum.map(fn {e, community, channel} -> {e, community, channel, status(e, now)} end)
      |> Enum.reject(fn {_, _, _, status} -> status == "ended" end)
      |> Enum.sort_by(fn {e, _, _, status} ->
        {if(status == "live", do: 0, else: 1), DateTime.to_unix(e.starts_at)}
      end)
      |> Enum.take(limit)

    interested =
      rows
      |> Enum.group_by(fn {e, _, _, _} -> e.community_id end, fn {e, _, _, _} -> e.id end)
      |> Enum.reduce(%{}, fn {cid, ids}, acc -> Map.merge(acc, interested(ids, cid)) end)

    Enum.map(rows, fn {e, community, channel, _} ->
      e
      |> view(Map.get(interested, e.id, []), now)
      |> Map.merge(%{
        community_id: e.community_id,
        community_name: community,
        channel_name: channel
      })
    end)
  end

  @doc "A new event (moderators and the owner)."
  def create(%User{} = user, community_id, params) do
    with {:ok, membership} <- Communities.authorize(user, community_id, :manage_events) do
      Nosilence.Once.run(params, &made_before(user, membership.community_id, &1), fn number ->
        make(user, membership.community_id, number, params)
      end)
    end
  end

  defp make(user, community_id, number, params) do
    now = now()
    event = %Event{community_id: community_id, creator_id: user.id, client_id: number}

    made =
      Communities.in_turn(community_id, fn ->
        with :ok <- below_limit(community_id),
             do: event |> changeset(params, now) |> Repo.insert()
      end)

    with {:ok, event} <- made do
      changed(event.community_id)
      {:ok, view(Repo.preload(event, :creator), [], now)}
    end
  end

  defp made_before(user, community_id, number) do
    mine = [client_id: number, community_id: community_id, creator_id: user.id]

    with %Event{} = event <- Repo.get_by(Event, mine),
         do: {:ok, view(Repo.preload(event, :creator), interested_in(event), now())}
  end

  @doc "Changes an event that has not ended. A started one keeps its start."
  def update(%User{} = user, id, params),
    do: in_turn(id, fn id -> update_now(user, id, params) end)

  defp update_now(user, id, params) do
    with {:ok, event} <- fetch(user, id, :manage_events),
         :ok <- not_ended(event) do
      now = now()
      params = if status(event, now) == "live", do: Map.delete(params, "starts_at"), else: params

      with {:ok, event} <- event |> changeset(params, now) |> Repo.update() do
        changed(event.community_id)
        {:ok, view(Repo.preload(event, :creator), interested_in(event), now)}
      end
    end
  end

  @doc """
  Starts a scheduled event now; those interested are told. `time` is as for
  `finish/3`.
  """
  def start(%User{} = user, id, time \\ nil) do
    on_time(user, id, time, fn event, now ->
      if status(event, now) == "scheduled" do
        event = event |> Ecto.Changeset.change(started_at: now) |> Repo.update!()
        announce(event, now)
      end

      :ok
    end)
  end

  @doc """
  Ends an event now; a repeating one moves to its next time. `time` is the
  `starts_at` the user saw: when two end the same one, the second finds it
  moved on and leaves its next time alone (ADR 0204).
  """
  def finish(%User{} = user, id, time \\ nil) do
    on_time(user, id, time, fn event, now ->
      move_on(event, now, now)
      changed(event.community_id)
      :ok
    end)
  end

  @doc """
  Skips a repeating event's next time (not one that is on): it moves to the
  one after. `time` is as for `finish/3`.
  """
  def skip(%User{} = user, id, time \\ nil) do
    on_time(user, id, time, fn event, now ->
      cond do
        is_nil(event.repeat) -> {:error, {:invalid, "repeat"}}
        status(event, now) == "live" -> {:error, :event_live}
        is_nil(following(event)) -> {:error, :last_time}
        true -> skip_now(event, now)
      end
    end)
  end

  # `fun` with the event, when its time is still the one meant; `:ok` when it
  # has moved on since.
  defp on_time(user, id, time, fun) do
    with {:ok, time} <- meant(time) do
      in_turn(id, fn id ->
        with {:ok, event} <- fetch(user, id, :manage_events),
             :ok <- not_ended(event) do
          if is_nil(time) or DateTime.compare(time, event.starts_at) == :eq,
            do: fun.(event, now()),
            else: :ok
        end
      end)
    end
  end

  defp meant(nil), do: {:ok, nil}

  defp meant(time) when is_binary(time) do
    case DateTime.from_iso8601(time) do
      {:ok, at, _} -> {:ok, at}
      _ -> {:error, {:invalid, "starts_at"}}
    end
  end

  defp meant(_), do: {:error, {:invalid, "starts_at"}}

  # One change of an event at a time (ADR 0189), told once it is saved (0195).
  defp in_turn(id, fun) do
    case Ecto.UUID.cast(id) do
      {:ok, id} ->
        {:ok, result} = Repo.settled(fn -> Repo.in_turn(Event, id, fn -> fun.(id) end) end)
        result

      :error ->
        {:error, :not_found}
    end
  end

  # For the clock's own changes: the event as it is now, not as it was listed.
  defp again(id, fun) do
    in_turn(id, fn id ->
      case Repo.get(Event, id) do
        %Event{ended_at: nil} = event -> fun.(event)
        _ -> :ok
      end
    end)
  end

  defp skip_now(event, now) do
    move_on(event, now, now)
    changed(event.community_id)
    :ok
  end

  # The time after a repeating event's current one, within its series; nil when none.
  defp following(e),
    do: Repeat.next(e.repeat, e.time_zone, e.series_start, e.starts_at, e.repeat_until)

  # A time ended (or was skipped): a repeating event moves to its next time
  # (keeping its length and those interested); otherwise, or after its last
  # day, it ends (`ended_at`).
  defp move_on(event, ended_at, now) do
    next =
      event.repeat &&
        Repeat.next(
          event.repeat,
          event.time_zone,
          event.series_start,
          Enum.max([event.starts_at, now], DateTime),
          event.repeat_until
        )

    if next do
      length = event.ends_at && DateTime.diff(event.ends_at, event.starts_at)

      event
      |> Ecto.Changeset.change(
        starts_at: next,
        ends_at: length && DateTime.add(next, length, :second),
        started_at: nil,
        ended_at: nil,
        start_notified_at: nil
      )
      |> Repo.update!()
    else
      event |> Ecto.Changeset.change(ended_at: ended_at) |> Repo.update!()
    end
  end

  def delete(%User{} = user, id) do
    with {:ok, event} <- fetch(user, id, :manage_events),
         :ok <- Repo.remove(event) do
      changed(event.community_id)
      :ok
    end
  end

  @doc "The user is interested in an event (or not any more)."
  def set_interest(%User{} = user, id, interested?) when is_boolean(interested?) do
    with {:ok, event} <- fetch(user, id, :view),
         :ok <- not_ended(event) do
      if interested?,
        do:
          Repo.insert!(%Interest{event_id: event.id, user_id: user.id},
            on_conflict: :nothing,
            conflict_target: [:event_id, :user_id]
          ),
        else:
          Repo.delete_all(
            from(i in Interest, where: i.event_id == ^event.id and i.user_id == ^user.id)
          )

      changed(event.community_id)
      :ok
    end
  end

  def set_interest(_user, _id, _), do: {:error, {:invalid, "interested"}}

  @doc """
  Every half minute (`Nosilence.ScheduledEvents.Worker`): events whose time
  came start (those interested are told), events past their end end, and
  those ended a week ago go.
  """
  def tick(now \\ now()) do
    from(e in Event,
      where:
        is_nil(e.ended_at) and is_nil(e.start_notified_at) and
          (not is_nil(e.started_at) or e.starts_at <= ^now)
    )
    |> Repo.all()
    |> Nosilence.Steady.each("An event's start", fn %{id: id} ->
      again(id, fn event ->
        case status(event, now) do
          "live" -> announce(event, now)
          "ended" -> mark_announced(event, now)
          # Moved to a later time a moment ago.
          "scheduled" -> :ok
        end
      end)
    end)

    from(e in Event,
      where: is_nil(e.ended_at) and (not is_nil(e.started_at) or e.starts_at <= ^now)
    )
    |> Repo.all()
    |> Enum.filter(&(status(&1, now) == "ended"))
    |> Nosilence.Steady.each("An event's end", fn %{id: id} ->
      again(id, fn event ->
        if status(event, now) == "ended" do
          move_on(event, end_of(event), now)
          changed(event.community_id)
        end
      end)
    end)

    old = DateTime.add(now, -@keep_ended, :second)
    Repo.delete_all(from(e in Event, where: e.ended_at < ^old))
    :ok
  end

  @doc "`scheduled`, `live` or `ended` at `now`."
  def status(%Event{} = e, now) do
    cond do
      e.ended_at -> "ended"
      DateTime.compare(now, end_of(e)) != :lt -> "ended"
      e.started_at || DateTime.compare(now, e.starts_at) != :lt -> "live"
      true -> "scheduled"
    end
  end

  defp start_of(e), do: e.started_at || e.starts_at

  defp end_of(e),
    do: e.ended_at || e.ends_at || DateTime.add(start_of(e), @default_length, :second)

  # Told once: a second tick or a start by hand does not tell again.
  defp announce(event, now) do
    if mark_announced(event, now) do
      community = Repo.get!(Community, event.community_id)

      for user_id <- interested_in(event) do
        Events.to_user(user_id, "event_started", %{
          event_id: event.id,
          community_id: event.community_id,
          community_name: community.name,
          title: event.title,
          channel_id: event.channel_id
        })
      end
    end

    changed(event.community_id)
  end

  defp mark_announced(event, now) do
    {count, _} =
      from(e in Event, where: e.id == ^event.id and is_nil(e.start_notified_at))
      |> Repo.update_all(set: [start_notified_at: now])

    count == 1
  end

  defp changeset(event, params, now) do
    event
    |> Event.changeset(params)
    |> validate_place()
    |> validate_times(now)
    |> follow_series()
  end

  # A new first time (or a new rule) starts the series again from the event's time.
  defp follow_series(cs) do
    cond do
      not cs.valid? or is_nil(Ecto.Changeset.get_field(cs, :repeat)) ->
        Ecto.Changeset.put_change(cs, :series_start, nil)

      Ecto.Changeset.get_change(cs, :starts_at) || Ecto.Changeset.get_change(cs, :repeat) ||
        Ecto.Changeset.get_change(cs, :time_zone) ||
          is_nil(Ecto.Changeset.get_field(cs, :series_start)) ->
        Ecto.Changeset.put_change(cs, :series_start, Ecto.Changeset.get_field(cs, :starts_at))

      true ->
        cs
    end
  end

  # A voice channel of the same community, or a place written out; not both.
  defp validate_place(cs) do
    channel_id = Ecto.Changeset.get_field(cs, :channel_id)
    location = Ecto.Changeset.get_field(cs, :location)
    community_id = Ecto.Changeset.get_field(cs, :community_id)

    cond do
      is_nil(channel_id) and is_nil(location) ->
        Ecto.Changeset.add_error(cs, :location, "choose a voice channel or write a place")

      channel_id && location ->
        Ecto.Changeset.add_error(cs, :location, "choose a voice channel or a place, not both")

      channel_id ->
        case Repo.get(Channel, channel_id) do
          %Channel{kind: "voice", community_id: ^community_id} -> cs
          _ -> Ecto.Changeset.add_error(cs, :channel_id, "is not a voice channel here")
        end

      true ->
        cs
    end
  end

  # A new start is in the future (a minute of clock difference allowed) and
  # within a year; an end comes after the start, within a day, not past.
  defp validate_times(cs, now) do
    starts = Ecto.Changeset.get_field(cs, :starts_at)
    ends = Ecto.Changeset.get_field(cs, :ends_at)

    cs =
      if Ecto.Changeset.get_change(cs, :starts_at) &&
           (DateTime.diff(starts, now) < -60 or DateTime.diff(starts, now) > @max_ahead),
         do: Ecto.Changeset.add_error(cs, :starts_at, "must be in the next year"),
         else: cs

    cond do
      is_nil(ends) or is_nil(starts) ->
        cs

      DateTime.compare(ends, starts) != :gt or DateTime.diff(ends, starts) > @max_length ->
        Ecto.Changeset.add_error(cs, :ends_at, "must be after the start, within a day")

      Ecto.Changeset.get_change(cs, :ends_at) && DateTime.compare(ends, now) != :gt ->
        Ecto.Changeset.add_error(cs, :ends_at, "must be in the future")

      true ->
        cs
    end
  end

  defp below_limit(community_id) do
    count =
      Repo.aggregate(
        from(e in Event, where: e.community_id == ^community_id and is_nil(e.ended_at)),
        :count
      )

    if count < @max_open, do: :ok, else: {:error, :too_many_events}
  end

  defp not_ended(event),
    do: if(status(event, now()) == "ended", do: {:error, :event_ended}, else: :ok)

  defp fetch(user, id, action) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         %Event{} = event <- Repo.get(Event, id),
         {:ok, _membership} <- Communities.authorize(user, event.community_id, action) do
      {:ok, event}
    else
      {:error, :forbidden} -> {:error, :forbidden}
      _ -> {:error, :not_found}
    end
  end

  # Interested members (those who left are not counted), in the order they said so.
  defp interested(event_ids, community_id) do
    from(i in Interest,
      join: m in Membership,
      on: m.user_id == i.user_id and m.community_id == ^community_id,
      where: i.event_id in ^event_ids,
      order_by: [asc: i.inserted_at],
      select: {i.event_id, i.user_id}
    )
    |> Repo.all()
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  defp interested_in(event),
    do: Map.get(interested([event.id], event.community_id), event.id, [])

  defp view(event, interested, now) do
    %{
      id: event.id,
      title: event.title,
      description: event.description,
      channel_id: event.channel_id,
      location: event.location,
      starts_at: event.starts_at,
      ends_at: event.ends_at,
      end_at: end_of(event),
      status: status(event, now),
      creator: event.creator && %{id: event.creator.id, display_name: event.creator.display_name},
      interested: interested,
      repeat: event.repeat,
      time_zone: event.time_zone,
      repeat_until: event.repeat_until,
      series_start: event.series_start
    }
  end

  @doc "The events the user created and those they are interested in, for the data export."
  def for_export(%User{id: id}) do
    created =
      from(e in Event,
        where: e.creator_id == ^id,
        select: %{
          id: e.id,
          community_id: e.community_id,
          title: e.title,
          description: e.description,
          location: e.location,
          starts_at: e.starts_at,
          ends_at: e.ends_at,
          repeat: e.repeat,
          time_zone: e.time_zone,
          repeat_until: e.repeat_until
        }
      )
      |> Repo.all()

    interested =
      from(i in Interest, where: i.user_id == ^id, select: %{event_id: i.event_id})
      |> Repo.all()

    %{created: created, interested: interested}
  end

  # The community's open pages hear it, and every member's own topic too:
  # Home (ADR 0056) lists the events of all their communities.
  defp changed(community_id) do
    Events.broadcast(community_id, "events_changed", %{})

    from(m in Membership, where: m.community_id == ^community_id, select: m.user_id)
    |> Repo.all()
    |> Enum.each(&Events.to_user(&1, "events_changed", %{community_id: community_id}))
  end

  defp now, do: DateTime.utc_now(:second)

  defmodule Worker do
    @moduledoc "Runs `Nosilence.ScheduledEvents.tick/0` every half minute (ADR 0045)."
    use GenServer

    def start_link(_opts), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

    @impl true
    def init(nil) do
      if config(:enabled, true), do: schedule()
      {:ok, nil}
    end

    @impl true
    def handle_info(:tick, state) do
      Nosilence.Steady.run("ScheduledEvents", &Nosilence.ScheduledEvents.tick/0)
      schedule()
      {:noreply, state}
    end

    defp schedule, do: Process.send_after(self(), :tick, config(:interval_ms, 30_000))

    defp config(name, default),
      do: Application.get_env(:nosilence, __MODULE__, []) |> Keyword.get(name, default)
  end
end
