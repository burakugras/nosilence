# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityStickersTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, CommunityEmoji}
  alias Nosilence.CommunityEmoji.Emoji
  alias Nosilence.Storage.Memory

  setup do
    owner = confirmed_user_fixture()
    moderator = confirmed_user_fixture()
    member = confirmed_user_fixture()
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, moderator)
    :ok = join_fixture(owner, fixture.community, member)
    :ok = Communities.set_role(owner, fixture.community.id, moderator.id, "moderator")
    Map.merge(fixture, %{owner: owner, moderator: moderator, member: member})
  end

  @sealed %{"ciphertext" => "c2VhbGVk", "key_version" => 1}

  defp add(user, community_id, kind, bytes \\ 2000) do
    {:ok, id, _url} = CommunityEmoji.create_upload(user, community_id, bytes, kind)
    Memory.put(CommunityEmoji.key(id), bytes)
    {:ok, _} = CommunityEmoji.finish(user, community_id, id, @sealed, kind)
    id
  end

  test "stickers and emoji are listed apart; members list, only staff manage", ctx do
    cid = ctx.community.id
    emoji = add(ctx.owner, cid, "emoji")
    sticker = add(ctx.moderator, cid, "sticker")

    assert {:ok, [%{id: ^sticker}]} = CommunityEmoji.list(ctx.member, cid, "sticker")
    assert {:ok, [%{id: ^emoji}]} = CommunityEmoji.list(ctx.member, cid, "emoji")
    assert {:error, :forbidden} = CommunityEmoji.create_upload(ctx.member, cid, 100, "sticker")

    # One kind's id is not found as the other.
    assert {:error, :not_found} = CommunityEmoji.delete(ctx.owner, cid, sticker, "emoji")
    assert {:error, :not_found} = CommunityEmoji.finish(ctx.owner, cid, emoji, @sealed, "sticker")
    # And a sticker is never a reaction.
    refute CommunityEmoji.reaction?(cid, CommunityEmoji.reaction(sticker))
    assert CommunityEmoji.reaction?(cid, CommunityEmoji.reaction(emoji))
  end

  test "a sticker can be 512 KB, an emoji 64 KB; 30 stickers a community", ctx do
    cid = ctx.community.id
    assert {:ok, _, _} = CommunityEmoji.create_upload(ctx.owner, cid, 512 * 1024 + 16, "sticker")

    assert {:error, :sticker_too_large} =
             CommunityEmoji.create_upload(ctx.owner, cid, 512 * 1024 + 17, "sticker")

    assert {:error, :emoji_too_large} =
             CommunityEmoji.create_upload(ctx.owner, cid, 100_000, "emoji")

    for _ <- 1..30 do
      Repo.insert!(%Emoji{
        community_id: cid,
        kind: "sticker",
        bytes: 10,
        ciphertext: "x",
        key_version: 1
      })
    end

    assert {:error, :too_many_stickers} =
             CommunityEmoji.create_upload(ctx.owner, cid, 100, "sticker")

    # Emoji are counted on their own.
    assert {:ok, _, _} = CommunityEmoji.create_upload(ctx.owner, cid, 100, "emoji")
  end

  test "deleting a sticker removes its picture and tells the members", ctx do
    cid = ctx.community.id
    id = add(ctx.owner, cid, "sticker")
    Phoenix.PubSub.subscribe(Nosilence.PubSub, "community:#{cid}")

    assert :ok = CommunityEmoji.delete(ctx.owner, cid, id, "sticker")
    assert {:ok, []} = CommunityEmoji.list(ctx.member, cid, "sticker")
    assert Memory.size(CommunityEmoji.key(id)) != {:ok, 2000}
    assert_receive %Phoenix.Socket.Broadcast{event: "stickers_changed"}
  end
end
