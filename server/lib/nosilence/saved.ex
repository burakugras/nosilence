# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Saved do
  @moduledoc """
  Saved messages (ADR 0043): a user's bookmarks on channel and conversation
  messages. A bookmark only names the message; the server learns which
  messages a user saved, never what they say. It goes when the message is
  deleted, and is left out of the list while the user cannot read the message
  (they left the community, or the channel is hidden from them).
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.{Community, Membership, Policy}
  alias Nosilence.{Events, Messaging, Repo, Social}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.{ConversationMember, ConversationMessage}

  @max 500
  @page 30

  defmodule Entry do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id

    schema "saved_messages" do
      belongs_to :user, Nosilence.Accounts.User
      field :message_id, :binary_id
      field :conversation_message_id, :binary_id
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  def max, do: @max

  @doc """
  Saves (`save?` true) or lets go of a message: `kind` is `"channel"` or
  `"conversation"`. Saving needs the user to read it; letting go does not.
  Tells the user's other devices. `:ok` or an error.
  """
  def set(%User{} = user, kind, id, save?)
      when kind in ["channel", "conversation"] and is_boolean(save?) do
    with {:ok, id} <- cast(id) do
      field = field(kind)

      result =
        if save?,
          do: Repo.in_turn(User, user.id, fn -> save(user, kind, field, id) end),
          else: unsave(user, field, id)

      with :ok <- result do
        Events.to_user(user.id, "saved_changed", %{})
        :ok
      end
    end
  end

  def set(_user, _kind, _id, _save?), do: {:error, {:invalid, "kind"}}

  defp cast(id) do
    case Ecto.UUID.cast(id) do
      {:ok, id} -> {:ok, id}
      :error -> {:error, :not_found}
    end
  end

  defp field("channel"), do: :message_id
  defp field("conversation"), do: :conversation_message_id

  defp save(user, kind, field, id) do
    cond do
      not readable?(user, kind, id) ->
        {:error, :not_found}

      Repo.aggregate(from(e in Entry, where: e.user_id == ^user.id), :count) >= @max and
          not saved?(user, field, id) ->
        {:error, :too_many_saved}

      true ->
        Repo.insert!(%Entry{user_id: user.id} |> Map.put(field, id), on_conflict: :nothing)
        :ok
    end
  end

  defp unsave(user, field, id) do
    Repo.delete_all(from e in Entry, where: e.user_id == ^user.id and field(e, ^field) == ^id)
    :ok
  end

  defp saved?(user, field, id),
    do: Repo.exists?(from e in Entry, where: e.user_id == ^user.id and field(e, ^field) == ^id)

  defp readable?(user, "channel", id), do: channel_message(user, id) != nil
  defp readable?(user, "conversation", id), do: conversation_message(user, id) != nil

  # The message and its channel, if the user may read it there.
  defp channel_message(user, id) do
    with %Message{} = m <-
           Repo.one(
             from m in Message,
               where: m.id == ^id and is_nil(m.deleted_at),
               preload: :author
           ),
         {:ok, channel, _} <- Communities.authorize_channel(user, m.channel_id, :view) do
      {m, channel}
    else
      _ -> nil
    end
  end

  defp conversation_message(user, id) do
    with %ConversationMessage{} = m <-
           Repo.one(from m in ConversationMessage, where: m.id == ^id, preload: :author),
         true <- Social.member?(user, m.conversation_id) do
      m
    else
      _ -> nil
    end
  end

  @doc "What the user saved, as `[%{kind, id}]` (for the apps to mark them)."
  def ids(%User{id: user_id}) do
    Repo.all(
      from e in Entry,
        where: e.user_id == ^user_id,
        select: {e.message_id, e.conversation_message_id}
    )
    |> Enum.map(fn
      {nil, id} -> %{kind: "conversation", id: id}
      {id, nil} -> %{kind: "channel", id: id}
    end)
  end

  @doc """
  A page of the user's saved messages, newest saved first, after the entry
  `before` (an entry id) if given: `%{saved: [...], next: entry id | nil}`.
  Each has its message (sealed, as the place's pages send it) and where it
  is: a channel (with its community, for the key and the names) or a
  conversation. Messages the user cannot read now are left out.
  """
  def list(%User{id: user_id} = user, before \\ nil) do
    query =
      from e in Entry,
        where: e.user_id == ^user_id,
        order_by: [desc: e.inserted_at, desc: e.id],
        limit: ^(@page + 1)

    with {:ok, query} <- after_entry(query, user_id, before) do
      rows = Repo.all(query)
      page = Enum.take(rows, @page)
      next = if length(rows) > @page, do: List.last(page).id

      {:ok, %{saved: shown(user, page), next: next}}
    end
  end

  defp after_entry(query, _user_id, nil), do: {:ok, query}

  defp after_entry(query, user_id, before) do
    with {:ok, id} <- cast(before),
         %Entry{inserted_at: at} <- Repo.get_by(Entry, id: id, user_id: user_id) do
      {:ok, where(query, [e], e.inserted_at < ^at or (e.inserted_at == ^at and e.id < ^id))}
    else
      _ -> {:error, {:invalid, "before"}}
    end
  end

  # The page's entries with their messages; each kind of thing is asked for once.
  defp shown(user, page) do
    channel = channel_messages(user, for(%{message_id: id} <- page, id, do: id))
    talk = conversation_messages(user, for(%{conversation_message_id: id} <- page, id, do: id))

    Enum.flat_map(page, fn e ->
      case channel[e.message_id] || talk[e.conversation_message_id] do
        nil -> []
        entry -> [Map.merge(entry, %{id: e.id, saved_at: e.inserted_at})]
      end
    end)
  end

  defp channel_messages(_user, []), do: %{}

  defp channel_messages(user, ids) do
    rows =
      Repo.all(
        from m in Message,
          join: ch in assoc(m, :channel),
          join: c in Community,
          on: c.id == ch.community_id,
          join: mine in Membership,
          on: mine.community_id == c.id and mine.user_id == ^user.id,
          where: m.id in ^ids and is_nil(m.deleted_at),
          preload: :author,
          select: {m, ch, c.name, mine}
      )
      |> Enum.filter(fn {_, _, _, mine} -> Policy.can?(mine, :view) end)

    messages = rows |> Enum.map(&elem(&1, 0)) |> Messaging.with_reply_previews(Message)

    for {m, {_, channel, community_name, _}} <- Enum.zip(messages, rows), into: %{} do
      {m.id,
       %{
         kind: "channel",
         community_id: channel.community_id,
         community_name: community_name,
         channel_name: channel.name,
         channel_kind: channel.kind,
         message: Messaging.to_payload(m)
       }}
    end
  end

  defp conversation_messages(_user, []), do: %{}

  defp conversation_messages(user, ids) do
    messages =
      Repo.all(
        from m in ConversationMessage,
          join: mine in ConversationMember,
          on: mine.conversation_id == m.conversation_id and mine.user_id == ^user.id,
          where: m.id in ^ids,
          preload: :author
      )
      |> Messaging.with_reply_previews(ConversationMessage)

    for m <- messages,
        into: %{},
        do: {m.id, %{kind: "conversation", message: Social.to_payload(m)}}
  end
end
