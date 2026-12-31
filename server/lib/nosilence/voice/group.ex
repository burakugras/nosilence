# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Voice.Group do
  @moduledoc """
  Orders MLS group changes for one voice channel (the MLS "delivery service").

  The server never sees keys: key packages, commits and Welcome messages are
  opaque bytes created on devices. What the server does decide is the order:

    * Changes (someone joins or leaves) are handled one at a time. For each, one
      member still in the group is asked to make the commit (the committer).
    * A commit is accepted only for the current epoch, so two commits can never
      split the group. Accepted commits go to every other member; a new member
      gets its Welcome.
    * Someone who disconnects is removed by a remaining member, so the key
      changes whoever leaves and however (ADR 0007).
    * Someone whose key package the members refuse starts over alone; the
      others' call goes on (ADR 0185).
    * Before the next change, each member says whether the commit was good
      (ADR 0186). If more say no than yes, it is taken back and who made it
      starts over; else those who say no do.

  One process per voice channel with anyone connected; it stops when the
  channel is empty. Sessions (gateway channel processes) are monitored.
  """
  use GenServer, restart: :temporary

  # Refused this often in this time, a person has to wait to try again.
  @max_refused 3
  @refused_ms 60_000

  defstruct [
    :channel_id,
    :group_id,
    :epoch,
    # Account ids in the MLS group, in join order (as the server last accepted).
    members: [],
    # user_id => %{pid, key_package}
    sessions: %{},
    queue: [],
    # nil | %{change, committer, timer, ref, tried, refused}
    in_flight: nil,
    # user_id => when they were sent away to start over (ms, monotonic)
    refused: %{},
    # nil | what was committed last, until the members have answered:
    # %{epoch, change, committer, members, waiting, good, bad, timer, ref}
    settling: nil,
    # user_id => commits of theirs that failed: they are asked last
    doubts: %{}
  ]

  ## Client API (called from the gateway)

  @doc """
  Registers a device that wants to join the channel's group. Returns
  `{:create, group_id}` when it should start the group alone, or
  `{:wait, group_id}` when a member will add it, `{:error, :refused}` when the
  members refused it too often just now.
  """
  def join(channel_id, user_id, pid, key_package) do
    GenServer.call(ensure_started(channel_id), {:join, user_id, pid, key_package})
  end

  @doc """
  Watches the process that orders the channel's changes: a monitor, or nil when
  it is not running. If it dies, nobody is left to change the key when someone
  leaves, and the next to come would be alone in a group of their own, so its
  sessions start over (ADR 0201).
  """
  def monitor(channel_id) do
    with pid when is_pid(pid) <- whereis(channel_id), do: Process.monitor(pid)
  end

  @doc "True if `user_id` has a live MLS session (device) in the channel's group."
  def has_session?(channel_id, user_id) do
    case whereis(channel_id) do
      nil -> false
      group -> GenServer.call(group, {:has_session?, user_id})
    end
  catch
    :exit, _ -> false
  end

  @doc "A commit for `epoch` from the committer; `:ok` or `{:error, :stale}`."
  def commit(channel_id, user_id, pid, epoch, commit, welcome) do
    case whereis(channel_id) do
      nil -> {:error, :stale}
      group -> GenServer.call(group, {:commit, user_id, pid, epoch, commit, welcome})
    end
  end

  @doc """
  The committer cannot make the change it was asked for: the key package is
  broken, or not that person's. Another member is asked; when none can, the one
  who wants to join starts over, not everybody (ADR 0185).
  """
  def refuse(channel_id, user_id, pid, epoch) do
    case whereis(channel_id) do
      nil -> :ok
      group -> GenServer.cast(group, {:refuse, user_id, pid, epoch})
    end
  end

  @doc """
  Whether the commit for `epoch` was good on this device: it could be applied
  and did what was announced (for who was added: the Welcome let them in).
  """
  def applied(channel_id, user_id, pid, epoch, ok?) do
    case whereis(channel_id) do
      nil -> :ok
      group -> GenServer.cast(group, {:applied, user_id, pid, epoch, ok?})
    end
  end

  @doc false
  # For tests: the group's state, or nil when it is not running.
  def state(channel_id) do
    case whereis(channel_id) do
      nil -> nil
      pid -> :sys.get_state(pid)
    end
  catch
    :exit, _ -> nil
  end

  defp ensure_started(channel_id) do
    case DynamicSupervisor.start_child(Nosilence.Voice.GroupSupervisor, {__MODULE__, channel_id}) do
      {:ok, pid} -> pid
      {:error, {:already_started, pid}} -> pid
    end
  end

  defp whereis(channel_id) do
    case Registry.lookup(Nosilence.Voice.GroupRegistry, channel_id) do
      [{pid, _}] -> pid
      [] -> nil
    end
  end

  def start_link(channel_id) do
    GenServer.start_link(__MODULE__, channel_id,
      name: {:via, Registry, {Nosilence.Voice.GroupRegistry, channel_id}}
    )
  end

  ## Server

  @impl true
  def init(channel_id), do: {:ok, %__MODULE__{channel_id: channel_id}}

  @impl true
  def handle_call({:join, user_id, pid, key_package}, from, state) do
    if refused_too_often?(state, user_id),
      do: {:reply, {:error, :refused}, state},
      else: do_join({user_id, pid, key_package}, from, state)
  end

  def handle_call({:has_session?, user_id}, _from, state),
    do: {:reply, Map.has_key?(state.sessions, user_id), state}

  def handle_call({:commit, user_id, pid, epoch, commit, welcome}, _from, state) do
    with %{change: change, committer: ^user_id, timer: timer} <- state.in_flight,
         %{pid: ^pid} <- state.sessions[user_id],
         ^epoch <- state.epoch,
         :ok <- check_welcome(change, welcome) do
      Process.cancel_timer(timer)
      {:reply, :ok, state |> accept(change, user_id, commit, welcome) |> dispatch()}
    else
      _ -> {:reply, {:error, :stale}, state}
    end
  end

  @impl true
  def handle_cast({:refuse, user_id, pid, epoch}, state) do
    with %{change: {:add, _}, committer: ^user_id, timer: timer} = flight <- state.in_flight,
         %{pid: ^pid} <- state.sessions[user_id],
         ^epoch <- state.epoch do
      Process.cancel_timer(timer)
      ask_another(state, %{flight | refused: true})
    else
      _ -> {:noreply, state}
    end
  end

  def handle_cast({:applied, user_id, pid, epoch, ok?}, state) do
    with %{epoch: ^epoch, waiting: waiting} = s <- state.settling,
         true <- MapSet.member?(waiting, user_id),
         %{pid: ^pid} <- state.sessions[user_id] do
      s = %{s | waiting: MapSet.delete(waiting, user_id)}
      s = if ok?, do: %{s | good: [user_id | s.good]}, else: %{s | bad: [user_id | s.bad]}
      settle(%{state | settling: s})
    else
      _ -> {:noreply, state}
    end
  end

  defp do_join({user_id, pid, key_package}, _from, state) do
    state = supersede(state, user_id)
    Process.monitor(pid)
    state = put_in(state.sessions[user_id], %{pid: pid, key_package: key_package})

    if state.group_id && Enum.any?(state.members, &live_member?(state, &1, user_id)) do
      state = enqueue(state, {:add, user_id})
      {:reply, {:wait, state.group_id}, dispatch(state)}
    else
      state = restart_group(state, user_id)
      {:reply, {:create, state.group_id}, dispatch(state)}
    end
  end

  @impl true
  def handle_info({:DOWN, _ref, :process, pid, _reason}, state) do
    case Enum.find(state.sessions, fn {_, s} -> s.pid == pid end) do
      {user_id, _} -> state |> leave(user_id) |> continue()
      nil -> {:noreply, state}
    end
  end

  def handle_info({:commit_timeout, ref}, %{in_flight: %{ref: ref} = flight} = state),
    do: ask_another(state, flight)

  def handle_info({:commit_timeout, _stale}, state), do: {:noreply, state}

  # Who has not answered by now does not count.
  def handle_info({:settle_timeout, ref}, %{settling: %{ref: ref} = s} = state),
    do: settle(%{state | settling: %{s | waiting: MapSet.new()}})

  def handle_info({:settle_timeout, _stale}, state), do: {:noreply, state}

  ## Changes

  # The committer did not answer, or refused: ask the next member. With nobody
  # left to ask, the one refused starts over; if nobody answered, everyone does.
  defp ask_another(state, %{change: change, refused: refused} = flight) do
    tried = [flight.committer | flight.tried]
    asked_again = %{state | in_flight: nil, queue: [change | state.queue]}

    cond do
      committer(asked_again, change, tried) ->
        {:noreply, dispatch(asked_again, tried, refused)}

      refused ->
        {:add, user_id} = change
        {:noreply, state |> Map.put(:in_flight, nil) |> turn_away(user_id) |> dispatch()}

      true ->
        asked_again |> reset() |> continue()
    end
  end

  # They start over with fresh keys; a member's old leaf is taken out.
  defp turn_away(state, user_id) do
    notify(state, user_id, "reset", %{})
    now = System.monotonic_time(:millisecond)
    times = [now | recent(state, user_id, now)]
    leave(%{state | refused: Map.put(state.refused, user_id, times)}, user_id)
  end

  ## Settling a commit (ADR 0186)

  defp settle(%{settling: s} = state) do
    if MapSet.size(s.waiting) > 0 do
      {:noreply, state}
    else
      Process.cancel_timer(s.timer)
      %{state | settling: nil} |> judge(s) |> continue()
    end
  end

  # The newcomer judges only their own Welcome: one of a group that is not the
  # members' is the committer's doing, or their own.
  defp judge(state, %{change: change} = s) do
    newcomer = with {:add, user_id} <- change, do: user_id, else: (_ -> nil)
    good = List.delete(s.good, newcomer)
    bad = List.delete(s.bad, newcomer)

    cond do
      length(bad) > length(good) ->
        take_back(state, s, good, newcomer)

      s.bad != [] ->
        state = if newcomer in s.bad, do: doubt(state, s.committer), else: state
        Enum.reduce(s.bad, state, &turn_away(&2, &1))

      true ->
        state
    end
  end

  # The members are still where they were before it; who made it, and who went
  # along with it, are not.
  defp take_back(state, s, good, newcomer) do
    state = doubt(%{state | epoch: s.epoch, members: s.members}, s.committer)

    state =
      Enum.reduce([s.committer | good], state, fn user_id, state ->
        if Map.has_key?(state.sessions, user_id), do: turn_away(state, user_id), else: state
      end)

    # Whom they let in is in a group nobody else has.
    state =
      if newcomer && Map.has_key?(state.sessions, newcomer) do
        notify(state, newcomer, "reset", %{})
        leave(state, newcomer)
      else
        state
      end

    if match?({:remove, _}, s.change), do: enqueue(state, s.change), else: state
  end

  defp doubt(state, user_id),
    do: %{state | doubts: Map.update(state.doubts, user_id, 1, &(&1 + 1))}

  defp refused_too_often?(state, user_id),
    do: length(recent(state, user_id, System.monotonic_time(:millisecond))) >= @max_refused

  defp recent(state, user_id, now),
    do: state.refused |> Map.get(user_id, []) |> Enum.filter(&(&1 > now - @refused_ms))

  defp supersede(state, user_id) do
    # The same account joins again (new tab or reconnect): its old leaf goes.
    case state.sessions[user_id] do
      nil ->
        state

      old ->
        send(old.pid, {:voice_group, "superseded", %{}})
        leave(state, user_id)
    end
  end

  defp leave(state, user_id) do
    {_, sessions} = Map.pop(state.sessions, user_id)
    queue = Enum.reject(state.queue, &(&1 == {:add, user_id}))

    state = %{
      state
      | sessions: sessions,
        queue: queue,
        settling: without(state.settling, user_id)
    }

    state =
      case state.in_flight do
        %{change: {:add, ^user_id}, timer: t} ->
          Process.cancel_timer(t)
          %{state | in_flight: nil}

        %{committer: ^user_id, change: change, timer: t} ->
          Process.cancel_timer(t)
          %{state | in_flight: nil, queue: [change | state.queue]}

        _ ->
          state
      end

    if user_id in state.members, do: enqueue(state, {:remove, user_id}), else: state
  end

  # Someone who is gone is not waited for; the timer ends it if they were last.
  defp without(nil, _user_id), do: nil
  defp without(s, user_id), do: %{s | waiting: MapSet.delete(s.waiting, user_id)}

  # Nobody left: stop. Only people waiting to join: one of them starts afresh.
  defp continue(%{sessions: sessions} = state) when map_size(sessions) == 0,
    do: {:stop, :normal, state}

  defp continue(state) do
    if Enum.any?(state.members, &live_member?(state, &1, nil)) do
      {:noreply, dispatch(state)}
    else
      [creator | _] = Map.keys(state.sessions)
      state = restart_group(state, creator)
      notify(state, creator, "create", %{group_id: Base.encode64(state.group_id)})
      {:noreply, dispatch(state)}
    end
  end

  defp restart_group(state, creator) do
    waiting = state.sessions |> Map.keys() |> List.delete(creator)

    %{
      state
      | group_id: :crypto.strong_rand_bytes(16),
        epoch: 0,
        members: [creator],
        queue: Enum.map(waiting, &{:add, &1}),
        in_flight: cancel(state.in_flight),
        settling: cancel(state.settling)
    }
  end

  defp reset(state) do
    # Last resort: everyone rejoins with fresh keys and a new group.
    Enum.each(state.sessions, fn {_, s} -> send(s.pid, {:voice_group, "reset", %{}}) end)

    %{
      state
      | sessions: %{},
        members: [],
        group_id: nil,
        epoch: nil,
        queue: [],
        in_flight: nil,
        settling: cancel(state.settling)
    }
  end

  defp cancel(nil), do: nil

  defp cancel(%{timer: t}) do
    Process.cancel_timer(t)
    nil
  end

  defp enqueue(state, change) do
    if change in state.queue, do: state, else: %{state | queue: state.queue ++ [change]}
  end

  defp dispatch(state, tried \\ [], refused \\ false)
  defp dispatch(%{in_flight: %{}} = state, _tried, _refused), do: state
  defp dispatch(%{settling: %{}} = state, _tried, _refused), do: state
  defp dispatch(%{queue: []} = state, _tried, _refused), do: state

  defp dispatch(%{queue: [change | rest]} = state, tried, refused) do
    state = %{state | queue: rest}

    cond do
      obsolete?(state, change) ->
        dispatch(state, tried)

      committer = committer(state, change, tried) ->
        notify(state, committer, "commit_request", request_payload(state, change))
        ref = make_ref()
        timer = Process.send_after(self(), {:commit_timeout, ref}, commit_timeout())

        flight = %{
          change: change,
          committer: committer,
          timer: timer,
          ref: ref,
          tried: tried,
          refused: refused
        }

        %{state | in_flight: flight}

      true ->
        %{state | queue: [change | rest]}
    end
  end

  defp obsolete?(state, {:add, user_id}),
    do: user_id in state.members or not Map.has_key?(state.sessions, user_id)

  defp obsolete?(state, {:remove, user_id}), do: user_id not in state.members

  defp committer(state, change, tried) do
    target = elem(change, 1)

    state.members
    |> Enum.sort_by(&Map.get(state.doubts, &1, 0))
    |> Enum.find(fn m ->
      m != target and m not in tried and Map.has_key?(state.sessions, m)
    end)
  end

  defp live_member?(state, member, except),
    do: member != except and Map.has_key?(state.sessions, member)

  defp request_payload(state, {:add, user_id}) do
    %{
      epoch: state.epoch,
      op: "add",
      user_id: user_id,
      key_package: Base.encode64(state.sessions[user_id].key_package)
    }
  end

  defp request_payload(state, {:remove, user_id}),
    do: %{epoch: state.epoch, op: "remove", user_id: user_id}

  defp check_welcome({:add, _}, welcome) when is_binary(welcome), do: :ok
  defp check_welcome({:remove, _}, nil), do: :ok
  defp check_welcome(_, _), do: :error

  defp accept(state, change, committer, commit, welcome) do
    members =
      case change do
        {:add, user_id} -> state.members ++ [user_id]
        {:remove, user_id} -> List.delete(state.members, user_id)
      end

    {op, subject} = change

    # Everyone already in the group, except the committer, applies the commit.
    others =
      for member <- state.members,
          member not in [committer, subject],
          Map.has_key?(state.sessions, member),
          do: member

    for member <- others do
      notify(state, member, "commit", %{
        epoch: state.epoch,
        commit: Base.encode64(commit),
        op: Atom.to_string(op),
        user_id: subject
      })
    end

    new_epoch = state.epoch + 1

    with {:add, user_id} <- change do
      notify(state, user_id, "welcome", %{
        epoch: new_epoch,
        welcome: Base.encode64(welcome),
        group_id: Base.encode64(state.group_id),
        members: members
      })
    end

    asked = if op == :add, do: [subject | others], else: others
    settling = settling(state, change, committer, asked)
    %{state | members: members, epoch: new_epoch, in_flight: nil, settling: settling}
  end

  defp settling(_state, _change, _committer, []), do: nil

  defp settling(state, change, committer, asked) do
    ref = make_ref()

    %{
      epoch: state.epoch,
      change: change,
      committer: committer,
      members: state.members,
      waiting: MapSet.new(asked),
      good: [],
      bad: [],
      ref: ref,
      timer: Process.send_after(self(), {:settle_timeout, ref}, settle_timeout())
    }
  end

  # How long the members have to say whether a commit was good.
  defp settle_timeout,
    do: Application.get_env(:nosilence, __MODULE__, [])[:settle_timeout_ms] || 1_500

  # How long a committer may take before the next member is asked.
  defp commit_timeout,
    do: Application.get_env(:nosilence, __MODULE__, [])[:commit_timeout_ms] || 3_000

  defp notify(state, user_id, event, payload) do
    case state.sessions[user_id] do
      %{pid: pid} -> send(pid, {:voice_group, event, payload})
      nil -> :ok
    end
  end
end
