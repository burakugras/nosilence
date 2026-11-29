# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Search do
  @moduledoc """
  Message search (ADR 0025), newest first: in the text channels of a
  community, or in the user's conversations.

  Each word of the query matches the start of a word in a message, with
  Turkish letters folded (`kisi` finds "kişiler", `gel` finds "geliyorum" and
  "gelmek"). `from:@username` keeps one author; in a community, `in:#channel`
  keeps one channel. People the user blocked are left out (ADR 0019).

  The server can do this only while text is not end-to-end encrypted. The app
  asks through one search interface, so when text is encrypted the search can
  move to the device without the screens changing (see the ADR).
  """
  import Ecto.Query

  alias Nosilence.Accounts.User
  alias Nosilence.{Communities, Messaging, Repo, Social}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.ConversationMessage

  @page 25
  @max_terms 8
  @max_query 200

  # The same folding as the database's `nosilence_search_vector` (see the migration).
  @fold %{
    "İ" => "i",
    "I" => "i",
    "ı" => "i",
    "Ç" => "c",
    "ç" => "c",
    "Ğ" => "g",
    "ğ" => "g",
    "Ö" => "o",
    "ö" => "o",
    "Ş" => "s",
    "ş" => "s",
    "Ü" => "u",
    "ü" => "u",
    "Â" => "a",
    "â" => "a",
    "Î" => "i",
    "î" => "i",
    "Û" => "u",
    "û" => "u"
  }
  @filter ~r/(?:^|\s)(from|in):\s*[@#]?([\p{L}\p{N}_.\-]+)/u

  @doc """
  Words and filters of a query: `%{terms: [...], from: username | nil,
  in: channel name | nil}`, or `{:error, {:invalid, "q"}}` when it asks for
  nothing.
  """
  def parse(q) when is_binary(q) do
    q = String.slice(q, 0, @max_query)
    filters = Map.new(Regex.scan(@filter, q), fn [_, key, value] -> {key, value} end)

    terms =
      Regex.replace(@filter, q, " ")
      |> fold()
      |> String.split(~r/[^\p{L}\p{N}]+/u, trim: true)
      |> Enum.uniq()
      |> Enum.take(@max_terms)

    search = %{terms: terms, from: filters["from"], in: filters["in"]}
    if asks_nothing?(search), do: {:error, {:invalid, "q"}}, else: {:ok, search}
  end

  def parse(_), do: {:error, {:invalid, "q"}}

  defp asks_nothing?(%{terms: [], from: nil, in: nil}), do: true
  defp asks_nothing?(_), do: false

  @doc "Turkish letters folded, then lower case: what the search index holds."
  def fold(text) do
    text
    |> String.replace(~r/[İIıÇçĞğÖöŞşÜüÂâÎîÛû]/u, &Map.fetch!(@fold, &1))
    |> String.downcase()
  end

  @doc """
  Messages in the community's text channels: `{:ok, %{messages: [...],
  has_more: boolean}}`, each with its channel preloaded. `before` is the id of
  the last message of the previous page.
  """
  def in_community(%User{} = user, community_id, q, before \\ nil) do
    with {:ok, _membership} <- Communities.authorize(user, community_id, :view),
         {:ok, search} <- parse(q),
         :ok <- allowed(user),
         {:ok, cursor} <- cursor("messages", before) do
      query =
        from(m in "messages",
          join: c in "channels",
          on: c.id == m.channel_id,
          where: c.community_id == type(^community_id, Ecto.UUID) and c.kind == "text"
        )
        |> in_channel(search.in)

      {:ok, page(query, Message, search, user, cursor, [:author, :channel])}
    end
  end

  @doc "Messages in the user's conversations, like `in_community/4` (no `in:`)."
  def in_conversations(%User{} = user, q, before \\ nil) do
    with {:ok, search} <- parse(q),
         search = %{search | in: nil},
         :ok <- if(asks_nothing?(search), do: {:error, {:invalid, "q"}}, else: :ok),
         :ok <- allowed(user),
         {:ok, cursor} <- cursor("conversation_messages", before) do
      query =
        from(m in "conversation_messages",
          join: cm in "conversation_members",
          on: cm.conversation_id == m.conversation_id,
          where: cm.user_id == type(^user.id, Ecto.UUID)
        )

      {:ok, page(query, ConversationMessage, search, user, cursor, [:author])}
    end
  end

  # Finds the page's ids without loading the index (the query is schemaless,
  # as the search column is not part of the schemas), then loads the messages.
  defp page(query, schema, search, user, cursor, preloads) do
    ids =
      query
      |> words(search.terms)
      |> author(search.from)
      |> not_blocked(Social.blocked_ids(user.id))
      |> before(cursor)
      |> order_by([m], desc: m.inserted_at, desc: m.id)
      |> limit(^(@page + 1))
      |> select([m], type(m.id, Ecto.UUID))
      # `log: false`: the query log would print the searched words.
      |> Repo.all(log: false)

    shown = Enum.take(ids, @page)

    found =
      Map.new(
        Repo.all(from(m in schema, where: m.id in ^shown, preload: ^preloads)),
        &{&1.id, &1}
      )

    messages =
      shown
      |> Enum.flat_map(&List.wrap(found[&1]))
      |> Messaging.with_reply_previews(schema)

    %{messages: messages, has_more: length(ids) > @page}
  end

  defp words(query, []), do: query

  defp words(query, terms) do
    # Terms are letters and digits only, so they are safe inside the quotes.
    tsquery = Enum.map_join(terms, " & ", &"'#{&1}':*")
    where(query, [m], fragment("? @@ to_tsquery('simple', ?)", m.search, ^tsquery))
  end

  defp author(query, nil), do: query

  defp author(query, username) do
    from([m] in query,
      join: u in "users",
      on: u.id == m.author_id,
      where: u.username == ^String.downcase(username)
    )
  end

  defp in_channel(query, nil), do: query

  # Compared folded on both sides, so `in:#iletisim` finds "İletişim".
  defp in_channel(query, name) do
    where(
      query,
      [_m, c],
      fragment("lower(translate(?, 'İIıÇçĞğÖöŞşÜüÂâÎîÛû', 'iiiccggoossuuaaiiuu'))", c.name) ==
        ^fold(name)
    )
  end

  defp not_blocked(query, []), do: query

  defp not_blocked(query, blocked) do
    where(
      query,
      [m],
      is_nil(m.author_id) or m.author_id not in type(^blocked, {:array, Ecto.UUID})
    )
  end

  defp before(query, nil), do: query

  defp before(query, {at, id}) do
    where(
      query,
      [m],
      m.inserted_at < ^at or (m.inserted_at == ^at and m.id < type(^id, Ecto.UUID))
    )
  end

  defp cursor(_table, nil), do: {:ok, nil}

  defp cursor(table, before) do
    with {:ok, id} <- Ecto.UUID.cast(before),
         at when not is_nil(at) <-
           Repo.one(from(m in table, where: m.id == type(^id, Ecto.UUID), select: m.inserted_at)) do
      {:ok, {at, id}}
    else
      _ -> {:error, {:invalid, "before"}}
    end
  end

  defp allowed(user) do
    case Nosilence.RateLimit.hit(:search, user.id) do
      :ok -> :ok
      {:error, :rate_limited, ms} -> {:error, :rate_limited, :search, ms}
    end
  end
end
