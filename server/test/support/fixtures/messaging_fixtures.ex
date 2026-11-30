# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.MessagingFixtures do
  @moduledoc """
  Channel messages in tests. Channels take only content sealed with the
  community's current key version (ADR 0030); to the server the content is
  opaque bytes, so tests send readable strings, with a key version made here
  the way a member's app would make it.
  """
  import Ecto.Query

  alias Nosilence.{CommunityKeys, Messaging, Repo}
  alias Nosilence.Communities.{Channel, Community}

  @doc "The community's current key version, made (or the due next one) if needed."
  def current_key(community_id) do
    case CommunityKeys.current(community_id) do
      {version, false} when is_integer(version) ->
        version

      {version, _} ->
        next = (version || 0) + 1
        Repo.insert!(%CommunityKeys.Key{community_id: community_id, version: next})

        Repo.update_all(from(c in Community, where: c.id == ^community_id),
          set: [key_rotation_needed: false]
        )

        next
    end
  end

  defp channel_key(channel_id) do
    channel_id
    |> then(&Repo.one(from c in Channel, where: c.id == ^&1, select: c.community_id))
    |> case do
      nil -> 1
      community_id -> current_key(community_id)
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

  @doc "Edits a message with the current key version."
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
end
