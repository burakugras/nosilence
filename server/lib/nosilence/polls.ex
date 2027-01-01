# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Polls do
  @moduledoc """
  Polls on messages (ADR 0039), for channel and conversation messages alike.

  The question and the options travel inside the sealed message; the server
  keeps only `poll` on the message: `"options"` (2-10), `"multiple"`,
  `"ends_at"` (or none) and `"ended_at"` once someone ended it early. Votes are
  plain rows (who picked which option number), so the server counts them and
  enforces one choice per person unless several are allowed. Access to the
  message is checked by the caller (`Nosilence.Messaging`, `Nosilence.Social`).

  A group post (ADR 0118, "looking for a group") is a poll of one option,
  joining: `"kind" => "lfg"`, the group's `"size"` (2-10, its author
  included), `"starts_at"` and `"ends_at"` two hours later. The game and the
  note are sealed. Its author is in it and cannot join; the others join up to
  the size, checked while the poll is locked, and may leave.
  """

  import Ecto.Query

  alias Nosilence.Repo

  defmodule ChannelVote do
    @moduledoc false
    use Ecto.Schema
    @primary_key false
    @foreign_key_type :binary_id
    schema "message_poll_votes" do
      field :message_id, :binary_id, primary_key: true
      field :user_id, :binary_id, primary_key: true
      field :option, :integer, primary_key: true
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  defmodule ConversationVote do
    @moduledoc false
    use Ecto.Schema
    @primary_key false
    @foreign_key_type :binary_id
    schema "conversation_message_poll_votes" do
      field :message_id, :binary_id, primary_key: true
      field :user_id, :binary_id, primary_key: true
      field :option, :integer, primary_key: true
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  @min_options 2
  @max_options 10
  # 1 hour, 4 hours, 1 day, 3 days, 1 week; nil runs until ended.
  @durations [3600, 14_400, 86_400, 259_200, 604_800]

  def durations, do: @durations

  @min_size 2
  @max_size 10
  # A group post closes two hours after its start.
  @group_open 7200
  # It may start at most a week ahead.
  @group_ahead 604_800

  @doc "True for a group post (ADR 0118)."
  def group?(%{"kind" => "lfg"}), do: true
  def group?(_poll), do: false

  defp schema(:channel), do: ChannelVote
  defp schema(:conversation), do: ConversationVote

  @doc """
  The `poll` to store for a new message from its `params["poll"]`:
  `{:ok, nil}` without one, `{:ok, map}`, or `{:error, {:invalid, "poll"}}`.
  """
  def prepare(%{"poll" => nil}), do: {:ok, nil}

  def prepare(%{"poll" => %{"kind" => "lfg", "size" => size} = poll})
      when is_integer(size) and size >= @min_size and size <= @max_size do
    now = DateTime.utc_now() |> DateTime.truncate(:second)

    case group_start(poll["starts_at"], now) do
      {:ok, starts} ->
        {:ok,
         %{
           "kind" => "lfg",
           "options" => 1,
           "multiple" => false,
           "size" => size,
           "starts_at" => DateTime.to_iso8601(starts),
           "ends_at" => starts |> DateTime.add(@group_open, :second) |> DateTime.to_iso8601(),
           "ended_at" => nil
         }}

      :error ->
        {:error, {:invalid, "poll"}}
    end
  end

  def prepare(%{"poll" => %{"options" => n} = poll})
      when is_integer(n) and n >= @min_options and n <= @max_options do
    multiple = Map.get(poll, "multiple", false)
    duration = Map.get(poll, "duration")

    if is_boolean(multiple) and (is_nil(duration) or duration in @durations) do
      ends_at =
        duration &&
          DateTime.utc_now() |> DateTime.add(duration, :second) |> DateTime.truncate(:second)

      {:ok,
       %{
         "options" => n,
         "multiple" => multiple,
         "ends_at" => ends_at && DateTime.to_iso8601(ends_at),
         "ended_at" => nil
       }}
    else
      {:error, {:invalid, "poll"}}
    end
  end

  def prepare(%{"poll" => _}), do: {:error, {:invalid, "poll"}}
  def prepare(_params), do: {:ok, nil}

  # Now, or a time ahead (a minute late is now: the clocks differ a little).
  defp group_start(nil, now), do: {:ok, now}

  defp group_start(text, now) when is_binary(text) do
    with {:ok, at, _} <- DateTime.from_iso8601(text),
         diff = DateTime.diff(at, now),
         true <- diff >= -60 and diff <= @group_ahead do
      {:ok, if(diff <= 0, do: now, else: DateTime.truncate(at, :second))}
    else
      _ -> :error
    end
  end

  defp group_start(_text, _now), do: :error

  @doc "True once the poll took its last vote: ended early, or its time is up."
  def ended?(%{"ended_at" => ended}) when is_binary(ended), do: true

  def ended?(%{"ends_at" => ends}) when is_binary(ends) do
    {:ok, at, _} = DateTime.from_iso8601(ends)
    DateTime.compare(at, DateTime.utc_now()) != :gt
  end

  def ended?(_poll), do: false

  @doc """
  Replaces the user's choices on a poll message with `choices` (option
  numbers from 0; an empty list takes the vote back). `{:ok, summary}` with
  the poll's new counts, or an error.

  `notify` gets the new counts while the poll is still locked: votes on one
  poll are taken one at a time, so the counts everyone is told arrive in the
  order they were made and a late one never overwrites a newer one.
  """
  def vote(kind, %{poll: poll} = message, user_id, choices, notify \\ fn _ -> :ok end) do
    cond do
      not is_map(poll) -> {:error, {:invalid, "poll"}}
      ended?(poll) -> {:error, :poll_ended}
      not valid_choices?(poll, choices) -> {:error, {:invalid, "choices"}}
      # The author is in their own group already.
      group?(poll) and message.author_id == user_id -> {:error, {:invalid, "choices"}}
      true -> replace(schema(kind), message, user_id, Enum.uniq(choices), notify)
    end
  end

  defp valid_choices?(poll, choices) when is_list(choices) do
    Enum.all?(choices, &(is_integer(&1) and &1 >= 0 and &1 < poll["options"])) and
      (poll["multiple"] or length(Enum.uniq(choices)) <= 1)
  end

  defp valid_choices?(_poll, _choices), do: false

  defp replace(schema, %{id: message_id, poll: poll} = message, user_id, choices, notify) do
    now = DateTime.utc_now()

    Repo.transaction(fn ->
      # Ended meanwhile: what was counted stays (ADR 0205).
      if ended?(locked(message)), do: Repo.rollback(:poll_ended)

      # A full group takes nobody more (the author is one of its places).
      if group?(poll) and choices != [] and
           others(schema, message_id, user_id) >= poll["size"] - 1,
         do: Repo.rollback(:group_full)

      Repo.delete_all(
        from v in schema, where: v.message_id == ^message_id and v.user_id == ^user_id
      )

      Repo.insert_all(
        schema,
        Enum.map(
          choices,
          &%{message_id: message_id, user_id: user_id, option: &1, inserted_at: now}
        )
      )

      totals = counts(schema, message_id, poll)
      notify.(totals)
      totals
    end)
  end

  defp others(schema, message_id, user_id),
    do:
      Repo.aggregate(
        from(v in schema, where: v.message_id == ^message_id and v.user_id != ^user_id),
        :count
      )

  # Who joined a group, first come first.
  defp joined(schema, ids) do
    Repo.all(
      from v in schema,
        where: v.message_id in ^ids,
        order_by: [asc: v.inserted_at, asc: v.user_id],
        select: {v.message_id, v.user_id}
    )
    |> Enum.group_by(&elem(&1, 0), &elem(&1, 1))
  end

  defp counts(schema, message_id, poll) do
    totals = counts_of(schema, message_id, poll["options"])

    if group?(poll),
      do: Map.put(totals, :joined, Map.get(joined(schema, [message_id]), message_id, [])),
      else: totals
  end

  defp counts_of(schema, message_id, options) do
    rows =
      Repo.all(
        from v in schema,
          where: v.message_id == ^message_id,
          group_by: v.option,
          select: {v.option, count()}
      )
      |> Map.new()

    voters =
      Repo.one(
        from v in schema, where: v.message_id == ^message_id, select: count(v.user_id, :distinct)
      )

    %{counts: Enum.map(0..(options - 1), &Map.get(rows, &1, 0)), voters: voters}
  end

  @doc """
  The votes of the poll messages among `messages`, as
  `%{message_id => %{counts, voters, mine}}`; `mine` is what `viewer_id` picked.
  """
  def summary(kind, messages, viewer_id) do
    polls = for %{poll: poll} = m <- messages, is_map(poll), into: %{}, do: {m.id, poll}

    if map_size(polls) == 0 do
      %{}
    else
      ids = Map.keys(polls)

      rows =
        Repo.all(
          from v in schema(kind),
            where: v.message_id in ^ids,
            select: {v.message_id, v.user_id, v.option}
        )

      by_message = Enum.group_by(rows, &elem(&1, 0))
      groups = for {id, poll} <- polls, group?(poll), do: id
      members = if groups == [], do: %{}, else: joined(schema(kind), groups)

      Map.new(polls, fn {id, poll} ->
        votes = Map.get(by_message, id, [])
        picked = Enum.frequencies_by(votes, &elem(&1, 2))

        summary = %{
          counts: Enum.map(0..(poll["options"] - 1), &Map.get(picked, &1, 0)),
          voters: votes |> Enum.map(&elem(&1, 1)) |> Enum.uniq() |> length(),
          mine: for({_, ^viewer_id, option} <- votes, do: option) |> Enum.sort()
        }

        {id,
         if(group?(poll), do: Map.put(summary, :joined, Map.get(members, id, [])), else: summary)}
      end)
    end
  end

  @doc """
  Ends the poll now and saves it, after the votes that came before.
  `{:ok, poll}`, or an error if there is none or it ended.
  """
  def finish(%schema{poll: poll} = message) when is_map(poll) do
    Repo.transaction(fn ->
      poll = locked(message)
      if ended?(poll), do: Repo.rollback(:poll_ended)
      poll = Map.put(poll, "ended_at", DateTime.utc_now() |> DateTime.to_iso8601())
      Repo.update_all(from(m in schema, where: m.id == ^message.id), set: [poll: poll])
      poll
    end)
  end

  def finish(_message), do: {:error, {:invalid, "poll"}}

  # The poll as it is now, held until the transaction ends: votes and its end
  # take turns. A message deleted meanwhile has none.
  defp locked(%schema{id: id}) do
    Repo.query!("SELECT pg_advisory_xact_lock(hashtext($1))", ["poll:" <> id])
    Repo.one(from m in schema, where: m.id == ^id, select: m.poll) || Repo.rollback(:not_found)
  end

  @max_names 20

  @doc "Names of the people who picked `option` (the first 20) and the total."
  def voters(kind, message_id, option) when is_integer(option) do
    query =
      from v in schema(kind),
        join: u in Nosilence.Accounts.User,
        on: u.id == v.user_id,
        where: v.message_id == ^message_id and v.option == ^option

    %{
      names:
        Repo.all(
          from [v, u] in query, order_by: v.inserted_at, limit: @max_names, select: u.display_name
        ),
      total: Repo.aggregate(query, :count)
    }
  end

  @doc "The user's votes, for their data export."
  def by_user(kind, user_id) do
    Repo.all(
      from v in schema(kind),
        where: v.user_id == ^user_id,
        order_by: v.inserted_at,
        select: %{message_id: v.message_id, option: v.option, voted_at: v.inserted_at}
    )
  end
end
