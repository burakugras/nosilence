# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityEmojiTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Communities, CommunityEmoji, Messaging, Retention}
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

  # As the app does: reserve, put the encrypted picture in the store, finish.
  defp add(user, community_id, bytes \\ 2000) do
    {:ok, id, url} = CommunityEmoji.create_upload(user, community_id, bytes)
    assert url =~ "bytes=#{bytes}"
    Memory.put(CommunityEmoji.key(id), bytes)
    {:ok, _} = CommunityEmoji.finish(user, community_id, id, @sealed)
    id
  end

  test "the owner and moderators add emoji; every member lists them; others cannot", ctx do
    cid = ctx.community.id
    a = add(ctx.owner, cid)
    b = add(ctx.moderator, cid)

    {:ok, list} = CommunityEmoji.list(ctx.member, cid)
    assert Enum.map(list, & &1.id) == [a, b]

    assert [%{ciphertext: "c2VhbGVk", key_version: 1, url: "memory://download/e/" <> _} | _] =
             list

    assert {:error, :forbidden} = CommunityEmoji.create_upload(ctx.member, cid, 100)
    assert {:error, :forbidden} = CommunityEmoji.delete(ctx.member, cid, a)
    assert {:error, :not_found} = CommunityEmoji.list(confirmed_user_fixture(), cid)
  end

  test "limits: the picture's size, a finished upload, 50 a community", ctx do
    cid = ctx.community.id
    assert {:error, :emoji_too_large} = CommunityEmoji.create_upload(ctx.owner, cid, 70_000)

    # Not in the store yet: cannot be finished, and is not listed.
    {:ok, id, _} = CommunityEmoji.create_upload(ctx.owner, cid, 500)
    assert {:error, :upload_missing} = CommunityEmoji.finish(ctx.owner, cid, id, @sealed)
    assert {:ok, []} = CommunityEmoji.list(ctx.owner, cid)
    Memory.put(CommunityEmoji.key(id), 500)
    assert {:error, {:invalid, "ciphertext"}} = CommunityEmoji.finish(ctx.owner, cid, id, %{})

    for _ <- 1..50 do
      Repo.insert!(%Emoji{community_id: cid, bytes: 10, ciphertext: "x", key_version: 1})
    end

    assert {:error, :too_many_emoji} = CommunityEmoji.create_upload(ctx.owner, cid, 500)
  end

  test "renaming seals it again; another community's id is not found", ctx do
    cid = ctx.community.id
    id = add(ctx.owner, cid)
    renamed = %{"ciphertext" => "bmV3", "key_version" => 2}

    {:ok, %{ciphertext: "bmV3", key_version: 2}} =
      CommunityEmoji.finish(ctx.owner, cid, id, renamed)

    other = community_fixture(ctx.owner, "Other")

    assert {:error, :not_found} =
             CommunityEmoji.finish(ctx.owner, other.community.id, id, renamed)
  end

  test "a reaction with the community's emoji; deleting it removes the picture and the reactions",
       ctx do
    cid = ctx.community.id
    id = add(ctx.owner, cid)
    {:ok, m} = send_text(ctx.member, ctx.text_channel.id, "hi")

    assert :ok = Messaging.react(ctx.member, m.id, "c:" <> id, true)
    # Another community's emoji, or one that does not exist: refused.
    other = community_fixture(ctx.owner, "Other")
    foreign = add(ctx.owner, other.community.id)

    assert {:error, {:invalid, "emoji"}} =
             Messaging.react(ctx.member, m.id, "c:" <> foreign, true)

    assert {:error, {:invalid, "emoji"}} = Messaging.react(ctx.member, m.id, "c:nonsense", true)

    assert :ok = CommunityEmoji.delete(ctx.moderator, cid, id)
    refute Memory.stored?(CommunityEmoji.key(id))
    assert {:ok, []} = CommunityEmoji.list(ctx.member, cid)

    assert Repo.aggregate(
             from(r in Nosilence.Reactions.ChannelReaction, where: r.message_id == ^m.id),
             :count
           ) == 0

    # Taking back a reaction with a deleted emoji is harmless.
    assert :ok = Messaging.react(ctx.member, m.id, "c:" <> id, false)
  end

  test "the daily clean-up removes unfinished uploads; deleting the community, the pictures",
       ctx do
    cid = ctx.community.id
    kept = add(ctx.owner, cid)
    {:ok, stale, _} = CommunityEmoji.create_upload(ctx.owner, cid, 300)
    Memory.put(CommunityEmoji.key(stale), 300)
    hour_ago = DateTime.add(DateTime.utc_now(), -2 * 3600)
    Repo.update_all(from(e in Emoji, where: e.id == ^stale), set: [inserted_at: hour_ago])

    assert %{community_emoji: 1} = Retention.run()
    refute Memory.stored?(CommunityEmoji.key(stale))
    assert Memory.stored?(CommunityEmoji.key(kept))

    {:ok, _} = Communities.delete_community(ctx.owner, cid)
    refute Memory.stored?(CommunityEmoji.key(kept))
  end
end
