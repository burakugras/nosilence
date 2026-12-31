# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Social.ConversationMessage do
  @moduledoc """
  A message in a conversation: like channel messages, `content` is the
  ciphertext sealed with the conversation's key version `key_version`
  (`encryption` "conversation", ADR 0031).
  """
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "conversation_messages" do
    field :content, :binary
    field :encryption, :string, default: "conversation"
    field :key_version, :integer
    # The blind index: keyed fingerprints of word starts, made by the app.
    field :search_tokens, {:array, :string}, default: []
    field :seq, :integer, read_after_writes: true
    # The number its author's app gave it (ADR 0196), for the author only.
    field :client_id, :binary_id
    field :edited_at, :utc_datetime_usec
    field :edit_count, :integer, default: 0
    # The message this one answers (ADR 0021), and its preview for the app.
    field :reply_to_id, :binary_id
    field :reply_preview, :map, virtual: true
    # When it was pinned (ADR 0023); nil when it is not.
    field :pinned_at, :utc_datetime_usec
    # Its files: what the apps need to open them (ADR 0027).
    field :attachments, {:array, :map}, default: []
    field :mentions, {:array, :binary_id}, default: []
    # A poll (ADR 0039), as on channel messages.
    field :poll, :map
    # A call's line (ADR 0110): %{"duration_s" => n, "missed" => bool}. Written
    # by the server when the call ends; `content` is then empty and unsealed.
    field :call, :map
    belongs_to :conversation, Nosilence.Social.Conversation
    belongs_to :author, Nosilence.Accounts.User
    timestamps(type: :utc_datetime_usec, updated_at: false)
  end
end
