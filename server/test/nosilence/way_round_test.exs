# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.WayRoundTest do
  @moduledoc """
  Ways round a rule that holds when it is met head on (ADR 0213): taking a
  message back, leaving first, keeping a link, beginning many things and
  finishing them later, a number no column holds.
  """
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.LiveKitStub
  import Nosilence.MessagingFixtures

  alias Nosilence.{AutoModeration, Communities, CommunityEmoji, CommunitySounds, Messaging}
  alias Nosilence.{Moderation, Repo, Search, Storage, Webhooks}
  alias Nosilence.Communities.{Community, OwnershipTransfer, Succession}
  alias Nosilence.Messaging.Message
  alias Nosilence.Storage.Memory

  setup do
    room_with([])

    [owner, mod, a] =
      for name <- ~w(Owner Mod A), do: confirmed_user_fixture(%{"display_name" => name})

    f = community_fixture(owner, "Club")
    for u <- [mod, a], do: :ok = join_fixture(owner, f.community, u)
    :ok = Communities.set_role(owner, f.community.id, mod.id, "moderator")
    %{owner: owner, mod: mod, a: a, community: f.community, channel: f.text_channel}
  end

  describe "slow mode" do
    test "goes on when the message is taken back", ctx do
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ctx.channel.id, 3600)
      {:ok, first} = send_text(ctx.a, ctx.channel.id, "one")
      :ok = Messaging.delete_message(ctx.a, first.id)
      assert {:error, :slow_mode, _} = send_text(ctx.a, ctx.channel.id, "two")
    end

    test "a message that does not go uses no turn up", ctx do
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ctx.channel.id, 3600)
      gone = %{"reply_to" => Ecto.UUID.generate()}
      assert {:error, {:invalid, "reply_to"}} = send_text(ctx.a, ctx.channel.id, "one", gone)
      assert {:ok, _} = send_text(ctx.a, ctx.channel.id, "one")
    end

    test "the clean-up forgets who wrote longer ago than any pace", ctx do
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ctx.channel.id, 60)
      {:ok, _} = send_text(ctx.a, ctx.channel.id, "one")
      assert AutoModeration.delete_old_paces() == 0
      Repo.update_all(AutoModeration.Pace, set: [at: DateTime.add(DateTime.utc_now(), -3601)])
      assert AutoModeration.delete_old_paces() == 1
    end
  end

  describe "a ban" do
    test "reaches someone who left first, and their messages", ctx do
      {:ok, _} = send_text(ctx.a, ctx.channel.id, "spam")
      :ok = Communities.leave_community(ctx.a, ctx.community.id)

      assert {:ok, _} =
               Moderation.ban(ctx.mod, ctx.community.id, ctx.a.id, %{"delete_messages" => "24h"})

      refute Repo.exists?(from m in Message, where: m.author_id == ^ctx.a.id)
      {:ok, token, _} = Communities.create_invite(ctx.owner, ctx.community.id)
      assert {:error, :banned} = Communities.accept_invite(ctx.a, token)

      assert {:ok, [%{user: %{display_name: "A"}}]} =
               Moderation.list_bans(ctx.mod, ctx.community.id)

      # Once is enough.
      assert {:error, :already_banned} = Moderation.ban(ctx.mod, ctx.community.id, ctx.a.id)
    end

    test "reaches someone who was removed and wrote nothing", ctx do
      {:ok, _} = Communities.remove_member(ctx.owner, ctx.community.id, ctx.a.id)
      assert {:ok, _} = Moderation.ban(ctx.owner, ctx.community.id, ctx.a.id)
    end

    test "reaches someone who was reported and left without a word", ctx do
      {:ok, _} =
        Nosilence.Reports.create(ctx.mod, ctx.community.id, %{
          "user_id" => ctx.a.id,
          "category" => "spam"
        })

      :ok = Communities.leave_community(ctx.a, ctx.community.id)
      assert {:ok, _} = Moderation.ban(ctx.owner, ctx.community.id, ctx.a.id)
    end

    test "is not for people who were never here, nor for members to give", ctx do
      stranger = confirmed_user_fixture()
      assert {:error, :not_found} = Moderation.ban(ctx.owner, ctx.community.id, stranger.id)
      {:ok, _} = send_text(ctx.mod, ctx.channel.id, "hi")
      :ok = Communities.leave_community(ctx.mod, ctx.community.id)
      assert {:error, :forbidden} = Moderation.ban(ctx.a, ctx.community.id, ctx.mod.id)
      assert {:error, :not_found} = Moderation.ban(stranger, ctx.community.id, ctx.mod.id)
    end

    test "ends the invites of a moderator, as a removal does; leaving does not", ctx do
      cid = ctx.community.id
      back = confirmed_user_fixture()
      {:ok, theirs, _} = Communities.create_invite(ctx.mod, cid)
      {:ok, mine, _} = Communities.create_invite(ctx.owner, cid)
      {:ok, hook, secret} = Webhooks.create(ctx.mod, ctx.channel.id, "Bot")
      :ok = Communities.leave_community(ctx.mod, cid)
      assert {:ok, _} = Communities.preview_invite(theirs)
      assert {:ok, _} = Webhooks.execute(hook.id, secret, %{"content" => "hi"})

      # Decided against after all: what they still hold ends as well.
      {:ok, _} = send_text(ctx.owner, ctx.channel.id, "x")
      Moderation.record(cid, ctx.owner, ctx.mod.id, "remove", nil, %{})
      {:ok, _} = Moderation.ban(ctx.owner, cid, ctx.mod.id)
      assert {:error, :invalid_invite} = Communities.accept_invite(back, theirs)
      assert {:error, :not_found} = Webhooks.execute(hook.id, secret, %{"content" => "hi"})
      assert {:ok, _} = Communities.accept_invite(back, mine)

      :ok = Communities.set_role(ctx.owner, cid, ctx.a.id, "moderator")
      {:ok, token, _} = Communities.create_invite(ctx.a, cid)
      {:ok, _} = Communities.remove_member(ctx.owner, cid, ctx.a.id)
      assert {:error, :invalid_invite} = Communities.preview_invite(token)
    end
  end

  describe "emoji, stickers and sounds" do
    @sealed %{"ciphertext" => "c2VhbGVk", "key_version" => 1}

    defp begun(make, key, more) do
      for _ <- 1..more do
        {:ok, id, _url} = make.()
        Memory.put(key.(id), 100)
        id
      end
    end

    # More at once than a person may begin in a minute.
    setup do
      NosilenceWeb.World.without_limits()
    end

    test "many begun are not more finished than there is room for", ctx do
      %{mod: mod, community: %{id: cid}} = ctx

      for kind <- ["emoji", "sticker"] do
        max = CommunityEmoji.max_per_community(kind)
        make = fn -> CommunityEmoji.create_upload(mod, cid, 100, kind) end
        ids = [first | _] = begun(make, &CommunityEmoji.key/1, max + 2)
        results = for id <- ids, do: CommunityEmoji.finish(mod, cid, id, @sealed, kind)
        assert Enum.count(results, &match?({:ok, _}, &1)) == max
        {:ok, list} = CommunityEmoji.list(mod, cid, kind)
        assert length(list) == max
        # A new name for one that is there needs no room.
        assert {:ok, _} = CommunityEmoji.finish(mod, cid, first, @sealed, kind)
      end

      max = CommunitySounds.max_per_community()
      make = fn -> CommunitySounds.create_upload(mod, cid, 100) end
      ids = [first | _] = begun(make, &CommunitySounds.key/1, max + 2)
      results = for id <- ids, do: CommunitySounds.finish(mod, cid, id, @sealed)
      assert Enum.count(results, &match?({:ok, _}, &1)) == max
      assert {:ok, _} = CommunitySounds.finish(mod, cid, first, @sealed)
    end

    test "go from the store with a community nobody took over", ctx do
      cid = ctx.community.id
      make = fn -> CommunityEmoji.create_upload(ctx.mod, cid, 100) end
      [emoji] = begun(make, &CommunityEmoji.key/1, 1)

      [sound] =
        begun(
          fn -> CommunitySounds.create_upload(ctx.mod, cid, 100) end,
          &CommunitySounds.key/1,
          1
        )

      now = DateTime.utc_now(:second)

      Repo.insert!(%OwnershipTransfer{
        community_id: cid,
        candidates: [],
        current: 0,
        kind: "account_deleted",
        status: "deleting",
        deadline: now,
        delete_at: DateTime.add(now, -1)
      })

      Succession.tick()
      refute Repo.get(Community, cid)
      assert {:error, _} = Storage.size(CommunityEmoji.key(emoji))
      assert {:error, _} = Storage.size(CommunitySounds.key(sound))
    end
  end

  test "a key version no column holds is refused, not an error of the server", ctx do
    %{mod: mod, community: %{id: cid}} = ctx
    huge = %{"ciphertext" => "c2VhbGVk", "key_version" => 2_147_483_648}

    [emoji] =
      begun(fn -> CommunityEmoji.create_upload(mod, cid, 100) end, &CommunityEmoji.key/1, 1)

    [sound] =
      begun(fn -> CommunitySounds.create_upload(mod, cid, 100) end, &CommunitySounds.key/1, 1)

    assert {:error, {:invalid, "key_version"}} = CommunityEmoji.finish(mod, cid, emoji, huge)
    assert {:error, {:invalid, "key_version"}} = CommunitySounds.finish(mod, cid, sound, huge)

    tokens = %{"2147483648" => ["abcdefghijk"]}
    assert {:error, {:invalid, "tokens"}} = Search.in_community(mod, cid, nil, tokens)
    there = %{Ecto.UUID.generate() => tokens}
    assert {:error, {:invalid, "tokens"}} = Search.in_conversations(mod, nil, there)
  end
end
