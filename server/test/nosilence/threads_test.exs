# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ThreadsTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Events, Messaging, Repo, Search}
  alias Nosilence.Messaging.Message

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    :ok = join_fixture(owner, fixture.community, other)
    Map.merge(fixture, %{owner: owner, member: member, other: other})
  end

  defp say(ctx, by, text, params \\ %{}) do
    {:ok, m} = send_text(by, ctx.text_channel.id, text, params)
    m
  end

  defp reply(ctx, by, root, text, params \\ %{}),
    do: say(ctx, by, text, Map.put(params, "thread", root.id))

  defp page(ctx, user, opts \\ %{}) do
    {:ok, page} = Messaging.list_messages(user, ctx.text_channel.id, opts)
    page
  end

  defp summary(ctx, user, root) do
    page(ctx, user).messages |> Enum.find(&(&1.id == root.id)) |> Map.get(:thread_summary)
  end

  defp unread(ctx, user),
    do: Messaging.unread_counts(user, [ctx.text_channel.id])[ctx.text_channel.id]

  defp mentions(ctx, user),
    do: Messaging.mention_counts(user, [ctx.text_channel.id])[ctx.text_channel.id]

  describe "replies" do
    test "stay out of the channel's flow and its unread count", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))
      r1 = reply(ctx, ctx.member, root, "Saturday")
      root_id = root.id

      assert_receive %Phoenix.Socket.Broadcast{
        event: "message_created",
        payload: %{thread_id: ^root_id}
      }

      reply(ctx, ctx.other, root, "Sunday")

      assert [%{id: ^root_id}] = page(ctx, ctx.owner).messages
      assert unread(ctx, ctx.owner) == 0

      thread = page(ctx, ctx.owner, %{"thread" => root.id})
      assert thread.root.id == root.id
      assert Enum.map(thread.messages, & &1.content) == ["Saturday", "Sunday"]

      around = page(ctx, ctx.owner, %{"thread" => root.id, "around" => r1.id})
      assert length(around.messages) == 2

      assert %{replies: 2, following: true, unread: 2} = summary(ctx, ctx.owner, root)
      assert %{replies: 2, following: true, unread: 0} = summary(ctx, ctx.other, root)
    end

    test "only hang from a message of the channel's own flow", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      r = reply(ctx, ctx.member, root, "Saturday")

      assert {:error, {:invalid, "thread"}} =
               send_text(ctx.member, ctx.text_channel.id, "deeper", %{"thread" => r.id})

      assert {:error, {:invalid, "thread"}} =
               send_text(ctx.member, ctx.text_channel.id, "x", %{"thread" => Ecto.UUID.generate()})

      assert {:error, {:invalid, "thread"}} =
               send_text(ctx.member, ctx.text_channel.id, "x", %{"thread" => 5})

      other = say(ctx, ctx.owner, "Elsewhere")

      assert {:error, {:invalid, "reply_to"}} =
               send_text(ctx.member, ctx.text_channel.id, "x", %{
                 "thread" => root.id,
                 "reply_to" => other.id
               })

      assert {:error, {:invalid, "reply_to"}} =
               send_text(ctx.member, ctx.text_channel.id, "x", %{"reply_to" => r.id})

      assert %Message{} = reply(ctx, ctx.other, root, "x", %{"reply_to" => r.id})
      assert %Message{} = reply(ctx, ctx.other, root, "y", %{"reply_to" => root.id})
    end

    test "cannot be pinned; the channel's read position ignores them", ctx do
      root = say(ctx, ctx.member, "Plans?")
      r = reply(ctx, ctx.member, root, "Saturday")
      assert {:error, :not_found} = Messaging.pin(ctx.owner, r.id, true)
      assert {:error, :not_found} = Messaging.mark_read(ctx.owner, ctx.text_channel.id, r.id)
      assert :ok = Messaging.pin(ctx.owner, root.id, true)
    end

    test "are found by search", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      r = reply(ctx, ctx.member, root, "Saturday", %{"search_tokens" => ["AAAAAAAAAAA"]})
      version = r.key_version

      {:ok, %{messages: [found]}} =
        Search.in_community(ctx.owner, ctx.community.id, "", %{
          to_string(version) => ["AAAAAAAAAAA"]
        })

      assert %{id: id, thread_id: thread} = Messaging.to_payload(found)
      assert id == r.id and thread == root.id
    end
  end

  describe "following" do
    test "the first message's author, writers and the named follow", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      reply(ctx, ctx.member, root, "Saturday")

      assert %{following: true, unread: 1} = summary(ctx, ctx.owner, root)
      assert %{following: true, unread: 0} = summary(ctx, ctx.member, root)
      assert %{following: false, unread: 0} = summary(ctx, ctx.other, root)

      named = reply(ctx, ctx.member, root, "@Other?", %{"mentions" => [ctx.other.id]})
      assert %{following: true, unread: 1} = summary(ctx, ctx.other, root)
      assert mentions(ctx, ctx.other) == 1

      assert {:ok, page} = Messaging.list_messages(ctx.other, ctx.text_channel.id)
      assert page.threads_unread == 1

      :ok = Messaging.mark_thread_read(ctx.other, ctx.text_channel.id, root.id, named.id)
      assert %{unread: 0} = summary(ctx, ctx.other, root)
      assert mentions(ctx, ctx.other) == 0
    end

    test "stopping and starting again", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      reply(ctx, ctx.member, root, "Saturday")

      :ok = Messaging.follow_thread(ctx.owner, ctx.text_channel.id, root.id, false)
      reply(ctx, ctx.member, root, "Sunday")
      assert %{following: false, unread: 0} = summary(ctx, ctx.owner, root)

      :ok = Messaging.follow_thread(ctx.other, ctx.text_channel.id, root.id, true)
      assert %{following: true, unread: 0} = summary(ctx, ctx.other, root)
      reply(ctx, ctx.member, root, "Monday")
      assert %{following: true, unread: 1} = summary(ctx, ctx.other, root)

      # Writing in it follows again.
      reply(ctx, ctx.owner, root, "Fine")
      assert %{following: true, unread: 0} = summary(ctx, ctx.owner, root)

      assert {:error, :not_found} =
               Messaging.follow_thread(ctx.owner, ctx.text_channel.id, Ecto.UUID.generate(), true)
    end

    test "everyone/here in a thread reach only its followers", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      reply(ctx, ctx.owner, root, "@everyone", %{"mention" => "everyone"})
      assert mentions(ctx, ctx.member) == 0

      :ok = Messaging.follow_thread(ctx.member, ctx.text_channel.id, root.id, true)
      reply(ctx, ctx.owner, root, "@everyone again", %{"mention" => "everyone"})
      assert mentions(ctx, ctx.member) == 1
    end

    test "the community's latest threads list, with unread", ctx do
      a = say(ctx, ctx.owner, "A")
      b = say(ctx, ctx.owner, "B")
      say(ctx, ctx.owner, "No thread")
      reply(ctx, ctx.member, b, "1")
      reply(ctx, ctx.member, a, "2")

      {:ok, threads} = Messaging.list_threads(ctx.owner, ctx.text_channel.id)
      assert Enum.map(threads, & &1.id) == [a.id, b.id]
      assert Enum.all?(threads, &(&1.thread_summary.unread == 1))
    end

    test "notifications: thread replies for followers and the named", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      reply(ctx, ctx.member, root, "Saturday")

      {:ok, owner_sees} = Messaging.recent_notifications(ctx.owner, ctx.community.id)
      {:ok, other_sees} = Messaging.recent_notifications(ctx.other, ctx.community.id)
      assert [%{thread_id: id, unread: true}] = Enum.filter(owner_sees, & &1.thread_id)
      assert id == root.id
      assert Enum.filter(other_sees, & &1.thread_id) == []
    end
  end

  describe "deleting" do
    test "the first message is emptied while others' replies remain", ctx do
      root = say(ctx, ctx.owner, "Plans?")
      :ok = Messaging.react(ctx.member, root.id, "👍", true)
      r = reply(ctx, ctx.member, root, "Saturday")
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))

      assert :ok = Messaging.delete_message(ctx.owner, root.id)
      root_id = root.id

      assert_receive %Phoenix.Socket.Broadcast{
        event: "message_updated",
        payload: %{id: ^root_id, deleted: true, author: nil, thread: %{replies: 1}}
      }

      shell = Repo.get(Message, root.id)
      assert shell.content == "" and is_nil(shell.author_id) and shell.deleted_at
      assert {:error, :not_found} = Messaging.react(ctx.member, root.id, "👍", true)
      assert {:error, :not_found} = Messaging.delete_message(ctx.owner, root.id)
      assert %Message{} = reply(ctx, ctx.other, root, "Still here")

      # The last reply going takes the shell with it.
      :ok = Messaging.delete_message(ctx.member, r.id)
      [last] = page(ctx, ctx.owner, %{"thread" => root.id}).messages
      :ok = Messaging.delete_message(ctx.other, last.id)
      assert_receive %Phoenix.Socket.Broadcast{event: "message_deleted", payload: %{id: ^root_id}}
      refute Repo.get(Message, root.id)
    end

    test "a first message with only its author's replies is deleted with them", ctx do
      root = say(ctx, ctx.member, "Plans?")
      reply(ctx, ctx.member, root, "Me again")
      reply(ctx, ctx.other, root, "Hi")

      assert Messaging.delete_messages_by(ctx.member) == 2
      assert %Message{deleted_at: %DateTime{}} = Repo.get(Message, root.id)

      root2 = say(ctx, ctx.other, "Solo")
      reply(ctx, ctx.other, root2, "Me")
      Messaging.delete_messages_by(ctx.other)
      refute Repo.get(Message, root2.id)
    end
  end
end
