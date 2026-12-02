# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.MessagingTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Events, Messaging}
  alias Nosilence.Messaging.Message

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  defp texts(%{messages: messages}), do: Enum.map(messages, & &1.content)

  test "members send and read messages, oldest first", %{text_channel: ch} = ctx do
    {:ok, _} = send_text(ctx.owner, ch.id, "first")
    {:ok, m} = send_text(ctx.member, ch.id, "  second \n line  ")

    # Opaque ciphertext to the server (ADR 0030): kept exactly as sent.
    assert m.content == "  second \n line  "
    assert m.encryption == "community" and m.key_version == 1
    assert {:ok, page} = Messaging.list_messages(ctx.member, ch.id)
    assert texts(page) == ["first", "  second \n line  "]
    refute page.has_more
  end

  test "an old message opens with its surroundings; newer ones page forwards", ctx do
    %{text_channel: ch, owner: owner} = ctx
    base = DateTime.utc_now()

    ids =
      for i <- 1..55 do
        Repo.insert!(%Message{
          key_version: 1,
          channel_id: ch.id,
          author_id: owner.id,
          content: "m#{i}",
          inserted_at: DateTime.add(base, i, :millisecond)
        }).id
      end

    id = fn i -> Enum.at(ids, i - 1) end

    # Around m10: the 9 before it (no more), m10 itself and 25 after (more follow).
    {:ok, page} = Messaging.list_messages(owner, ch.id, %{"around" => id.(10)})
    assert texts(page) == Enum.map(1..35, &"m#{&1}")
    refute page.has_more
    assert page.has_newer

    # Around m40: 25 before (older remain) and the rest up to the newest.
    {:ok, page} = Messaging.list_messages(owner, ch.id, %{"around" => id.(40)})
    assert texts(page) == Enum.map(15..55, &"m#{&1}")
    assert page.has_more
    refute page.has_newer

    # After m35: the newer ones, then nothing newer.
    {:ok, page} = Messaging.list_messages(owner, ch.id, %{"after" => id.(35)})
    assert texts(page) == Enum.map(36..55, &"m#{&1}")
    refute page.has_newer

    # The latest page has nothing newer; an unknown message is refused.
    {:ok, latest} = Messaging.list_messages(owner, ch.id)
    refute latest.has_newer
    other = Ecto.UUID.generate()

    assert {:error, {:invalid, "around"}} =
             Messaging.list_messages(owner, ch.id, %{"around" => other})
  end

  test "history pages backwards with a cursor", %{text_channel: ch, owner: owner} do
    # Inserted directly: sending 55 at once would hit the message rate limit.
    base = DateTime.utc_now()

    for i <- 1..55 do
      Repo.insert!(%Message{
        key_version: 1,
        channel_id: ch.id,
        author_id: owner.id,
        content: "m#{i}",
        inserted_at: DateTime.add(base, i, :millisecond)
      })
    end

    {:ok, latest} = Messaging.list_messages(owner, ch.id)
    assert length(latest.messages) == 50
    assert latest.has_more
    assert List.last(texts(latest)) == "m55"

    {:ok, older} = Messaging.list_messages(owner, ch.id, %{"before" => hd(latest.messages).id})
    assert texts(older) == ["m1", "m2", "m3", "m4", "m5"]
    refute older.has_more

    assert {:error, {:invalid, "before"}} =
             Messaging.list_messages(owner, ch.id, %{"before" => "nonsense"})
  end

  test "strangers and removed members cannot read or write", %{text_channel: ch} = ctx do
    stranger = confirmed_user_fixture()
    assert {:error, :not_found} = Messaging.list_messages(stranger, ch.id)
    assert {:error, :not_found} = send_text(stranger, ch.id, "hi")

    {:ok, _} = Communities.remove_member(ctx.owner, ctx.community.id, ctx.member.id)
    assert {:error, :not_found} = Messaging.list_messages(ctx.member, ch.id)
  end

  test "voice channels hold messages too (ADR 0037)", %{channel: voice} = ctx do
    {:ok, _} = send_text(ctx.owner, voice.id, "in the call")
    {:ok, %{messages: [m]}} = Messaging.list_messages(ctx.member, voice.id)
    assert m.channel_id == voice.id
    assert Messaging.unread_counts(ctx.member, [voice.id])[voice.id] == 1
  end

  test "a message must be a ciphertext sealed with the current key (ADR 0030)",
       %{text_channel: ch, owner: owner} = ctx do
    for bad <- ["", nil, 42, String.duplicate("a", 65_537)],
        do: assert({:error, {:invalid, "ciphertext"}} = send_text(owner, ch.id, bad))

    assert {:ok, _} = send_text(owner, ch.id, String.duplicate("a", 65_536))

    # An old or unknown key version, or one due to change after someone left.
    assert {:error, :stale_key} = send_text(owner, ch.id, "x", %{"key_version" => 7})
    {:ok, _} = Communities.remove_member(owner, ctx.community.id, ctx.member.id)
    assert {:error, :stale_key} = send_text(owner, ch.id, "x", %{"key_version" => 1})

    # The blind index: well-formed fingerprints only.
    assert {:error, {:invalid, "search_tokens"}} =
             send_text(owner, ch.id, "x", %{"search_tokens" => ["a word"]})
  end

  test "authors delete their own messages, the owner deletes any", %{text_channel: ch} = ctx do
    {:ok, by_owner} = send_text(ctx.owner, ch.id, "owner")
    {:ok, by_member} = send_text(ctx.member, ch.id, "member")
    {:ok, by_member2} = send_text(ctx.member, ch.id, "member 2")

    assert {:error, :forbidden} = Messaging.delete_message(ctx.member, by_owner.id)
    assert :ok = Messaging.delete_message(ctx.member, by_member.id)
    assert :ok = Messaging.delete_message(ctx.owner, by_member2.id)
    assert {:error, :not_found} = Messaging.delete_message(confirmed_user_fixture(), by_owner.id)
    assert {:error, :not_found} = Messaging.delete_message(ctx.owner, by_member.id)

    assert [
             %Message{
               key_version: 1,
               content: "owner"
             }
           ] = Repo.all(Message)
  end

  test "new and deleted messages are announced to the community", %{text_channel: ch} = ctx do
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))

    {:ok, m} = send_text(ctx.member, ch.id, "hello")

    assert_receive %Phoenix.Socket.Broadcast{
      event: "message_created",
      payload: %{
        id: id,
        ciphertext: "aGVsbG8=",
        key_version: 1,
        author: %{display_name: "Member"}
      }
    }

    assert id == m.id
    :ok = Messaging.delete_message(ctx.member, m.id)
    assert_receive %Phoenix.Socket.Broadcast{event: "message_deleted", payload: %{id: ^id}}
  end

  test "deleting a channel's community deletes its messages",
       %{text_channel: ch, owner: owner} = ctx do
    {:ok, _} = send_text(owner, ch.id, "bye")
    {:ok, _} = Communities.delete_community(owner, ctx.community.id)
    assert Repo.all(Message) == []
  end
end
