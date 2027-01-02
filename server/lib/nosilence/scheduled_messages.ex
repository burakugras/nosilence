# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ScheduledMessages do
  @moduledoc """
  Scheduled messages (ADR 0121): the author's app seals a message as it
  would to send it, and the server keeps the ciphertext until its time, then
  sends it as the author with every usual check (`Messaging.send_message/4`,
  `Social.send_message/4`). Text, a reply, mentions and a thread only: no
  files or polls.

  A place's key may change while one waits (someone left). The server cannot
  seal again, so at its time a message sealed with an old key is *held*
  (`"key"`) and the author's devices hear `scheduled_changed`; the author's
  app opens it, seals it with the current key and puts it back, and it goes
  at once. A message that can no longer go (the author left, the reply is
  gone) is held as `"failed"` with a `problem`, for the author to see.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.{Events, FutureTime, GroupKeys, Messaging, Repo, Social}
  alias Nosilence.Communities.Channel

  @max_pending 50
  # Sent later than this after its time, the author hears it went late.
  @late_ms 60_000

  defmodule Entry do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id

    schema "scheduled_messages" do
      belongs_to :author, Nosilence.Accounts.User
      field :client_id, :binary_id
      field :channel_id, :binary_id
      field :conversation_id, :binary_id
      field :content, :binary
      field :key_version, :integer
      field :params, :map, default: %{}
      field :send_at, :utc_datetime_usec
      # Had to wait (slow mode): not tried before this (ADR 0208).
      field :try_at, :utc_datetime_usec
      field :held, :string
      field :problem, :string
      timestamps(type: :utc_datetime_usec)
    end
  end

  # What a scheduled message keeps beside the ciphertext.
  @kept ~w(search_tokens mentions mention reply_to thread)

  def max_pending, do: @max_pending

  @doc """
  Schedules a sealed message for `params["send_at"]` in a channel
  (`"channel_id"`, and `"thread"`) or a conversation (`"conversation_id"`).
  The author must be able to write there now, and the ciphertext must have
  the current key. `{:ok, entry}` or an error.
  """
  def schedule(%User{} = user, content, params) do
    Nosilence.Once.run(params, &made_before(user, &1), &make(user, content, params, &1))
  end

  defp made_before(user, number) do
    with %Entry{} = entry <- Repo.get_by(Entry, client_id: number, author_id: user.id),
         do: {:ok, entry}
  end

  defp make(user, content, params, number) do
    with {:ok, place, field, id} <- place_of(user, params),
         :ok <- no_extras(params),
         {:ok, at} <- FutureTime.parse(params["send_at"], "send_at"),
         {:ok, sealed} <- GroupKeys.sealed(place, content, params),
         entry =
           %Entry{
             author_id: user.id,
             client_id: number,
             content: sealed.content,
             key_version: sealed.key_version,
             params: kept(params, sealed),
             send_at: at
           }
           |> Map.put(field, id),
         {:ok, entry} <- Repo.in_turn(User, user.id, fn -> add(user, entry) end) do
      changed(user)
      {:ok, entry}
    end
  end

  defp add(user, entry), do: with(:ok <- room(user), do: {:ok, Repo.insert!(entry)})

  @doc "The author's scheduled messages, soonest first."
  def list(%User{id: user_id}) do
    Repo.all(
      from s in Entry,
        left_join: c in Channel,
        on: c.id == s.channel_id,
        where: s.author_id == ^user_id,
        order_by: [s.send_at, s.inserted_at],
        select: {s, c.community_id}
    )
    |> Enum.map(fn {s, community_id} -> to_payload(s, community_id) end)
  end

  @doc """
  Changes a scheduled message: its ciphertext (with `"key_version"`,
  `"search_tokens"`, and the mentions again), its `"send_at"`, or both. A
  held one waits again; if its time has passed it goes at once.
  """
  def update(%User{} = user, id, content, params) do
    with {:ok, %{id: id}} <- mine(user, id),
         {:ok, entry} <-
           Repo.in_turn(Entry, id, fn -> change_now(user, id, content, params) end) do
      if DateTime.compare(entry.send_at, DateTime.utc_now()) != :gt,
        do: deliver(entry.id),
        else: changed(user)

      {:ok, entry}
    end
  end

  # In turn with sending it: one that has just gone is not there to change.
  defp change_now(user, id, content, params) do
    with {:ok, entry} <- mine(user, id),
         {:ok, changes} <- new_content(entry, content, params),
         {:ok, changes} <- new_time(entry, changes, params) do
      changes = Map.merge(changes, %{held: nil, problem: nil, try_at: nil})
      {:ok, entry |> Ecto.Changeset.change(changes) |> Repo.update!()}
    end
  end

  @doc "Sends a scheduled message now (`:ok`, or why it could not go)."
  def send_now(%User{} = user, id) do
    with {:ok, entry} <- mine(user, id) do
      case deliver(entry.id) do
        {:ok, _message} -> :ok
        {:error, _} = error -> error
        {:error, _, _} = error -> error
        :gone -> {:error, :not_found}
      end
    end
  end

  @doc "Takes a scheduled message back."
  def cancel(%User{} = user, id) do
    with {:ok, entry} <- mine(user, id),
         :ok <- Repo.remove(entry) do
      changed(user)
    end
  end

  @doc "Sends the scheduled messages now due. Returns how many were tried."
  def tick do
    now = DateTime.utc_now()

    ids =
      Repo.all(
        from s in Entry,
          where: is_nil(s.held) and s.send_at <= ^now,
          where: is_nil(s.try_at) or s.try_at <= ^now,
          order_by: s.send_at,
          select: s.id,
          limit: 200
      )

    Enum.each(ids, &try_deliver/1)
    length(ids)
  end

  # One that breaks is set aside for its author to look at: tried again at every
  # tick, it would only break again. Without the database it waits as it is.
  defp try_deliver(id) do
    case Nosilence.Steady.run("A scheduled message", fn -> deliver(id) end) do
      {:ok, _} ->
        :ok

      {:error, kind} when kind in [DBConnection.ConnectionError, :exit] ->
        :ok

      {:error, _kind} ->
        Nosilence.Steady.run("Setting a scheduled message aside", fn ->
          with %Entry{} = entry <- Repo.get(Entry, id),
               do:
                 for(
                   {to, event, news} <- hold(entry, "failed", "failed"),
                   do: Events.to_user(to, event, news)
                 )
        end)
    end
  end

  # One at a time: the row is locked while it goes, so the worker and "send
  # now" never send it twice. The author's apps hear of it after the commit:
  # told earlier, they could read the list with the message still in it.
  defp deliver(id) do
    {:ok, {result, news}} =
      Repo.transaction(fn ->
        case Repo.one(from s in Entry, where: s.id == ^id, lock: "FOR UPDATE SKIP LOCKED") do
          nil -> {:gone, []}
          entry -> attempt(entry)
        end
      end)

    for {user_id, event, payload} <- news, do: Events.to_user(user_id, event, payload)
    result
  end

  # What came of it, and what to tell the author's apps.

  defp attempt(entry) do
    author = Repo.get!(User, entry.author_id)
    params = Map.put(entry.params, "key_version", entry.key_version)

    result =
      if entry.channel_id,
        do: Messaging.send_message(author, entry.channel_id, entry.content, params),
        else: Social.send_message(author, entry.conversation_id, entry.content, params)

    case result do
      {:ok, message} ->
        Repo.delete!(entry)
        late = DateTime.diff(DateTime.utc_now(), entry.send_at, :millisecond) > @late_ms

        {{:ok, message},
         [
           {author.id, "scheduled_sent", %{id: entry.id, late: late}},
           {author.id, "scheduled_changed", %{}}
         ]}

      # Slow mode or sending too fast: tried again once it may go. Until then it
      # is not among those due: enough of them kept everyone's waiting (ADR 0208).
      {:error, _reason, ms} = error ->
        try_at = DateTime.add(DateTime.utc_now(), ms, :millisecond)
        entry |> Ecto.Changeset.change(try_at: try_at) |> Repo.update!()
        {error, []}

      {:error, :stale_key} = error ->
        {error, hold(entry, "key", nil)}

      {:error, reason} = error ->
        {error, hold(entry, "failed", problem(reason))}
    end
  end

  defp hold(entry, held, problem) do
    entry |> Ecto.Changeset.change(held: held, problem: problem) |> Repo.update!()
    [{entry.author_id, "scheduled_changed", %{}}]
  end

  # Why a scheduled message cannot go, as the author's app words it.
  defp problem({:invalid, "reply_to"}), do: "reply_gone"
  defp problem({:invalid, "thread"}), do: "thread_gone"
  defp problem(reason) when reason in [:forbidden, :not_found], do: "not_allowed"
  defp problem(:cannot_message), do: "cannot_message"
  defp problem(_reason), do: "failed"

  @doc "A scheduled message as its author's app sees it."
  def to_payload(%Entry{channel_id: nil} = s), do: to_payload(s, nil)

  # Without its community the app would not know which key seals it, and could
  # not edit it (ADR 0215).
  def to_payload(%Entry{} = s),
    do:
      to_payload(
        s,
        Repo.one(from c in Channel, where: c.id == ^s.channel_id, select: c.community_id)
      )

  def to_payload(%Entry{} = s, community_id) do
    %{
      id: s.id,
      channel_id: s.channel_id,
      community_id: community_id,
      conversation_id: s.conversation_id,
      thread: s.params["thread"],
      reply_to: s.params["reply_to"],
      ciphertext: Base.encode64(s.content),
      key_version: s.key_version,
      send_at: s.send_at,
      held: s.held,
      problem: s.problem
    }
  end

  defp place_of(user, %{"channel_id" => id} = params) when is_binary(id) do
    with {:ok, channel} <- Messaging.writable_channel(user, id, params["thread"]),
         do: {:ok, {:community, channel.community_id}, :channel_id, channel.id}
  end

  defp place_of(user, %{"conversation_id" => id}) when is_binary(id) do
    with {:ok, c} <- Social.writable_conversation(user, id),
         do: {:ok, {:conversation, c.id}, :conversation_id, c.id}
  end

  defp place_of(_user, _params), do: {:error, {:invalid, "channel_id"}}

  # Files and polls are not scheduled (Burak's choice).
  defp no_extras(params) do
    cond do
      params["attachments"] not in [nil, []] -> {:error, {:invalid, "attachments"}}
      params["poll"] != nil -> {:error, {:invalid, "poll"}}
      true -> :ok
    end
  end

  defp kept(params, sealed),
    do: params |> Map.take(@kept) |> Map.put("search_tokens", sealed.search_tokens)

  defp room(user) do
    count = Repo.aggregate(from(s in Entry, where: s.author_id == ^user.id), :count)
    if count < @max_pending, do: :ok, else: {:error, :too_many_scheduled}
  end

  defp new_content(_entry, nil, _params), do: {:ok, %{}}

  defp new_content(entry, content, params) do
    place =
      if entry.channel_id,
        do: {:community, Repo.get!(Channel, entry.channel_id).community_id},
        else: {:conversation, entry.conversation_id}

    with {:ok, sealed} <- GroupKeys.sealed(place, content, params) do
      # The thread and the reply stay. An edit sends the mentions of its new
      # text; sealing again with a new key (no mentions sent) keeps them.
      mentions = Map.take(params, ~w(mentions mention))

      params =
        if mentions == %{},
          do: entry.params,
          else: entry.params |> Map.drop(~w(mentions mention)) |> Map.merge(mentions)

      params = Map.put(params, "search_tokens", sealed.search_tokens)

      {:ok, %{content: sealed.content, key_version: sealed.key_version, params: params}}
    end
  end

  defp new_time(_entry, changes, %{"send_at" => at}) do
    with {:ok, at} <- FutureTime.parse(at, "send_at"), do: {:ok, Map.put(changes, :send_at, at)}
  end

  defp new_time(_entry, changes, _params), do: {:ok, changes}

  defp mine(user, id) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         %Entry{author_id: author} = entry when author == user.id <- Repo.get(Entry, id) do
      {:ok, entry}
    else
      _ -> {:error, :not_found}
    end
  end

  defp changed(user_or_id) do
    Events.to_user(user_id(user_or_id), "scheduled_changed", %{})
    :ok
  end

  defp user_id(%User{id: id}), do: id
  defp user_id(id), do: id

  defmodule Worker do
    @moduledoc "Runs `Nosilence.ScheduledMessages.tick/0` every 15 seconds (ADR 0121)."
    use GenServer

    def start_link(_opts), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

    @impl true
    def init(nil) do
      if config(:enabled, true), do: schedule()
      {:ok, nil}
    end

    @impl true
    def handle_info(:tick, state) do
      Nosilence.Steady.run("ScheduledMessages", &Nosilence.ScheduledMessages.tick/0)
      schedule()
      {:noreply, state}
    end

    defp schedule, do: Process.send_after(self(), :tick, config(:interval_ms, 15_000))

    defp config(name, default),
      do: Application.get_env(:nosilence, __MODULE__, []) |> Keyword.get(name, default)
  end
end
