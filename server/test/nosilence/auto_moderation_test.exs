# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.AutoModerationTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.{AutoModeration, Communities, Events, Moderation, Reports}
  alias Nosilence.Communities.{Channel, Community}
  alias Nosilence.Messaging.Message

  setup do
    room_with([])
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    a = confirmed_user_fixture(%{"display_name" => "A"})
    b = confirmed_user_fixture(%{"display_name" => "B"})
    fixture = community_fixture(owner, "Club")
    for u <- [mod, a, b], do: :ok = join_fixture(owner, fixture.community, u)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    Map.merge(fixture, %{owner: owner, mod: mod, a: a, b: b})
  end

  # Moves a member's messages back in time, and when they last wrote.
  defp age(user, seconds) do
    at = DateTime.add(DateTime.utc_now(), -seconds, :second)
    Repo.update_all(from(p in AutoModeration.Pace, where: p.user_id == ^user.id), set: [at: at])
    Repo.update_all(from(m in Message, where: m.author_id == ^user.id), set: [inserted_at: at])
  end

  describe "slow mode" do
    test "moderators set it; it goes to the log and to the members", ctx do
      ch = ctx.text_channel
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))

      assert {:error, :forbidden} = AutoModeration.set_slow_mode(ctx.a, ch.id, 10)
      assert {:error, {:invalid, "seconds"}} = AutoModeration.set_slow_mode(ctx.mod, ch.id, 7)
      assert {:ok, %Channel{slow_mode: 10}} = AutoModeration.set_slow_mode(ctx.mod, ch.id, 10)
      assert_receive %{event: "channels_changed"}

      {:ok, [entry]} = Moderation.list_log(ctx.owner, ctx.community.id)
      assert entry.action == "slow_mode"
      assert entry.details == %{"channel" => ch.name, "seconds" => 10}

      # The same again changes nothing and logs nothing.
      assert {:ok, _} = AutoModeration.set_slow_mode(ctx.mod, ch.id, 10)
      assert {:ok, [_]} = Moderation.list_log(ctx.owner, ctx.community.id)
    end

    test "a member waits between messages; moderators do not", ctx do
      ch = ctx.text_channel
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ch.id, 30)

      assert {:ok, _} = send_text(ctx.a, ch.id, "one")
      assert {:error, :slow_mode, ms} = send_text(ctx.a, ch.id, "two")
      assert ms in 28_000..30_000

      # Someone else writes freely; moderators and the owner every time.
      assert {:ok, _} = send_text(ctx.b, ch.id, "mine")
      assert {:ok, _} = send_text(ctx.mod, ch.id, "m1")
      assert {:ok, _} = send_text(ctx.mod, ch.id, "m2")
      assert {:ok, _} = send_text(ctx.owner, ch.id, "o1")
      assert {:ok, _} = send_text(ctx.owner, ch.id, "o2")

      # Once the time has passed, again.
      age(ctx.a, 31)
      assert {:ok, _} = send_text(ctx.a, ch.id, "three")

      # Off: no waiting.
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ch.id, 0)
      assert {:ok, _} = send_text(ctx.a, ch.id, "four")
    end

    test "each thread keeps its own pace", ctx do
      ch = ctx.text_channel
      {:ok, root} = send_text(ctx.owner, ch.id, "a question")
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ch.id, 60)

      assert {:ok, _} = send_text(ctx.a, ch.id, "in the channel")
      assert {:ok, _} = send_text(ctx.a, ch.id, "in the thread", %{"thread" => root.id})

      assert {:error, :slow_mode, _} =
               send_text(ctx.a, ch.id, "again", %{"thread" => root.id})
    end

    test "the controller answers 429 with the time left", ctx do
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ctx.text_channel.id, 5)
      {:ok, _} = send_text(ctx.a, ctx.text_channel.id, "one")

      conn =
        Phoenix.ConnTest.build_conn()
        |> NosilenceWeb.FallbackController.call(send_text(ctx.a, ctx.text_channel.id, "two"))

      assert conn.status == 429
      body = Jason.decode!(conn.resp_body)
      assert body["code"] == "slow_mode"
      assert body["retry_after_ms"] > 0
    end
  end

  describe "word filter" do
    test "moderators keep a sealed list; the members' apps hear of it", ctx do
      cid = ctx.community.id
      version = current_key({:community, cid})
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(cid))
      sealed = %{"ciphertext" => "c2VhbGVk", "key_version" => version}

      assert {:error, :forbidden} = AutoModeration.put_word_filter(ctx.a, cid, sealed)

      assert {:error, :stale_key} =
               AutoModeration.put_word_filter(ctx.mod, cid, %{sealed | "key_version" => 99})

      assert {:ok, %{ciphertext: "c2VhbGVk", key_version: ^version}} =
               AutoModeration.put_word_filter(ctx.mod, cid, sealed)

      assert_receive %{event: "word_filter_changed", payload: %{word_filter: %{}}}
      assert %Community{word_filter: "c2VhbGVk"} = Repo.get(Community, cid)

      {:ok, [entry]} = Moderation.list_log(ctx.owner, cid)
      assert entry.action == "word_filter"

      # Removed.
      assert {:ok, nil} = AutoModeration.put_word_filter(ctx.mod, cid, %{"ciphertext" => ""})
      assert %Community{word_filter: nil, word_filter_version: nil} = Repo.get(Community, cid)
    end

    test "a filtered message is reported once, apart from members' own reports", ctx do
      cid = ctx.community.id
      {:ok, m} = send_text(ctx.b, ctx.text_channel.id, "a listed word")
      filtered = %{"message_id" => m.id, "category" => "word_filter"}

      assert {:ok, _} = Reports.create(ctx.a, cid, filtered)
      assert {:error, :already_reported} = Reports.create(ctx.mod, cid, filtered)

      # Members only report messages this way.
      assert {:error, {:invalid, "category"}} =
               Reports.create(ctx.a, cid, %{"user_id" => ctx.b.id, "category" => "word_filter"})

      {:ok, [report]} = Reports.list(ctx.owner, cid)
      assert report.category == "word_filter"
    end
  end
end
