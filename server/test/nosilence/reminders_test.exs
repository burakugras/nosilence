# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.RemindersTest do
  use NosilenceWeb.ConnCase, async: true

  import Ecto.Query
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Events, Inbox, Reminders, Repo, Social}
  alias Nosilence.Messaging.Message
  alias Nosilence.Reminders.Entry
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

  # Makes the user's reminders due, as time passing would.
  defp due(user) do
    past = DateTime.add(DateTime.utc_now(), -1)
    Repo.update_all(from(r in Entry, where: r.user_id == ^user.id), set: [remind_at: past])
  end

  defp texts(page), do: Enum.map(page.items, &{&1.kind, Base.decode64!(&1.message.ciphertext)})

  test "a reader sets, moves and cancels a reminder; the time must be ahead, within a year",
       ctx do
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, "pay the server")
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))

    assert :ok = Reminders.set(ctx.member, "channel", m.id, later(3600))
    assert_receive %Phoenix.Socket.Broadcast{event: "reminders_changed"}
    assert [%{kind: "channel", id: id, at: at}] = Reminders.pending(ctx.member)
    assert id == m.id

    # Set again: moved, still one.
    assert :ok = Reminders.set(ctx.member, "channel", m.id, later(7200))
    assert [%{at: moved}] = Reminders.pending(ctx.member)
    assert DateTime.compare(moved, at) == :gt

    assert {:error, {:invalid, "at"}} = Reminders.set(ctx.member, "channel", m.id, later(-60))

    assert {:error, {:invalid, "at"}} =
             Reminders.set(ctx.member, "channel", m.id, later(400 * 86_400))

    assert {:error, {:invalid, "at"}} = Reminders.set(ctx.member, "channel", m.id, "soon")
    assert {:error, {:invalid, "kind"}} = Reminders.set(ctx.member, "thread", m.id, later(60))
    assert {:error, :not_found} = Reminders.set(ctx.stranger, "channel", m.id, later(60))

    # As a browser sends it: milliseconds, Z.
    browser =
      DateTime.utc_now()
      |> DateTime.add(600)
      |> DateTime.truncate(:millisecond)
      |> DateTime.to_iso8601()

    assert :ok = Reminders.set(ctx.member, "channel", m.id, browser)

    assert :ok = Reminders.cancel(ctx.member, "channel", m.id)
    assert Reminders.pending(ctx.member) == []
  end

  test "due, it fires once: the devices hear it and the inbox has it, newest first", ctx do
    ch = ctx.text_channel.id
    {:ok, m} = send_text(ctx.owner, ch, "pay the server")
    {:ok, _} = send_text(ctx.owner, ch, "hey member", %{"mentions" => [ctx.member.id]})
    :ok = Inbox.mark_seen(ctx.member)
    assert Inbox.new_count(ctx.member) == 0

    :ok = Reminders.set(ctx.member, "channel", m.id, later(3600))
    assert Reminders.tick() == 0
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
    due(ctx.member)

    assert Reminders.tick() == 1

    assert_receive %Phoenix.Socket.Broadcast{
      event: "reminder_due",
      payload: %{kind: "channel", id: id}
    }

    assert id == m.id
    assert_receive %Phoenix.Socket.Broadcast{event: "inbox_new"}
    assert Reminders.tick() == 0
    assert Reminders.pending(ctx.member) == []

    # Fired after the mention came: first, though its message is older.
    {:ok, all} = Inbox.list(ctx.member)
    assert texts(all) == [{"reminder", "pay the server"}, {"mention", "hey member"}]
    [item | _] = all.items
    assert item.unread and item.place == "channel" and item.channel_name == ctx.text_channel.name
    assert %{at: _, fired_at: _} = item.reminder
    assert Inbox.new_count(ctx.member) == 1

    {:ok, only} = Inbox.list(ctx.member, %{"kind" => "reminders"})
    assert texts(only) == [{"reminder", "pay the server"}]

    :ok = Inbox.mark_seen(ctx.member)
    assert Inbox.new_count(ctx.member) == 0
    {:ok, unread} = Inbox.list(ctx.member, %{"kind" => "reminders", "unread" => "true"})
    assert unread.items == []

    # A page can start after a reminder.
    r = Repo.one(Entry)
    mark = Nosilence.PageMark.new(r.fired_at, r.id)
    assert {:ok, _} = Inbox.list(ctx.member, %{"before" => mark})
  end

  test "a direct conversation's message, for its members; gone with the message", ctx do
    username_fixture(ctx.owner, "owner")
    member = username_fixture(ctx.member, "member")
    {:ok, :requested} = Social.request_friend(ctx.owner, member)
    :ok = Social.accept_friend(ctx.member, ctx.owner.id)
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)

    m =
      Repo.insert!(%ConversationMessage{
        key_version: 1,
        conversation_id: c.id,
        author_id: ctx.owner.id,
        content: "address"
      })

    assert {:error, :not_found} = Reminders.set(ctx.stranger, "conversation", m.id, later(60))
    assert :ok = Reminders.set(ctx.member, "conversation", m.id, later(60))
    due(ctx.member)
    Reminders.tick()

    {:ok, page} = Inbox.list(ctx.member, %{"kind" => "reminders"})
    assert [%{place: "direct", conversation_id: cid}] = page.items
    assert cid == c.id

    Repo.delete!(m)
    {:ok, page} = Inbox.list(ctx.member, %{"kind" => "reminders"})
    assert page.items == []
  end

  test "at most so many waiting", ctx do
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, "one more")
    at = DateTime.add(DateTime.utc_now(), 3600)

    Repo.insert_all(
      Entry,
      for _ <- 1..Reminders.max_pending() do
        %{
          id: Ecto.UUID.generate(),
          user_id: ctx.member.id,
          message_id:
            Repo.insert!(%Message{
              key_version: 1,
              channel_id: ctx.text_channel.id,
              author_id: ctx.owner.id,
              content: "x"
            }).id,
          remind_at: at,
          inserted_at: DateTime.utc_now()
        }
      end
    )

    assert {:error, :too_many_reminders} = Reminders.set(ctx.member, "channel", m.id, later(60))
  end

  test "upcoming: the reminders not yet due, soonest first, as inbox items (ADR 0152)", ctx do
    ch = ctx.text_channel.id
    {:ok, rent} = send_text(ctx.owner, ch, "pay the rent")
    {:ok, server} = send_text(ctx.owner, ch, "pay the server")
    {:ok, gone} = send_text(ctx.owner, ch, "deleted later")
    :ok = Reminders.set(ctx.member, "channel", rent.id, later(7200))
    :ok = Reminders.set(ctx.member, "channel", server.id, later(600))
    :ok = Reminders.set(ctx.member, "channel", gone.id, later(900))
    :ok = Reminders.set(ctx.owner, "channel", rent.id, later(60))

    Repo.update_all(from(m in Message, where: m.id == ^gone.id),
      set: [deleted_at: DateTime.utc_now()]
    )

    items = Inbox.upcoming(ctx.member)

    assert Enum.map(items, &Base.decode64!(&1.message.ciphertext)) == [
             "pay the server",
             "pay the rent"
           ]

    assert [
             %{place: "channel", kind: "reminder", unread: false, channel_name: _, reminder: r}
             | _
           ] =
             items

    assert r.fired_at == nil
    # Nobody else's, and none that fired.
    assert Enum.map(Inbox.upcoming(ctx.owner), & &1.message.id) == [rent.id]
    due(ctx.member)
    Reminders.tick()
    assert Inbox.upcoming(ctx.member) == []
    {:ok, page} = Inbox.list(ctx.member, %{"kind" => "reminders"})
    assert length(page.items) == 2

    # Out of the community, its reminders are not shown.
    :ok = Reminders.set(ctx.member, "channel", rent.id, later(600))

    Repo.delete_all(
      from(m in Nosilence.Communities.Membership,
        where: m.user_id == ^ctx.member.id and m.community_id == ^ctx.community.id
      )
    )

    assert Inbox.upcoming(ctx.member) == []
  end

  test "the API", ctx do
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, "pay the server")

    conn =
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(ctx.member))

    assert conn
           |> put("/api/reminders", %{kind: "channel", id: m.id, at: later(600)})
           |> response(204)

    assert [%{"kind" => "channel", "id" => id}] =
             conn |> get("/api/reminders") |> json_response(200) |> Map.fetch!("reminders")

    assert id == m.id

    assert %{"error" => _} =
             conn
             |> put("/api/reminders", %{kind: "channel", id: m.id, at: later(-10)})
             |> json_response(422)

    :ok = Reminders.set(ctx.member, "channel", m.id, later(600))

    assert [
             %{
               "kind" => "reminder",
               "message" => %{"id" => ^id},
               "reminder" => %{"fired_at" => nil}
             }
           ] =
             conn |> get("/api/reminders/upcoming") |> json_response(200) |> Map.fetch!("items")

    assert conn |> delete("/api/reminders", %{kind: "channel", id: m.id}) |> response(204)
    assert conn |> get("/api/reminders") |> json_response(200) == %{"reminders" => []}
  end
end
