# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.SidebarPins do
  @moduledoc """
  Channels and conversations a user pinned to the top of their sidebar
  (ADR 0161), in the order they chose. The server learns which places these
  are, which the user is in anyway; nobody else sees them.

  A place the user can no longer see (they left its community or the group)
  is left out of the list. The user's other devices hear of changes through
  `sidebar_pins_changed` on their own topic.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.{Channel, Membership}
  alias Nosilence.{Events, Messaging, Repo, Social}
  alias Nosilence.Social.ConversationMember

  defmodule Entry do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id

    schema "sidebar_pins" do
      field :user_id, :binary_id
      field :channel_id, :binary_id
      field :conversation_id, :binary_id
      field :position, :integer
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end

  @max 20

  def max, do: @max

  @doc """
  The user's pinned places, in order. A channel comes with what its row
  shows, unread and mention counts included; a conversation only by its id
  (the app has the list of conversations).
  """
  def list(%User{} = user) do
    found = visible(user.id)
    channel_ids = for {_entry, %Channel{id: id}} <- found, do: id
    unread = Messaging.unread_counted(user, channel_ids)
    mentions = Messaging.mentions_counted(user, channel_ids)

    Enum.map(found, fn
      {_entry, %Channel{} = c} ->
        {unread, unread_to} = Map.get(unread, c.id, {0, nil})
        {mentions, mentions_to} = Map.get(mentions, c.id, {0, nil})

        %{
          type: "channel",
          id: c.id,
          community_id: c.community_id,
          name: c.name,
          kind: c.kind,
          announcement: c.announcement,
          unread: unread,
          unread_to: unread_to,
          mentions: mentions,
          mentions_to: mentions_to
        }

      {entry, nil} ->
        %{type: "conversation", id: entry.conversation_id}
    end)
  end

  @doc "Pins a channel or conversation the user is in, below the others."
  def pin(%User{} = user, type, id) do
    with {:ok, field} <- field(type),
         {:ok, id} <- cast(id),
         :ok <- belongs(user, type, id) do
      # One change of a user's list at a time, so two at once keep to the limit.
      result =
        Repo.transaction(fn ->
          Repo.one!(from u in User, where: u.id == ^user.id, select: u.id, lock: "FOR UPDATE")
          entries = Enum.map(visible(user.id), &elem(&1, 0))

          cond do
            Enum.any?(entries, &(Map.get(&1, field) == id)) ->
              :ok

            length(entries) >= @max ->
              Repo.rollback(:too_many_pinned)

            true ->
              # Not the visible ones' last: one that is hidden keeps its place.
              last =
                Repo.aggregate(from(e in Entry, where: e.user_id == ^user.id), :max, :position)

              %Entry{user_id: user.id, position: (last || 0) + 1}
              |> Map.put(field, id)
              |> Repo.insert!()
          end
        end)

      with {:ok, _} <- result, do: changed(user.id)
    end
  end

  @doc "Takes a place off the list; it need not be there any more."
  def unpin(%User{} = user, type, id) do
    with {:ok, field} <- field(type),
         {:ok, id} <- cast(id) do
      Repo.delete_all(from e in Entry, where: e.user_id == ^user.id and field(e, ^field) == ^id)
      changed(user.id)
    end
  end

  @doc """
  Puts the list in the order of `ids` (of the channels and conversations).
  Ids that are not pinned are passed over, and pinned ones not named (just
  added on another device) stay below, as they were.
  """
  def reorder(%User{} = user, ids) when is_list(ids) and length(ids) <= 2 * @max do
    place = ids |> Enum.with_index() |> Map.new()

    Repo.transaction(fn ->
      Repo.all(
        from e in Entry,
          where: e.user_id == ^user.id,
          order_by: [e.position, e.inserted_at],
          lock: "FOR UPDATE"
      )
      # A stable sort: those not named keep their order.
      |> Enum.sort_by(&Map.get(place, &1.channel_id || &1.conversation_id, length(ids)))
      |> Enum.with_index(1)
      |> Enum.each(fn {entry, position} ->
        if entry.position != position,
          do: entry |> Ecto.Changeset.change(position: position) |> Repo.update!()
      end)
    end)

    changed(user.id)
  end

  def reorder(_user, _ids), do: {:error, {:invalid, "ids"}}

  @doc "Who has the channel pinned: to be told once it is renamed or deleted."
  def holders(channel_id),
    do: Repo.all(from e in Entry, where: e.channel_id == ^channel_id, select: e.user_id)

  @doc "Tells these users' apps that a place on their list changed."
  def tell(user_ids), do: Enum.each(user_ids, &changed/1)

  @doc "The pinned places for the user's data export."
  def for_export(%User{} = user) do
    for {entry, _} <- visible(user.id),
        do: %{
          channel_id: entry.channel_id,
          conversation_id: entry.conversation_id,
          pinned_at: entry.inserted_at
        }
  end

  # The entries the user can still see, each with its channel (or nil).
  defp visible(user_id) do
    Repo.all(
      from e in Entry,
        left_join: c in Channel,
        on: c.id == e.channel_id,
        left_join: m in Membership,
        on: m.community_id == c.community_id and m.user_id == e.user_id,
        left_join: cm in ConversationMember,
        on: cm.conversation_id == e.conversation_id and cm.user_id == e.user_id,
        where: e.user_id == ^user_id and (not is_nil(m.user_id) or not is_nil(cm.user_id)),
        order_by: [e.position, e.inserted_at],
        select: {e, c}
    )
  end

  defp field("channel"), do: {:ok, :channel_id}
  defp field("conversation"), do: {:ok, :conversation_id}
  defp field(_), do: {:error, {:invalid, "type"}}

  defp cast(id) do
    with :error <- Ecto.UUID.cast(id), do: {:error, :not_found}
  end

  defp belongs(user, "channel", id) do
    case Communities.authorize_channel(user, id, :view) do
      {:ok, _channel, _} -> :ok
      _ -> {:error, :not_found}
    end
  end

  defp belongs(user, "conversation", id),
    do: if(Social.member?(user, id), do: :ok, else: {:error, :not_found})

  defp changed(user_id) do
    Events.to_user(user_id, "sidebar_pins_changed", %{})
    :ok
  end
end
