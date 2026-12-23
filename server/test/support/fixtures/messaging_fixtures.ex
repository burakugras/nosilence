# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.MessagingFixtures do
  @moduledoc """
  Messages in tests. Channels and conversations take only content sealed with
  the current key version of their place (ADR 0030, 0031); to the server the
  content is opaque bytes, so tests send readable strings, with a key version
  made here the way a member's app would make it.
  """
  import Ecto.Query

  alias Nosilence.{GroupKeys, Messaging, Repo, Social}
  alias Nosilence.Communities.{Channel, Community}
  alias Nosilence.Social.{Conversation, ConversationMessage}

  @doc "The place's current key version, made (or the due next one) if needed."
  def current_key({_, id} = place) do
    case GroupKeys.current(place) do
      {version, false} when is_integer(version) ->
        version

      {version, _} ->
        next = (version || 0) + 1
        Repo.insert!(key(place, next))

        Repo.update_all(from(o in owner(place), where: o.id == ^id),
          set: [key_rotation_needed: false]
        )

        next
    end
  end

  defp key({:community, id}, v), do: %GroupKeys.Key{community_id: id, version: v}
  defp key({:conversation, id}, v), do: %GroupKeys.Key{conversation_id: id, version: v}
  defp owner({:community, _}), do: Community
  defp owner({:conversation, _}), do: Conversation

  @doc "The channel's current key version, made when due."
  def channel_key(channel_id) do
    case Repo.one(from c in Channel, where: c.id == ^channel_id, select: c.community_id) do
      nil -> 1
      community_id -> current_key({:community, community_id})
    end
  end

  @doc "The conversation's current key version, made when due."
  def conversation_key(conversation_id) do
    case Ecto.UUID.cast(conversation_id) do
      {:ok, id} ->
        if Repo.get(Conversation, id), do: current_key({:conversation, id}), else: 1

      :error ->
        1
    end
  end

  @doc "Sends `content` to a channel with the current key version."
  def send_text(user, channel_id, content, params \\ %{}) do
    Messaging.send_message(
      user,
      channel_id,
      content,
      Map.put_new(params, "key_version", channel_key(channel_id))
    )
  end

  @doc "A request body for an encrypted message: `content` as its ciphertext, with the key version."
  def sealed_body(channel_id, content, params \\ %{}) do
    Map.merge(params, %{ciphertext: Base.encode64(content), key_version: channel_key(channel_id)})
  end

  @doc "Like `sealed_body/3`, for a conversation."
  def sealed_dm_body(conversation_id, content, params \\ %{}) do
    Map.merge(params, %{
      ciphertext: Base.encode64(content),
      key_version: conversation_key(conversation_id)
    })
  end

  @doc "Edits a channel message with the current key version."
  def edit_text(user, message_id, content, params \\ %{}) do
    channel_id =
      Repo.one(from m in Messaging.Message, where: m.id == ^message_id, select: m.channel_id)

    Messaging.edit_message(
      user,
      message_id,
      content,
      Map.put_new(params, "key_version", channel_id && channel_key(channel_id))
    )
  end

  @doc "Sends `content` to a conversation with the current key version."
  def send_dm(user, conversation_id, content, params \\ %{}) do
    Social.send_message(
      user,
      conversation_id,
      content,
      Map.put_new(params, "key_version", conversation_key(conversation_id))
    )
  end

  @doc "Edits a conversation message with the current key version."
  def edit_dm(user, message_id, content, params \\ %{}) do
    id =
      Repo.one(
        from m in ConversationMessage, where: m.id == ^message_id, select: m.conversation_id
      )

    Social.edit_message(
      user,
      message_id,
      content,
      Map.put_new(params, "key_version", id && conversation_key(id))
    )
  end
end
