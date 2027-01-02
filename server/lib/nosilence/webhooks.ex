# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Webhooks do
  @moduledoc """
  Webhooks (ADR 0123): an outside service (a build server, a monitor, a
  feed) posts into a channel through a secret link. The owner and the
  moderators make them in the channel's settings; the link is shown once,
  the server keeps only a hash of its secret, and renewing it stops the old
  one.

  A post is not end-to-end encrypted: the service cannot seal it, so its
  text is kept as text (`encryption` "webhook") and the apps mark it. It
  takes the part of Discord's webhook body most tools send: `content`,
  `username`, and one card from `embeds` (title, description, url, colour).
  Mentions do nothing: the text is shown as it is.
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.Communities
  alias Nosilence.Communities.Channel
  alias Nosilence.{Events, Messaging, Moderation, Profiles, RateLimit, Repo}
  alias Nosilence.Messaging.Message

  @max_per_channel 10
  @max_name 80
  @max_title 256
  @max_description 2000
  @max_url 2048

  defmodule Hook do
    @moduledoc false
    use Ecto.Schema

    @primary_key {:id, :binary_id, autogenerate: true}
    @foreign_key_type :binary_id

    schema "webhooks" do
      field :channel_id, :binary_id
      field :created_by, :binary_id
      field :name, :string
      field :avatar, :binary, redact: true
      field :avatar_version, :integer
      field :token_hash, :binary, redact: true
      field :last_used_at, :utc_datetime_usec
      field :stopped_at, :utc_datetime_usec
      timestamps(type: :utc_datetime_usec)
    end
  end

  def max_per_channel, do: @max_per_channel

  @doc "A channel's webhooks, for those who may manage them."
  def list(%User{} = user, channel_id) do
    with {:ok, channel, _} <- Communities.authorize_channel(user, channel_id, :manage_webhooks) do
      {:ok, Repo.all(from h in Hook, where: h.channel_id == ^channel.id, order_by: h.inserted_at)}
    end
  end

  @doc """
  Makes a webhook in a channel: `{:ok, hook, secret}`. The secret is part of
  the link and is not kept: it is returned only here and on `renew/2`.
  """
  def create(%User{} = user, channel_id, name) do
    with {:ok, channel, _} <- Communities.authorize_channel(user, channel_id, :manage_webhooks),
         {:ok, name} <- name_ok(name),
         secret = new_secret(),
         hook = %Hook{
           channel_id: channel.id,
           created_by: user.id,
           name: name,
           token_hash: hash(secret)
         },
         {:ok, hook} <-
           Repo.in_turn(Channel, channel.id, fn ->
             with :ok <- room(channel), do: {:ok, Repo.insert!(hook)}
           end) do
      logged(user, channel, "created", name)
      {:ok, hook, secret}
    end
  end

  @doc "Renames a webhook."
  def rename(%User{} = user, id, name) do
    with {:ok, hook, channel} <- managed(user, id),
         {:ok, name} <- name_ok(name) do
      hook = hook |> Ecto.Changeset.change(name: name) |> Repo.update!()
      Moderation.changed(channel.community_id)
      {:ok, hook}
    end
  end

  @doc "Sets (or, with nil, removes) a webhook's picture: WebP, as a profile's."
  def set_avatar(%User{} = user, id, image) do
    with {:ok, hook, channel} <- managed(user, id),
         :ok <- if(is_nil(image), do: :ok, else: Profiles.check_avatar(image)) do
      version = if image, do: Profiles.next_picture_version(hook.avatar_version), else: nil

      hook =
        hook |> Ecto.Changeset.change(avatar: image, avatar_version: version) |> Repo.update!()

      Moderation.changed(channel.community_id)
      {:ok, hook}
    end
  end

  @doc "A new secret for a webhook: the old link stops working. `{:ok, hook, secret}`."
  def renew(%User{} = user, id) do
    with {:ok, hook, channel} <- managed(user, id) do
      secret = new_secret()
      # Who renews it is who holds the link from now on.
      hook =
        hook
        |> Ecto.Changeset.change(token_hash: hash(secret), created_by: user.id, stopped_at: nil)
        |> Repo.update!()

      logged(user, channel, "renewed", hook.name)
      {:ok, hook, secret}
    end
  end

  @doc """
  Stops the links `user_id` holds in a community they were removed or banned
  from (ADR 0205): a link needs no account. The webhooks stay, marked, until
  a moderator makes a new link.
  """
  def stop_of(community_id, user_id) do
    Repo.update_all(
      from(h in Hook,
        join: ch in Channel,
        on: ch.id == h.channel_id,
        where:
          ch.community_id == ^community_id and h.created_by == ^user_id and is_nil(h.stopped_at)
      ),
      set: [stopped_at: DateTime.utc_now()]
    )

    :ok
  end

  @doc "Deletes a webhook. Its posts stay, under the name they were posted with."
  def delete(%User{} = user, id) do
    with {:ok, hook, channel} <- managed(user, id),
         :ok <- Repo.remove(hook) do
      logged(user, channel, "deleted", hook.name)
      :ok
    end
  end

  @doc "A webhook's picture, for the members of its community."
  def avatar(%User{} = user, id) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         %Hook{avatar: image} = hook when is_binary(image) <- Repo.get(Hook, id),
         {:ok, _, _} <- Communities.authorize_channel(user, hook.channel_id, :view) do
      {:ok, image}
    else
      _ -> {:error, :not_found}
    end
  end

  @doc """
  Posts through a webhook (`id` and the link's `secret`) with a Discord-like
  body. `{:ok, message}`; a wrong or renewed link is `:not_found`, as one
  that never existed.
  """
  def execute(id, secret, body) when is_map(body) do
    with {:ok, hook} <- by_secret(id, secret),
         :ok <- pace(hook),
         {:ok, post} <- post_of(hook, body),
         %Channel{} = channel <- Repo.get(Channel, hook.channel_id),
         :ok <- holder_may_write(hook, channel) do
      message =
        Repo.insert!(
          %Message{
            channel_id: channel.id,
            encryption: "webhook",
            content: post.text,
            key_version: nil,
            webhook_id: hook.id,
            webhook_name: post.name,
            embed: post.embed
          },
          log: false
        )

      Repo.update_all(from(h in Hook, where: h.id == ^hook.id),
        set: [last_used_at: DateTime.utc_now()]
      )

      message = %{message | author: nil, webhook_avatar: hook.avatar_version}
      Events.broadcast(channel.community_id, "message_created", Messaging.to_payload(message))
      Nosilence.Metrics.count("messages")
      {:ok, message}
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  def execute(_id, _secret, _body), do: {:error, {:invalid, "content"}}

  @doc "Pictures of webhooks, by id, for the messages shown (`%{id => version}`)."
  def avatar_versions([]), do: %{}

  def avatar_versions(ids) do
    Repo.all(
      from h in Hook,
        where: h.id in ^Enum.uniq(ids) and not is_nil(h.avatar_version),
        select: {h.id, h.avatar_version}
    )
    |> Map.new()
  end

  @doc "A webhook as its channel's settings show it (never the secret)."
  def to_payload(%Hook{} = h) do
    %{
      id: h.id,
      channel_id: h.channel_id,
      name: h.name,
      avatar: h.avatar_version,
      created_at: h.inserted_at,
      last_used_at: h.last_used_at,
      stopped: not is_nil(h.stopped_at)
    }
  end

  ## The post

  defp post_of(hook, body) do
    text = if is_binary(body["content"]), do: String.trim(body["content"]), else: ""

    with {:ok, text} <- text_ok(text),
         {:ok, embed} <- embed_of(body["embeds"]),
         true <- (text != "" or embed != nil) || {:error, {:invalid, "content"}} do
      {:ok, %{text: text, embed: embed, name: name_of(body["username"], hook.name)}}
    end
  end

  defp text_ok(text) do
    if String.length(text) <= Messaging.max_message_length(),
      do: {:ok, text},
      else: {:error, {:invalid, "content"}}
  end

  # The post's own name for this message, if it gave a fitting one.
  defp name_of(name, fallback) when is_binary(name) do
    case String.trim(name) do
      "" -> fallback
      name -> String.slice(name, 0, @max_name)
    end
  end

  defp name_of(_name, fallback), do: fallback

  # The first card: a title, a description, a link (http or https) and a colour.
  defp embed_of([first | _]) when is_map(first) do
    embed =
      %{
        "title" => clip(first["title"], @max_title),
        "description" => clip(first["description"], @max_description),
        "url" => link(first["url"]),
        "color" => colour(first["color"])
      }
      |> Map.reject(fn {_, v} -> is_nil(v) end)

    if embed["title"] || embed["description"], do: {:ok, embed}, else: {:ok, nil}
  end

  defp embed_of(nil), do: {:ok, nil}
  defp embed_of([]), do: {:ok, nil}
  defp embed_of(_), do: {:error, {:invalid, "embeds"}}

  defp clip(text, max) when is_binary(text) do
    case String.trim(text) do
      "" -> nil
      text -> String.slice(text, 0, max)
    end
  end

  defp clip(_text, _max), do: nil

  defp link(url) when is_binary(url) and byte_size(url) <= @max_url do
    case URI.parse(url) do
      %URI{scheme: scheme, host: host} when scheme in ["http", "https"] and is_binary(host) ->
        url

      _ ->
        nil
    end
  end

  defp link(_url), do: nil

  defp colour(c) when is_integer(c) and c in 0..0xFFFFFF, do: c
  defp colour(_c), do: nil

  ## Helpers

  # A timeout also holds for the links someone made (ADR 0205).
  defp holder_may_write(%Hook{created_by: nil}, _channel), do: :ok

  defp holder_may_write(hook, channel) do
    member =
      Repo.get_by(Communities.Membership,
        community_id: channel.community_id,
        user_id: hook.created_by
      )

    if member && Moderation.timed_out?(member),
      do: {:error, {:timed_out, member.timed_out_until}},
      else: :ok
  end

  defp by_secret(id, secret) when is_binary(secret) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         %Hook{stopped_at: nil} = hook <- Repo.get(Hook, id),
         true <- Plug.Crypto.secure_compare(hook.token_hash, hash(secret)) do
      {:ok, hook}
    else
      _ -> {:error, :not_found}
    end
  end

  defp by_secret(_id, _secret), do: {:error, :not_found}

  defp pace(hook) do
    case RateLimit.hit(:webhook, hook.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :sending_too_fast, ms}
    end
  end

  defp managed(user, id) do
    with {:ok, id} <- Ecto.UUID.cast(id),
         %Hook{} = hook <- Repo.get(Hook, id),
         {:ok, channel, _} <-
           Communities.authorize_channel(user, hook.channel_id, :manage_webhooks) do
      {:ok, hook, channel}
    else
      {:error, :forbidden} -> {:error, :forbidden}
      _ -> {:error, :not_found}
    end
  end

  defp name_ok(name) do
    case Nosilence.Words.optional(name, @max_name) do
      {:ok, name} when is_binary(name) -> {:ok, name}
      _ -> {:error, {:invalid, "name"}}
    end
  end

  defp room(channel) do
    count = Repo.aggregate(from(h in Hook, where: h.channel_id == ^channel.id), :count)
    if count < @max_per_channel, do: :ok, else: {:error, :too_many_webhooks}
  end

  # 32 random bytes, URL-safe: the secret part of the link.
  defp new_secret, do: Base.url_encode64(:crypto.strong_rand_bytes(32), padding: false)
  defp hash(secret), do: :crypto.hash(:sha256, secret)

  defp logged(user, channel, change, name) do
    Moderation.record(channel.community_id, user, nil, "webhook", nil, %{
      change: change,
      name: name,
      channel: channel.name
    })
  end
end
