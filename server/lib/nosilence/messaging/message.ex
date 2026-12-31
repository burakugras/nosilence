# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Messaging.Message do
  @moduledoc """
  A channel message. `content` is the ciphertext the author's app sealed with
  the community's key version `key_version` (`encryption` "community",
  ADR 0030), or, for a webhook's post (ADR 0123), its text (`encryption`
  "webhook", no key version, no author).
  """
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id

  schema "messages" do
    field :content, :binary
    field :encryption, :string, default: "community"
    field :device_id, :string
    field :key_version, :integer
    # The blind index: keyed fingerprints of word starts, made by the app.
    field :search_tokens, {:array, :string}, default: []
    # Order within the channel, assigned by the database (never by clock time).
    field :seq, :integer, read_after_writes: true
    # The number its author's app gave it (ADR 0196), for the author only.
    field :client_id, :binary_id
    # Set when the author edits the text; the previous one goes into the
    # edit history (ADR 0122).
    field :edited_at, :utc_datetime_usec
    field :edit_count, :integer, default: 0
    # The message this one answers (ADR 0021), and its preview for the app.
    field :reply_to_id, :binary_id
    field :reply_preview, :map, virtual: true
    # When it was pinned (ADR 0023); nil when it is not.
    field :pinned_at, :utc_datetime_usec
    # Its files: what the apps need to open them (ADR 0027).
    field :attachments, {:array, :map}, default: []
    # Ids picked by the author's app, and "everyone" or "here" (ADR 0017).
    field :mentions, {:array, :binary_id}, default: []
    field :mention_scope, :string
    # A poll (ADR 0039): its option count, kind and end; the words are sealed.
    field :poll, :map
    # The message whose thread this reply is in (ADR 0040); nil in the
    # channel's own flow. A thread's first message deleted while replies
    # remain keeps its place, emptied, with `deleted_at` set.
    belongs_to :thread, __MODULE__
    field :deleted_at, :utc_datetime_usec
    # Its thread's reply count and the viewer's state, for the app.
    field :thread_summary, :map, virtual: true
    # A webhook's post (ADR 0123): the webhook, the name shown, a card.
    field :webhook_id, :binary_id
    field :webhook_name, :string
    field :embed, :map
    field :webhook_avatar, :integer, virtual: true
    belongs_to :channel, Nosilence.Communities.Channel
    belongs_to :author, Nosilence.Accounts.User
    timestamps(type: :utc_datetime_usec, updated_at: false)
  end
end
