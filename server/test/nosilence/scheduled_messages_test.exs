# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ScheduledMessagesTest do
  use NosilenceWeb.ConnCase, async: true

  import Ecto.Query
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Events, Repo, ScheduledMessages, Social}
  alias Nosilence.Communities.Community
  alias Nosilence.Messaging.Message
  alias Nosilence.ScheduledMessages.Entry
  alias Nosilence.Social.ConversationMessage

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    stranger = confirmed_user_fixture(%{"display_name" => "Stranger"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member, stranger: stranger})
  end

  defp later(seconds), do: DateTime.utc_now() |> DateTime.add(seconds) |> DateTime.to_iso8601()

  defp in_channel(channel_id, text, params \\ %{}) do
    Map.merge(
      %{
        "channel_id" => channel_id,
        "key_version" => channel_key(channel_id),
        "send_at" => later(3600)
      },
      params
    )
    |> then(&{text, &1})
  end

  defp schedule(user, {text, params}), do: ScheduledMessages.schedule(user, text, params)

  # Makes the user's scheduled messages due, as time passing would.
  defp due(user, ago \\ 1) do
    past = DateTime.add(DateTime.utc_now(), -ago)
    Repo.update_all(from(s in Entry, where: s.author_id == ^user.id), set: [send_at: past])
  end

  defp channel_texts(channel_id),
    do:
      Repo.all(
        from m in Message, where: m.channel_id == ^channel_id, order_by: m.seq, select: m.content
      )

  test "a member schedules a message; it waits, then goes once as theirs, with its mentions",
       ctx do
    ch = ctx.text_channel.id
    {:ok, original} = send_text(ctx.owner, ch, "game night?")
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))

    assert {:ok, entry} =
             schedule(
               ctx.member,
               in_channel(ch, "count me in", %{
                 "mentions" => [ctx.owner.id],
                 "reply_to" => original.id,
                 "search_tokens" => ["abcdefghijk"]
               })
             )

    assert_receive %Phoenix.Socket.Broadcast{event: "scheduled_changed"}

    assert [%{id: id, community_id: community_id, reply_to: reply_to, held: nil} = listed] =
             ScheduledMessages.list(ctx.member)

    assert id == entry.id and community_id == ctx.community.id and reply_to == original.id

    # The answer to who scheduled or changed it says the same (ADR 0215).
    assert ScheduledMessages.to_payload(entry) == listed
    assert Base.decode64!(listed.ciphertext) == "count me in"
    assert ScheduledMessages.list(ctx.owner) == []

    # Not yet.
    assert ScheduledMessages.tick() == 0
    assert channel_texts(ch) == ["game night?"]

    due(ctx.member)
    assert ScheduledMessages.tick() == 1
    assert_receive %Phoenix.Socket.Broadcast{event: "scheduled_sent", payload: %{late: false}}
    assert channel_texts(ch) == ["game night?", "count me in"]

    sent = Repo.one(from m in Message, where: m.content == ^"count me in")
    assert sent.author_id == ctx.member.id
    assert sent.reply_to_id == original.id
    assert sent.mentions == [ctx.owner.id]
    assert sent.search_tokens == ["abcdefghijk"]

    # Gone: never twice.
    assert ScheduledMessages.list(ctx.member) == []
    assert ScheduledMessages.tick() == 0
    assert length(channel_texts(ch)) == 2
  end

  test "what may be scheduled, where and when", ctx do
    ch = ctx.text_channel.id

    assert {:error, :not_found} = schedule(ctx.stranger, in_channel(ch, "hi"))

    assert {:error, {:invalid, "send_at"}} =
             schedule(ctx.member, in_channel(ch, "hi", %{"send_at" => later(-5)}))

    assert {:error, {:invalid, "send_at"}} =
             schedule(ctx.member, in_channel(ch, "hi", %{"send_at" => later(400 * 86_400)}))

    assert {:error, {:invalid, "attachments"}} =
             schedule(ctx.member, in_channel(ch, "hi", %{"attachments" => [%{"id" => "x"}]}))

    assert {:error, {:invalid, "poll"}} =
             schedule(ctx.member, in_channel(ch, "hi", %{"poll" => %{"options" => 2}}))

    assert {:error, :stale_key} =
             schedule(ctx.member, in_channel(ch, "hi", %{"key_version" => 99}))

    assert {:error, {:invalid, "thread"}} =
             schedule(ctx.member, in_channel(ch, "hi", %{"thread" => Ecto.UUID.generate()}))

    assert {:error, {:invalid, "channel_id"}} = ScheduledMessages.schedule(ctx.member, "hi", %{})

    # As a browser sends it: milliseconds, Z.
    browser =
      DateTime.utc_now()
      |> DateTime.add(600)
      |> DateTime.truncate(:millisecond)
      |> DateTime.to_iso8601()

    assert {:ok, _} = schedule(ctx.member, in_channel(ch, "hi", %{"send_at" => browser}))

    # A thread of the channel.
    {:ok, root} = send_text(ctx.owner, ch, "plans")
    assert {:ok, _} = schedule(ctx.member, in_channel(ch, "in thread", %{"thread" => root.id}))
    due(ctx.member)
    assert ScheduledMessages.tick() == 2

    assert Repo.one(from m in Message, where: m.content == ^"in thread", select: m.thread_id) ==
             root.id

    # Fifty at most.
    for i <- 1..ScheduledMessages.max_pending(),
        do:
          Repo.insert!(%Entry{
            author_id: ctx.owner.id,
            channel_id: ch,
            content: "#{i}",
            key_version: 1,
            send_at: DateTime.add(DateTime.utc_now(), 3600)
          })

    assert {:error, :too_many_scheduled} = schedule(ctx.owner, in_channel(ch, "one more"))
  end

  test "edited, moved, sent now or taken back, by its author only", ctx do
    ch = ctx.text_channel.id
    {:ok, entry} = schedule(ctx.member, in_channel(ch, "draft", %{"mentions" => [ctx.owner.id]}))

    assert {:error, :not_found} =
             ScheduledMessages.update(ctx.owner, entry.id, "mine now", %{
               "key_version" => channel_key(ch)
             })

    assert {:ok, edited} =
             ScheduledMessages.update(ctx.member, entry.id, "final words", %{
               "key_version" => channel_key(ch),
               "mentions" => [],
               "send_at" => later(7200)
             })

    assert edited.content == "final words"
    # The mentions follow the new text.
    assert edited.params["mentions"] == []
    assert DateTime.diff(edited.send_at, entry.send_at) > 3000

    assert {:error, {:invalid, "send_at"}} =
             ScheduledMessages.update(ctx.member, entry.id, nil, %{"send_at" => later(-1)})

    assert :ok = ScheduledMessages.send_now(ctx.member, entry.id)
    assert channel_texts(ch) == ["final words"]
    assert {:error, :not_found} = ScheduledMessages.send_now(ctx.member, entry.id)

    {:ok, other} = schedule(ctx.member, in_channel(ch, "never mind"))
    assert {:error, :not_found} = ScheduledMessages.cancel(ctx.owner, other.id)
    assert :ok = ScheduledMessages.cancel(ctx.member, other.id)
    assert ScheduledMessages.list(ctx.member) == []
  end

  test "a new key meanwhile holds it until the author's app seals it again; then it goes late",
       ctx do
    ch = ctx.text_channel.id

    {:ok, entry} =
      schedule(ctx.member, in_channel(ch, "old key", %{"mentions" => [ctx.owner.id]}))

    # Someone left: the next message needs a new key.
    Repo.update_all(from(c in Community, where: c.id == ^ctx.community.id),
      set: [key_rotation_needed: true]
    )

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
    due(ctx.member, 120)
    assert ScheduledMessages.tick() == 1
    assert_receive %Phoenix.Socket.Broadcast{event: "scheduled_changed"}
    assert [%{held: "key"}] = ScheduledMessages.list(ctx.member)
    assert channel_texts(ch) == []

    # Held ones wait for the app, not the worker.
    assert ScheduledMessages.tick() == 0

    # The app seals it again with the new key: its time has passed, so it goes.
    assert {:ok, _} =
             ScheduledMessages.update(ctx.member, entry.id, "new key", %{
               "key_version" => channel_key(ch)
             })

    assert_receive %Phoenix.Socket.Broadcast{event: "scheduled_sent", payload: %{late: true}}
    assert channel_texts(ch) == ["new key"]
    # Sealed again without mentions: they stayed.
    assert Repo.one(from m in Message, where: m.channel_id == ^ch, select: m.mentions) == [
             ctx.owner.id
           ]

    assert ScheduledMessages.list(ctx.member) == []
  end

  test "one that can no longer go is held as failed, with why", ctx do
    ch = ctx.text_channel.id
    {:ok, original} = send_text(ctx.owner, ch, "question")

    {:ok, _} =
      schedule(ctx.member, in_channel(ch, "answer", %{"reply_to" => original.id}))

    {:ok, _} = schedule(ctx.member, in_channel(ch, "bye"))

    Repo.update_all(from(m in Message, where: m.id == ^original.id),
      set: [deleted_at: DateTime.utc_now()]
    )

    :ok = Communities.leave_community(ctx.member, ctx.community.id)

    due(ctx.member)
    assert ScheduledMessages.tick() == 2
    problems = ScheduledMessages.list(ctx.member) |> Enum.map(&{&1.held, &1.problem})
    assert problems == [{"failed", "not_allowed"}, {"failed", "not_allowed"}]
    assert channel_texts(ch) == ["question"]
  end

  test "in a conversation; gone with the conversation's member leaving it", ctx do
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)
    key = conversation_key(c.id)

    assert {:error, :not_found} =
             ScheduledMessages.schedule(ctx.stranger, "psst", %{
               "conversation_id" => c.id,
               "key_version" => key,
               "send_at" => later(60)
             })

    assert {:ok, _} =
             ScheduledMessages.schedule(ctx.member, "see you", %{
               "conversation_id" => c.id,
               "key_version" => key,
               "send_at" => later(60)
             })

    assert [%{conversation_id: cid, community_id: nil}] = ScheduledMessages.list(ctx.member)
    assert cid == c.id

    due(ctx.member)
    assert ScheduledMessages.tick() == 1

    assert Repo.one(
             from m in ConversationMessage,
               where: m.conversation_id == ^c.id,
               select: {m.author_id, m.content}
           ) == {ctx.member.id, "see you"}
  end

  test "the API", ctx do
    ch = ctx.text_channel.id

    conn =
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(ctx.member))

    body =
      sealed_body(ch, "from the api", %{channel_id: ch, send_at: later(600), mentions: []})

    assert %{"scheduled" => %{"id" => id, "held" => nil, "ciphertext" => ciphertext}} =
             conn |> post("/api/scheduled", body) |> json_response(201)

    assert Base.decode64!(ciphertext) == "from the api"

    assert %{"scheduled" => [%{"id" => ^id}]} =
             conn |> get("/api/scheduled") |> json_response(200)

    assert %{"scheduled" => %{"ciphertext" => edited}} =
             conn
             |> patch("/api/scheduled/#{id}", sealed_body(ch, "edited", %{}))
             |> json_response(200)

    assert Base.decode64!(edited) == "edited"
    assert conn |> post("/api/scheduled/#{id}/send") |> response(204)
    assert channel_texts(ch) == ["edited"]
    assert conn |> delete("/api/scheduled/#{id}") |> response(404)

    assert %{"error" => "invalid send_at"} =
             conn
             |> post("/api/scheduled", %{body | send_at: later(-60)})
             |> json_response(422)
  end

  test "one that breaks is set aside, and those after it still go (ADR 0183)", ctx do
    ch = ctx.text_channel.id
    {:ok, broken} = schedule(ctx.member, in_channel(ch, "broken"))
    {:ok, _} = schedule(ctx.owner, in_channel(ch, "fine"))
    due(ctx.member, 60)
    due(ctx.owner)
    # Not what sending expects: it raises.
    Repo.update_all(from(s in Entry, where: s.id == ^broken.id),
      set: [params: %{"mentions" => 7}]
    )

    ExUnit.CaptureLog.capture_log(fn -> assert ScheduledMessages.tick() == 2 end)
    assert length(channel_texts(ch)) == 1
    assert %Entry{held: "failed", problem: "failed"} = Repo.get(Entry, broken.id)
    assert ScheduledMessages.tick() == 0
  end
end
