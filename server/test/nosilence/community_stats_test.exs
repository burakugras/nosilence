# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CommunityStatsTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, CommunityStats, Moderation}
  alias Nosilence.CommunityStats.{MembershipChange, VoiceSession}
  alias Nosilence.Messaging.Message

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    a = confirmed_user_fixture(%{"display_name" => "A"})
    fixture = community_fixture(owner, "Club")
    for u <- [mod, a], do: :ok = join_fixture(owner, fixture.community, u)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    Map.merge(fixture, %{owner: owner, mod: mod, a: a})
  end

  defp ago(minutes),
    do: DateTime.utc_now() |> DateTime.add(-minutes, :minute) |> DateTime.truncate(:second)

  defp session(ctx, user, from_min, to_min) do
    Repo.insert!(%VoiceSession{
      community_id: ctx.community.id,
      channel_id: ctx.channel.id,
      user_id: user.id,
      started_at: ago(from_min),
      ended_at: to_min && ago(to_min)
    })
  end

  test "only the owner sees them", ctx do
    assert {:error, :forbidden} = CommunityStats.summary(ctx.mod, ctx.community.id)
    assert {:error, :forbidden} = CommunityStats.summary(ctx.a, ctx.community.id)
    assert {:ok, _} = CommunityStats.summary(ctx.owner, ctx.community.id)

    assert {:error, {:invalid, "offset"}} =
             CommunityStats.summary(ctx.owner, ctx.community.id, 5000)
  end

  test "members, joins and leaves, and the invite they came by", ctx do
    {:ok, stats} = CommunityStats.summary(ctx.owner, ctx.community.id)
    assert stats.members == 3
    today = List.last(stats.days)
    assert today.joined == 2 and today.left == 0
    # The fixture makes an invite for each.
    assert [%{created_by: "Owner", joined: 1, active: true}, %{joined: 1}] = stats.invites

    :ok = Communities.leave_community(ctx.a, ctx.community.id)
    {:ok, stats} = CommunityStats.summary(ctx.owner, ctx.community.id)
    assert List.last(stats.days).left == 1
    assert stats.members == 2
    # Who is not kept.
    refute Map.has_key?(Repo.one(from c in MembershipChange, limit: 1), :user_id)
  end

  test "messages per day and channel, active members", ctx do
    for text <- ~w(a b c), do: {:ok, _} = send_text(ctx.a, ctx.text_channel.id, text)
    {:ok, _} = send_text(ctx.mod, ctx.text_channel.id, "d")
    {:ok, old} = send_text(ctx.owner, ctx.text_channel.id, "long ago")
    # Ten days ago, and out of the window.
    Repo.update_all(from(m in Message, where: m.id == ^old.id),
      set: [inserted_at: ago(60 * 24 * 10)]
    )

    {:ok, stats} = CommunityStats.summary(ctx.owner, ctx.community.id)
    assert length(stats.days) == 30
    assert List.last(stats.days).messages == 4
    assert List.last(stats.days).active == 2
    assert Enum.sum(Enum.map(stats.days, & &1.messages)) == 5
    assert stats.active_7 == 2
    assert stats.active_30 == 3
    assert [%{name: name, messages: 5, kind: "text"}] = stats.channels
    assert name == ctx.text_channel.name
  end

  test "time in voice lands in the hours it was spent", ctx do
    # 90 minutes, 30 of them before the hour (now) and so on: the total counts.
    session(ctx, ctx.a, 90, 0)
    # Still there: up to now.
    session(ctx, ctx.mod, 20, nil)
    # Before the window: nothing.
    session(ctx, ctx.owner, 60 * 24 * 40, 60 * 24 * 40 - 30)

    {:ok, stats} = CommunityStats.summary(ctx.owner, ctx.community.id)
    total = Enum.sum(Enum.map(stats.days, & &1.voice_minutes))
    assert total in 108..112
    assert Enum.sum(stats.hours) in 108..112
    assert Enum.count(stats.hours, &(&1 > 0)) in 2..3
    # Talking counts as active.
    assert stats.active_30 == 2
  end

  test "a session left open counts at most 12 hours", ctx do
    session(ctx, ctx.a, 60 * 20, nil)
    {:ok, stats} = CommunityStats.summary(ctx.owner, ctx.community.id)
    assert Enum.sum(stats.hours) in 715..721
  end

  test "the owner's offset moves the hours", ctx do
    session(ctx, ctx.a, 60, 0)
    {:ok, utc} = CommunityStats.summary(ctx.owner, ctx.community.id, 0)
    {:ok, ahead} = CommunityStats.summary(ctx.owner, ctx.community.id, 180)
    # Three hours ahead: each hour's minutes show three hours later.
    assert ahead.hours == Enum.map(0..23, &Enum.at(utc.hours, rem(&1 + 21, 24)))
    assert Enum.sum(ahead.hours) == Enum.sum(utc.hours)
  end

  test "a ban counts as leaving; old rows go", ctx do
    {:ok, _} = Moderation.ban(ctx.owner, ctx.community.id, ctx.a.id)
    {:ok, stats} = CommunityStats.summary(ctx.owner, ctx.community.id)
    assert List.last(stats.days).left == 1

    session(ctx, ctx.mod, 60 * 24 * 100, 60 * 24 * 100 - 5)
    Repo.update_all(MembershipChange, set: [inserted_at: ago(60 * 24 * 100)])
    assert CommunityStats.delete_old() == 4
  end
end
