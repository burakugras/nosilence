# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Calls do
  @moduledoc """
  Calls in direct and group conversations (ADR 0110).

  One process keeps every ongoing call in memory; a call lives only while it
  is going on. Starting one rings the conversation's other members (`call_ring`
  on their own topic) for `ring_ms`; they join or decline, and while it lasts
  any member can join. Who is in it, with their microphone, sound and screen,
  goes to every member as `call_state` on each change.

  People are in a call while a device of theirs holds its gateway topic
  (`call:<conversation id>`, which also carries the call's MLS messages, as
  voice channels do). When the last one leaves, or nobody connected by the end
  of the ringing, the call ends and leaves its line in the conversation: how
  long it lasted, or that it was missed when nobody else joined.
  """
  use GenServer

  alias Nosilence.{Events, Social}

  @ring_ms 30_000

  defmodule Call do
    @moduledoc false
    defstruct [
      :id,
      :started_by,
      :started_at,
      :ring_timer,
      member_ids: [],
      ringing: MapSet.new(),
      # Everyone who was ever in it: answered when more than the caller.
      joined: MapSet.new(),
      # Who turned it down while it rang (ADR 0130); kept from the others.
      declined: MapSet.new(),
      # user_id => %{pids: %{pid => monitor ref}, meta: map}
      people: %{}
    ]
  end

  def start_link(opts),
    do: GenServer.start_link(__MODULE__, opts, name: Keyword.get(opts, :name, __MODULE__))

  @doc """
  Starts the call (ringing `ring_ids`) or, when one is going on, lets the user
  in: they are no longer rung. `{:started | :joined, state}`.
  """
  def start_or_join(conversation_id, user_id, %{member_ids: _, ring_ids: _} = targets),
    do: GenServer.call(__MODULE__, {:start_or_join, conversation_id, user_id, targets})

  @doc "The user does not answer: their ringing stops, on every device."
  def decline(conversation_id, user_id),
    do: GenServer.call(__MODULE__, {:decline, conversation_id, user_id})

  @doc "A device's call topic joined: `:ok`, or `{:error, :no_call}` when none is going on."
  def connect(conversation_id, user_id, pid),
    do: GenServer.call(__MODULE__, {:connect, conversation_id, user_id, pid})

  @doc """
  A device still in a call this process no longer knows, since it was started
  again (ADR 0201): the call goes on, with its beginning as it was. Ringing is
  not taken up again. `:ok`, or `{:error, :no_call}` for someone not in it.
  """
  def resume(conversation_id, user_id, pid, %{member_ids: _, started_by: _, started_at: _} = was),
    do: GenServer.call(__MODULE__, {:resume, conversation_id, user_id, pid, was})

  @doc "Who started the call and when, for `resume/4`; nil when none is going on."
  def beginning(conversation_id), do: GenServer.call(__MODULE__, {:beginning, conversation_id})

  @doc "Microphone, sound, screen and whom they watch, as the device tells."
  def update(conversation_id, user_id, pid, meta),
    do: GenServer.cast(__MODULE__, {:update, conversation_id, user_id, pid, meta})

  @doc "People came into the group: they see its call, and may join it (ADR 0212)."
  def members_added(conversation_id, user_ids),
    do: GenServer.cast(__MODULE__, {:members_added, conversation_id, user_ids})

  @doc "The user left the group: out of its call, and no longer rung."
  def member_removed(conversation_id, user_id),
    do:
      Nosilence.Repo.after_commit(fn ->
        GenServer.cast(__MODULE__, {:member_removed, conversation_id, user_id})
      end)

  @doc "The calls going on in the user's conversations, as `call_state` payloads."
  def for_user(user_id), do: GenServer.call(__MODULE__, {:for_user, user_id})

  @doc false
  def ring_ms, do: Application.get_env(:nosilence, __MODULE__, [])[:ring_ms] || @ring_ms

  ## Server

  @impl true
  def init(_opts), do: {:ok, %{}}

  @impl true
  def handle_call({:start_or_join, id, user_id, targets}, _from, calls) do
    case calls[id] do
      nil ->
        call = %Call{
          id: id,
          started_by: user_id,
          started_at: DateTime.utc_now(),
          member_ids: targets.member_ids,
          ringing: MapSet.new(targets.ring_ids),
          ring_timer: Process.send_after(self(), {:ring_over, id}, ring_ms())
        }

        ring = %{conversation_id: id, caller_id: user_id}
        Enum.each(call.ringing, &Events.to_user(&1, "call_ring", ring))
        tell(call)
        {:reply, {:started, state(call)}, Map.put(calls, id, call)}

      call ->
        # Who is in the conversation now, not when the call began: someone may
        # have come since, or unblocked the other (ADR 0212).
        call = stop_ringing(%{call | member_ids: targets.member_ids}, user_id)
        tell(call)
        {:reply, {:joined, state(call)}, Map.put(calls, id, call)}
    end
  end

  def handle_call({:decline, id, user_id}, _from, calls) do
    case calls[id] do
      nil ->
        Events.to_user(user_id, "call_ring_end", %{conversation_id: id, missed: false})
        {:reply, :ok, calls}

      call ->
        call =
          if MapSet.member?(call.ringing, user_id),
            do: %{call | declined: MapSet.put(call.declined, user_id)},
            else: call

        call = stop_ringing(call, user_id)
        tell(call)
        {:reply, :ok, Map.put(calls, id, call)}
    end
  end

  def handle_call({:connect, id, user_id, pid}, _from, calls) do
    with %Call{} = call <- calls[id],
         true <- user_id in call.member_ids do
      person = Map.get(call.people, user_id, %{pids: %{}, meta: %{}})

      person =
        if Map.has_key?(person.pids, pid),
          do: person,
          else: put_in(person.pids[pid], Process.monitor(pid))

      call =
        %{call | people: Map.put(call.people, user_id, person)}
        |> Map.update!(:joined, &MapSet.put(&1, user_id))
        |> stop_ringing(user_id)

      tell(call)
      {:reply, :ok, Map.put(calls, id, call)}
    else
      _ -> {:reply, {:error, :no_call}, calls}
    end
  end

  def handle_call({:resume, id, user_id, pid, was}, from, calls) do
    call = %Call{
      id: id,
      started_by: was.started_by,
      started_at: was.started_at,
      member_ids: was.member_ids
    }

    handle_call({:connect, id, user_id, pid}, from, Map.put_new(calls, id, call))
  end

  def handle_call({:beginning, id}, _from, calls) do
    {:reply, calls[id] && Map.take(calls[id], [:started_by, :started_at]), calls}
  end

  def handle_call({:for_user, user_id}, _from, calls) do
    states = for {_, call} <- calls, user_id in call.member_ids, do: state(call)
    {:reply, states, calls}
  end

  @impl true
  def handle_cast({:update, id, user_id, pid, meta}, calls) do
    case calls[id] do
      %Call{people: %{^user_id => %{pids: %{^pid => _}} = person}} = call ->
        call = put_in(call.people[user_id], %{person | meta: meta})
        tell(call)
        {:noreply, Map.put(calls, id, call)}

      _ ->
        {:noreply, calls}
    end
  end

  def handle_cast({:members_added, id, user_ids}, calls) do
    case calls[id] do
      nil ->
        {:noreply, calls}

      call ->
        call = %{call | member_ids: Enum.uniq(call.member_ids ++ user_ids)}
        tell(call)
        {:noreply, Map.put(calls, id, call)}
    end
  end

  def handle_cast({:member_removed, id, user_id}, calls) do
    case calls[id] do
      nil ->
        {:noreply, calls}

      call ->
        for {pid, ref} <- get_in(call.people, [user_id, :pids]) || %{} do
          Process.demonitor(ref, [:flush])
          send(pid, :call_removed)
        end

        Events.to_user(user_id, "call_state", %{conversation_id: id, active: false})

        call = %{
          stop_ringing(call, user_id)
          | member_ids: call.member_ids -- [user_id],
            people: Map.delete(call.people, user_id)
        }

        {:noreply, settle(calls, call)}
    end
  end

  @impl true
  def handle_info({:DOWN, ref, :process, pid, _reason}, calls) do
    found =
      Enum.find_value(calls, fn {_id, call} ->
        Enum.find_value(call.people, fn {user_id, person} ->
          if person.pids[pid] == ref, do: {call, user_id, person}
        end)
      end)

    case found do
      nil ->
        {:noreply, calls}

      {call, user_id, person} ->
        pids = Map.delete(person.pids, pid)

        people =
          if pids == %{},
            do: Map.delete(call.people, user_id),
            else: Map.put(call.people, user_id, %{person | pids: pids})

        {:noreply, settle(calls, %{call | people: people})}
    end
  end

  # Nobody answered in time: they missed it. A call nobody connected to ends.
  def handle_info({:ring_over, id}, calls) do
    case calls[id] do
      nil ->
        {:noreply, calls}

      call ->
        Enum.each(
          call.ringing,
          &Events.to_user(&1, "call_ring_end", %{conversation_id: id, missed: true})
        )

        {:noreply, settle(calls, %{call | ringing: MapSet.new(), ring_timer: nil})}
    end
  end

  # After someone left: the call goes on while anyone is in it, or while it
  # still rings for a caller who has not connected yet.
  defp settle(calls, call) do
    cond do
      call.people != %{} ->
        tell(call)
        Map.put(calls, call.id, call)

      call.ring_timer != nil and call.started_by in call.member_ids and
          not MapSet.member?(call.joined, call.started_by) ->
        tell(call)
        Map.put(calls, call.id, call)

      true ->
        finish(call)
        Map.delete(calls, call.id)
    end
  end

  defp finish(call) do
    if call.ring_timer, do: Process.cancel_timer(call.ring_timer)

    Enum.each(
      call.ringing,
      &Events.to_user(&1, "call_ring_end", %{conversation_id: call.id, missed: true})
    )

    Enum.each(
      call.member_ids,
      &Events.to_user(&1, "call_state", %{conversation_id: call.id, active: false})
    )

    seconds = DateTime.diff(DateTime.utc_now(), call.started_at)
    missed = not answered?(call)
    # Apart, so a failing write never takes the other calls down with it.
    Task.Supervisor.start_child(Nosilence.TaskSupervisor, fn ->
      Social.record_call(
        call.id,
        call.started_by,
        if(missed, do: 0, else: seconds),
        missed,
        MapSet.to_list(call.joined),
        # One who declined and then joined after all was in it.
        MapSet.to_list(MapSet.difference(call.declined, call.joined))
      )
    end)
  end

  defp answered?(call), do: MapSet.size(MapSet.delete(call.joined, call.started_by)) > 0

  defp stop_ringing(call, user_id) do
    if MapSet.member?(call.ringing, user_id) do
      Events.to_user(user_id, "call_ring_end", %{conversation_id: call.id, missed: false})
      %{call | ringing: MapSet.delete(call.ringing, user_id)}
    else
      call
    end
  end

  defp tell(call) do
    payload = state(call)
    Enum.each(call.member_ids, &Events.to_user(&1, "call_state", payload))
  end

  defp state(call) do
    %{
      conversation_id: call.id,
      active: true,
      started_by: call.started_by,
      started_at: call.started_at,
      # Someone besides the caller was in it.
      answered: answered?(call),
      ringing: MapSet.to_list(call.ringing),
      people:
        for {id, person} <- call.people do
          Map.merge(
            %{muted: false, deafened: false, away: false, screen_sharing: false, watching: nil},
            person.meta
          )
          |> Map.put(:id, id)
        end
    }
  end
end
