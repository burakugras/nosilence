# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Reminders do
  @moduledoc """
  Reminders (ADR 0120): "remind me of this message at …". A reminder names a
  channel or conversation message and a time; the server learns which
  message and when, never what it says. One per message and user: setting it
  again moves it. When due, `tick/0` fires it: it shows in the user's inbox
  (`reminder`, newest fired first) and every device of theirs hears
  `reminder_due`, to notify. It goes with the message, and is left out while
  the user cannot read the message.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.{Communities, Events, Repo, Social}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.ConversationMessage

  @max_pending 100

  defmodule Entry do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id

    schema "message_reminders" do
      belongs_to :user, Nosilence.Accounts.User
      field :message_id, :binary_id
      field :conversation_message_id, :binary_id
      field :remind_at, :utc_datetime_usec
      field :fired_at, :utc_datetime_usec
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  def max_pending, do: @max_pending

  @doc """
  Sets the user's reminder on a message (`kind` `"channel"` or
  `"conversation"`) for `at` (ISO 8601, ahead, within a year), replacing one
  set before, fired or not. The user must be able to read it. Tells their
  other devices. `:ok` or an error.
  """
  def set(%User{} = user, kind, id, at) when kind in ["channel", "conversation"] do
    field = field(kind)

    with {:ok, id} <- cast(id),
         {:ok, at} <- when_ok(at),
         true <- readable?(user, kind, id) || {:error, :not_found},
         :ok <- Repo.in_turn(User, user.id, fn -> put_in_place(user, field, id, at) end) do
      changed(user)
    end
  end

  def set(_user, _kind, _id, _at), do: {:error, {:invalid, "kind"}}

  defp put_in_place(user, field, id, at) do
    with :ok <- room(user, field, id) do
      Repo.delete_all(mine(user, field, id))
      Repo.insert!(%Entry{user_id: user.id, remind_at: at} |> Map.put(field, id))
      :ok
    end
  end

  @doc "Takes the user's reminder off a message, fired or not."
  def cancel(%User{} = user, kind, id) when kind in ["channel", "conversation"] do
    with {:ok, id} <- cast(id) do
      Repo.delete_all(mine(user, field(kind), id))
      changed(user)
    end
  end

  def cancel(_user, _kind, _id), do: {:error, {:invalid, "kind"}}

  @doc "The user's reminders not yet due: `[%{kind, id, at}]`, soonest first."
  def pending(%User{id: user_id}) do
    Repo.all(
      from r in Entry,
        where: r.user_id == ^user_id and is_nil(r.fired_at),
        order_by: r.remind_at,
        select: {r.message_id, r.conversation_message_id, r.remind_at}
    )
    |> Enum.map(fn
      {nil, id, at} -> %{kind: "conversation", id: id, at: at}
      {id, nil, at} -> %{kind: "channel", id: id, at: at}
    end)
  end

  @doc """
  Fires the reminders now due: each user's inbox gains them and their
  devices hear `reminder_due` (with the message's kind and id) to notify.
  Returns how many fired.
  """
  def tick do
    now = DateTime.utc_now()

    {count, fired} =
      Repo.update_all(
        from(r in Entry,
          where: is_nil(r.fired_at) and r.remind_at <= ^now,
          select: r
        ),
        set: [fired_at: now]
      )

    # Marked as told already: one that fails must not keep the rest from it.
    Nosilence.Steady.each(fired, "A reminder", fn r ->
      if still_readable?(r) do
        Events.to_user(r.user_id, "reminder_due", where(r))

        Events.to_user(r.user_id, "inbox_new", %{
          message_id: r.message_id || r.conversation_message_id
        })
      end
    end)

    count
  end

  # As long as the inbox goes back (ADR 0049).
  @keep_fired_days 30

  @doc "Reminders that fired longer ago than the inbox shows go (Nosilence.Retention)."
  def delete_old do
    before = DateTime.add(DateTime.utc_now(), -@keep_fired_days, :day)
    {count, _} = Repo.delete_all(from r in Entry, where: r.fired_at < ^before)
    count
  end

  # Someone who left, or was removed, since: the news would name the place as it
  # is called now (ADR 0193).
  defp still_readable?(%Entry{user_id: user_id} = r) do
    {kind, id} =
      if r.message_id,
        do: {"channel", r.message_id},
        else: {"conversation", r.conversation_message_id}

    case Repo.get(User, user_id) do
      %User{} = user -> readable?(user, kind, id)
      nil -> false
    end
  end

  # What a device needs to say where the message is and open it.
  defp where(%Entry{message_id: id}) when is_binary(id) do
    case Repo.one(
           from m in Message,
             join: ch in assoc(m, :channel),
             join: c in assoc(ch, :community),
             where: m.id == ^id,
             select: %{
               channel_id: ch.id,
               channel_name: ch.name,
               channel_kind: ch.kind,
               community_id: c.id,
               community_name: c.name,
               thread_id: m.thread_id
             }
         ) do
      nil -> %{kind: "channel", id: id}
      place -> Map.merge(%{kind: "channel", id: id}, place)
    end
  end

  defp where(%Entry{conversation_message_id: id}) do
    conversation =
      Repo.one(from m in ConversationMessage, where: m.id == ^id, select: m.conversation_id)

    %{kind: "conversation", id: id, conversation_id: conversation}
  end

  defp changed(user) do
    Events.to_user(user.id, "reminders_changed", %{})
    :ok
  end

  defp mine(user, field, id),
    do: from(r in Entry, where: r.user_id == ^user.id and field(r, ^field) == ^id)

  # Room for one more not yet due (moving one counts as no more).
  defp room(user, field, id) do
    pending =
      Repo.aggregate(
        from(r in Entry, where: r.user_id == ^user.id and is_nil(r.fired_at)),
        :count
      )

    if pending >= @max_pending and
         not Repo.exists?(where(mine(user, field, id), [r], is_nil(r.fired_at))),
       do: {:error, :too_many_reminders},
       else: :ok
  end

  defp when_ok(at), do: Nosilence.FutureTime.parse(at, "at")

  defp cast(id) do
    case Ecto.UUID.cast(id) do
      {:ok, id} -> {:ok, id}
      :error -> {:error, :not_found}
    end
  end

  defp field("channel"), do: :message_id
  defp field("conversation"), do: :conversation_message_id

  @doc false
  def readable?(user, "channel", id) do
    with %Message{} = m <-
           Repo.one(from m in Message, where: m.id == ^id and is_nil(m.deleted_at)),
         {:ok, _channel, _} <- Communities.authorize_channel(user, m.channel_id, :view) do
      true
    else
      _ -> false
    end
  end

  def readable?(user, "conversation", id) do
    case Repo.one(from m in ConversationMessage, where: m.id == ^id) do
      %ConversationMessage{} = m -> Social.member?(user, m.conversation_id)
      _ -> false
    end
  end

  defmodule Worker do
    @moduledoc "Runs `Nosilence.Reminders.tick/0` every 15 seconds (ADR 0120)."
    use GenServer

    def start_link(_opts), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

    @impl true
    def init(nil) do
      if config(:enabled, true), do: schedule()
      {:ok, nil}
    end

    @impl true
    def handle_info(:tick, state) do
      Nosilence.Steady.run("Reminders", &Nosilence.Reminders.tick/0)
      schedule()
      {:noreply, state}
    end

    defp schedule, do: Process.send_after(self(), :tick, config(:interval_ms, 15_000))

    defp config(name, default),
      do: Application.get_env(:nosilence, __MODULE__, []) |> Keyword.get(name, default)
  end
end
