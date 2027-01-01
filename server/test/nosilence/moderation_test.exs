# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ModerationTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.{Communities, Messaging, Moderation, Privacy}
  alias Nosilence.Communities.Membership
  alias Nosilence.Messaging.Message
  alias Nosilence.Moderation.Action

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

  defp member?(c, user), do: Repo.get_by(Membership, community_id: c.id, user_id: user.id) != nil

  describe "bans" do
    test "a ban removes the member and keeps them from joining again until unbanned", ctx do
      c = ctx.community
      {:ok, token, _} = Communities.create_invite(ctx.owner, c.id)

      Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(c.id))

      assert {:ok, %{voice_rooms: [_]}} =
               Moderation.ban(ctx.mod, c.id, ctx.a.id, %{"reason" => " spam "})

      a_id = ctx.a.id

      assert_receive %Phoenix.Socket.Broadcast{
        event: "member_removed",
        payload: %{user_id: ^a_id}
      }

      refute member?(c, ctx.a)

      assert {:error, :banned} = Communities.accept_invite(ctx.a, token)

      assert {:ok, [%{user: %{id: ^a_id}, reason: "spam", banned_by: "Mod"}]} =
               Moderation.list_bans(ctx.owner, c.id)

      # Members cannot see or lift bans.
      assert {:error, :forbidden} = Moderation.list_bans(ctx.b, c.id)
      assert {:error, :forbidden} = Moderation.unban(ctx.b, c.id, ctx.a.id)

      assert :ok = Moderation.unban(ctx.mod, c.id, ctx.a.id)
      assert {:ok, _} = Communities.accept_invite(ctx.a, token)
      assert member?(c, ctx.a)
    end

    test "the same rule as removing: moderators ban members, the owner everyone else", ctx do
      c = ctx.community
      assert {:error, :forbidden} = Moderation.ban(ctx.a, c.id, ctx.b.id)
      assert {:error, :forbidden} = Moderation.ban(ctx.mod, c.id, ctx.owner.id)
      assert {:error, :forbidden} = Moderation.ban(ctx.owner, c.id, ctx.owner.id)
      assert {:ok, _} = Moderation.ban(ctx.owner, c.id, ctx.mod.id)
      refute member?(c, ctx.mod)
    end

    test "a ban can delete what they wrote recently in the community, with a live event", ctx do
      c = ctx.community
      {:ok, old} = send_text(ctx.a, ctx.text_channel.id, "old")
      {:ok, recent} = send_text(ctx.a, ctx.text_channel.id, "spam")
      {:ok, other} = send_text(ctx.b, ctx.text_channel.id, "not mine")

      two_days_ago = DateTime.add(DateTime.utc_now(:second), -2 * 86_400)

      Repo.update_all(from(m in Message, where: m.id == ^old.id),
        set: [inserted_at: two_days_ago]
      )

      Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(c.id))
      assert {:ok, _} = Moderation.ban(ctx.mod, c.id, ctx.a.id, %{"delete_messages" => "24h"})

      recent_id = recent.id

      assert_receive %Phoenix.Socket.Broadcast{
        event: "messages_deleted",
        payload: %{ids: [^recent_id]}
      }

      assert Repo.get(Message, old.id)
      refute Repo.get(Message, recent.id)
      assert Repo.get(Message, other.id)

      assert {:error, {:invalid, "delete_messages"}} =
               Moderation.ban(ctx.mod, c.id, ctx.b.id, %{"delete_messages" => "1y"})

      assert {:error, {:invalid, "reason"}} =
               Moderation.ban(ctx.mod, c.id, ctx.b.id, %{"reason" => String.duplicate("x", 301)})
    end
  end

  describe "timeouts" do
    test "a timed-out member reads but cannot write, react or join voice until it ends", ctx do
      c = ctx.community
      {:ok, m} = send_text(ctx.b, ctx.text_channel.id, "hi")

      Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(c.id))

      assert {:ok, %{membership: %{timed_out_until: until}}} =
               Moderation.timeout(ctx.mod, c.id, ctx.a.id, 600)

      a_id = ctx.a.id

      assert_receive %Phoenix.Socket.Broadcast{
        event: "member_updated",
        payload: %{user_id: ^a_id, timed_out_until: ^until}
      }

      assert {:error, {:timed_out, ^until}} = send_text(ctx.a, ctx.text_channel.id, "x")
      assert {:error, {:timed_out, _}} = Messaging.react(ctx.a, m.id, "👍", true)
      assert {:error, {:timed_out, _}} = Communities.get_channel_for_voice(ctx.a, ctx.channel.id)
      assert {:ok, _} = Messaging.list_messages(ctx.a, ctx.text_channel.id, %{})

      # Ended early.
      assert {:ok, %{membership: %{timed_out_until: nil}}} =
               Moderation.timeout(ctx.mod, c.id, ctx.a.id, 0)

      assert {:ok, _} = send_text(ctx.a, ctx.text_channel.id, "back")
    end

    test "a timeout outlasts leaving, being removed and a ban (ADR 0205)", ctx do
      c = ctx.community

      {:ok, %{membership: %{timed_out_until: until}}} =
        Moderation.timeout(ctx.mod, c.id, ctx.a.id, 600)

      for go <- [
            fn -> Communities.leave_community(ctx.a, c.id) end,
            fn -> Communities.remove_member(ctx.mod, c.id, ctx.a.id) end,
            fn ->
              {:ok, _} = Moderation.ban(ctx.mod, c.id, ctx.a.id)
              Moderation.unban(ctx.mod, c.id, ctx.a.id)
            end
          ] do
        go.()
        refute member?(c, ctx.a)
        :ok = join_fixture(ctx.owner, c, ctx.a)
        assert {:error, {:timed_out, ^until}} = send_text(ctx.a, ctx.text_channel.id, "x")
      end

      # One that ended meanwhile is no more, and goes with the clean-up.
      :ok = Communities.leave_community(ctx.a, c.id)
      past = DateTime.add(DateTime.utc_now(:second), -1)
      Repo.update_all(Moderation.KeptTimeout, set: [until: past])
      assert Moderation.delete_old_timeouts() == 1
      :ok = join_fixture(ctx.owner, c, ctx.a)
      assert {:ok, _} = send_text(ctx.a, ctx.text_channel.id, "x")
    end

    test "a timed-out moderator only looks (ADR 0205)", ctx do
      c = ctx.community
      {:ok, m} = send_text(ctx.b, ctx.text_channel.id, "hi")
      {:ok, _} = Moderation.timeout(ctx.owner, c.id, ctx.mod.id, 600)

      for refused <- [
            Messaging.delete_message(ctx.mod, m.id),
            Messaging.pin(ctx.mod, m.id, true),
            Moderation.ban(ctx.mod, c.id, ctx.a.id),
            Communities.create_invite(ctx.mod, c.id),
            Nosilence.Webhooks.create(ctx.mod, ctx.text_channel.id, "Me")
          ],
          do: assert({:error, {:timed_out, _}} = refused)

      assert {:ok, _} = Moderation.list_log(ctx.mod, c.id)
      assert {:ok, _} = Nosilence.Reports.list(ctx.mod, c.id)
      assert :ok = Communities.leave_community(ctx.mod, c.id)
    end

    test "a timeout that has passed no longer applies; only the offered lengths", ctx do
      c = ctx.community
      past = DateTime.add(DateTime.utc_now(:second), -1)

      Repo.update_all(
        from(m in Membership, where: m.community_id == ^c.id and m.user_id == ^ctx.a.id),
        set: [timed_out_until: past]
      )

      assert {:ok, _} = send_text(ctx.a, ctx.text_channel.id, "free")

      assert {:error, {:invalid, "seconds"}} = Moderation.timeout(ctx.mod, c.id, ctx.a.id, 61)
      assert {:error, :forbidden} = Moderation.timeout(ctx.mod, c.id, ctx.owner.id, 60)
      assert {:error, :forbidden} = Moderation.timeout(ctx.a, c.id, ctx.b.id, 60)
    end
  end

  describe "the log" do
    test "removals, bans, unbans and timeouts, for moderators and the owner", ctx do
      c = ctx.community
      {:ok, _} = Communities.remove_member(ctx.mod, c.id, ctx.b.id)
      {:ok, _} = Moderation.timeout(ctx.mod, c.id, ctx.a.id, 60, %{"reason" => "calm down"})
      {:ok, _} = Moderation.timeout(ctx.owner, c.id, ctx.a.id, 0)
      {:ok, _} = Moderation.ban(ctx.owner, c.id, ctx.a.id)
      :ok = Moderation.unban(ctx.owner, c.id, ctx.a.id)

      assert {:ok, entries} = Moderation.list_log(ctx.mod, c.id)

      assert Enum.map(entries, & &1.action) |> Enum.sort() ==
               Enum.sort(~w(remove timeout end_timeout ban unban))

      timeout = Enum.find(entries, &(&1.action == "timeout"))
      assert timeout.actor == "Mod"
      assert timeout.target.display_name == "A"
      assert timeout.reason == "calm down"
      assert %{"until" => _} = timeout.details

      # A was banned (not a member any more); another member is refused.
      :ok = join_fixture(ctx.owner, c, ctx.b)
      assert {:error, :forbidden} = Moderation.list_log(ctx.b, c.id)
    end

    test "lines older than 90 days go; the user's data export holds theirs", ctx do
      c = ctx.community
      {:ok, _} = Moderation.timeout(ctx.mod, c.id, ctx.a.id, 60)
      {:ok, _} = Moderation.timeout(ctx.mod, c.id, ctx.a.id, 0)
      old = DateTime.add(DateTime.utc_now(:second), -91 * 86_400)

      {1, _} =
        Repo.update_all(from(a in Action, where: a.action == "timeout"), set: [inserted_at: old])

      assert Moderation.delete_old_log() == 1
      assert [%{action: "end_timeout"}] = Repo.all(Action)

      assert [%{community: "Club", action: "end_timeout", by_you: false}] =
               Privacy.export(ctx.a).moderation
    end
  end
end
