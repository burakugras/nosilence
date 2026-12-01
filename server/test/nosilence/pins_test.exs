# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.PinsTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Events, Messaging, Social}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.ConversationMessage

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, mod)
    :ok = join_fixture(owner, fixture.community, member)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    Map.merge(fixture, %{owner: owner, mod: mod, member: member})
  end

  defp message(ch, author, text),
    do:
      Repo.insert!(%Message{
        key_version: 1,
        channel_id: ch.id,
        author_id: author.id,
        content: text
      })

  describe "channels (ADR 0023)" do
    test "moderators and the owner pin; members only see", %{text_channel: ch} = ctx do
      m = message(ch, ctx.member, "the rules")
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))

      assert {:error, :forbidden} = Messaging.pin(ctx.member, m.id, true)
      assert :ok = Messaging.pin(ctx.mod, m.id, true)

      assert_receive %Phoenix.Socket.Broadcast{
        event: "message_updated",
        payload: %{id: id, pinned: true}
      }

      assert id == m.id
      # Pinning again changes nothing and tells no one.
      assert :ok = Messaging.pin(ctx.owner, m.id, true)
      refute_receive %Phoenix.Socket.Broadcast{event: "message_updated"}

      assert {:ok, [pinned]} = Messaging.list_pinned(ctx.member, ch.id)
      assert pinned.id == m.id
      assert Messaging.to_payload(pinned).pinned

      assert :ok = Messaging.pin(ctx.owner, m.id, false)
      assert {:ok, []} = Messaging.list_pinned(ctx.member, ch.id)
    end

    test "at most 5 per channel, latest pinned first", %{text_channel: ch} = ctx do
      ids =
        for i <- 1..6 do
          m = message(ch, ctx.owner, "m#{i}")
          m.id
        end

      {first_5, [last]} = Enum.split(ids, 5)
      for id <- first_5, do: :ok = Messaging.pin(ctx.owner, id, true)
      assert {:error, :pin_limit} = Messaging.pin(ctx.owner, last, true)

      {:ok, pinned} = Messaging.list_pinned(ctx.owner, ch.id)
      assert length(pinned) == 5
      assert hd(pinned).id == List.last(first_5)
    end

    test "strangers cannot see or pin", %{text_channel: ch} = ctx do
      stranger = confirmed_user_fixture()
      m = message(ch, ctx.owner, "secret")
      assert {:error, _} = Messaging.list_pinned(stranger, ch.id)
      assert {:error, _} = Messaging.pin(stranger, m.id, true)
    end
  end

  describe "conversations (ADR 0023)" do
    setup ctx do
      for {u, name} <- [{ctx.owner, "owner"}, {ctx.member, "member"}],
          do: {:ok, _} = Social.set_username(u, name)

      {:ok, :requested} = Social.request_friend(ctx.owner, "member")
      :ok = Social.accept_friend(ctx.member, ctx.owner.id)
      {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)
      %{conversation: c}
    end

    test "any member pins; others are told", %{conversation: c} = ctx do
      m =
        Repo.insert!(%ConversationMessage{
          key_version: 1,
          conversation_id: c.id,
          author_id: ctx.owner.id,
          content: "address"
        })

      Phoenix.PubSub.subscribe(Nosilence.PubSub, "user:" <> ctx.owner.id)
      assert :ok = Social.pin(ctx.member, m.id, true)

      assert_receive %Phoenix.Socket.Broadcast{
        event: "dm_updated",
        payload: %{pinned: true}
      }

      assert {:ok, [p]} = Social.list_pinned(ctx.owner, c.id)
      assert p.id == m.id
      assert {:error, _} = Social.pin(ctx.mod, m.id, true)
      assert {:error, _} = Social.list_pinned(ctx.mod, c.id)
    end
  end
end
