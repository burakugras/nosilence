# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunitySoundsTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, CommunitySounds, Retention}
  alias Nosilence.CommunitySounds.Sound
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

  # As the app does: reserve, put the encrypted sound in the store, finish.
  defp add(user, community_id, bytes \\ 48_000) do
    {:ok, id, url} = CommunitySounds.create_upload(user, community_id, bytes)
    assert url =~ "bytes=#{bytes}"
    Memory.put(CommunitySounds.key(id), bytes)
    {:ok, _} = CommunitySounds.finish(user, community_id, id, @sealed)
    id
  end

  test "the owner and moderators add sounds; every member lists them; others cannot", ctx do
    cid = ctx.community.id
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(cid))
    a = add(ctx.owner, cid)
    b = add(ctx.moderator, cid)
    assert_receive %Phoenix.Socket.Broadcast{event: "sounds_changed"}

    {:ok, list} = CommunitySounds.list(ctx.member, cid)
    assert Enum.map(list, & &1.id) == [a, b]

    assert [%{ciphertext: "c2VhbGVk", key_version: 1, url: "memory://download/s/" <> _} | _] =
             list

    assert {:error, :forbidden} = CommunitySounds.create_upload(ctx.member, cid, 100)
    assert {:error, :forbidden} = CommunitySounds.delete(ctx.member, cid, a)
    assert {:error, :not_found} = CommunitySounds.list(confirmed_user_fixture(), cid)
  end

  test "limits: the sound's size, a finished upload, 24 a community", ctx do
    cid = ctx.community.id
    assert {:error, :sound_too_large} = CommunitySounds.create_upload(ctx.owner, cid, 300_000)

    # Not in the store yet: cannot be finished, and is not listed.
    {:ok, id, _} = CommunitySounds.create_upload(ctx.owner, cid, 500)
    assert {:error, :upload_missing} = CommunitySounds.finish(ctx.owner, cid, id, @sealed)
    assert {:ok, []} = CommunitySounds.list(ctx.owner, cid)
    Memory.put(CommunitySounds.key(id), 500)
    assert {:error, {:invalid, "ciphertext"}} = CommunitySounds.finish(ctx.owner, cid, id, %{})

    for _ <- 1..24 do
      Repo.insert!(%Sound{community_id: cid, bytes: 10, ciphertext: "x", key_version: 1})
    end

    assert {:error, :too_many_sounds} = CommunitySounds.create_upload(ctx.owner, cid, 500)
  end

  test "renaming seals it again; another community's id is not found; deleting removes the file",
       ctx do
    cid = ctx.community.id
    id = add(ctx.owner, cid)
    renamed = %{"ciphertext" => "bmV3", "key_version" => 2}

    {:ok, %{ciphertext: "bmV3", key_version: 2}} =
      CommunitySounds.finish(ctx.moderator, cid, id, renamed)

    other = community_fixture(ctx.owner, "Other")

    assert {:error, :not_found} =
             CommunitySounds.finish(ctx.owner, other.community.id, id, renamed)

    assert :ok = CommunitySounds.delete(ctx.moderator, cid, id)
    refute Memory.stored?(CommunitySounds.key(id))
    assert {:ok, []} = CommunitySounds.list(ctx.member, cid)
  end

  test "the daily clean-up removes unfinished uploads; deleting the community, the files",
       ctx do
    cid = ctx.community.id
    kept = add(ctx.owner, cid)
    {:ok, stale, _} = CommunitySounds.create_upload(ctx.owner, cid, 300)
    Memory.put(CommunitySounds.key(stale), 300)
    hour_ago = DateTime.add(DateTime.utc_now(), -2 * 3600)
    Repo.update_all(from(s in Sound, where: s.id == ^stale), set: [inserted_at: hour_ago])

    assert %{community_sounds: 1} = Retention.run()
    refute Memory.stored?(CommunitySounds.key(stale))
    assert Memory.stored?(CommunitySounds.key(kept))

    {:ok, _} = Communities.delete_community(ctx.owner, cid)
    refute Memory.stored?(CommunitySounds.key(kept))
  end
end
