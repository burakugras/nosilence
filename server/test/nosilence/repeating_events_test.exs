# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.RepeatingEventsTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Accounts, Repo, ScheduledEvents}
  alias Nosilence.ScheduledEvents.{Event, Interest, Repeat}

  defp utc(iso), do: iso |> DateTime.from_iso8601() |> elem(1) |> DateTime.truncate(:second)
  defp local(at, zone), do: at |> DateTime.shift_zone!(zone) |> DateTime.to_naive()

  describe "the times of a series (ADR 0066)" do
    test "keep the wall clock through summer time" do
      # Tuesdays 21:00 in Berlin: UTC+1 in winter, UTC+2 in summer.
      first = utc("2027-03-23T20:00:00Z")
      second = Repeat.next("weekly", "Europe/Berlin", first, first)
      assert second == utc("2027-03-30T19:00:00Z")
      assert local(second, "Europe/Berlin") == ~N[2027-03-30 21:00:00]
    end

    test "every day, every two weeks, and after a gap" do
      first = utc("2027-01-05T18:00:00Z")
      assert Repeat.next("daily", "Europe/Istanbul", first, first) == utc("2027-01-06T18:00:00Z")

      assert Repeat.next("biweekly", "Europe/Istanbul", first, first) ==
               utc("2027-01-19T18:00:00Z")

      # Long after (the server was away): the first time after that moment.
      assert Repeat.next("weekly", "Europe/Istanbul", first, utc("2027-06-01T19:00:00Z")) ==
               utc("2027-06-08T18:00:00Z")
    end

    test "monthly: the same weekday of the month; a fifth one is the last" do
      # 2027-01-12 is the second Tuesday of January.
      first = utc("2027-01-12T18:00:00Z")

      assert Repeat.next("monthly", "Europe/Istanbul", first, first) ==
               utc("2027-02-09T18:00:00Z")

      # 2027-03-30 is the fifth (last) Tuesday of March; April's last is the 27th.
      last = utc("2027-03-30T18:00:00Z")
      assert Repeat.next("monthly", "Europe/Istanbul", last, last) == utc("2027-04-27T18:00:00Z")
    end

    test "stop after the last day" do
      first = utc("2027-01-05T18:00:00Z")
      assert Repeat.next("weekly", "Europe/Istanbul", first, first, ~D[2027-01-11]) == nil
      assert Repeat.next("weekly", "Europe/Istanbul", first, first, ~D[2027-01-12])
    end

    test "a time in the spring gap moves to just after it" do
      # 02:30 does not exist in Berlin on 2027-03-28.
      first = utc("2027-03-21T01:30:00Z")

      assert local(Repeat.next("weekly", "Europe/Berlin", first, first), "Europe/Berlin") ==
               ~N[2027-03-28 03:00:00]
    end
  end

  describe "a repeating event" do
    setup do
      owner = confirmed_user_fixture(%{"display_name" => "Owner"})
      member = confirmed_user_fixture(%{"display_name" => "Member"})
      fixture = community_fixture(owner)
      :ok = join_fixture(owner, fixture.community, member)
      Map.merge(fixture, %{owner: owner, member: member})
    end

    defp authed(user) do
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
    end

    defp weekly(ctx, extra \\ %{}) do
      starts = DateTime.utc_now(:second) |> DateTime.add(3600, :second)

      {:ok, event} =
        ScheduledEvents.create(
          ctx.owner,
          ctx.community.id,
          Map.merge(
            %{
              "title" => "Game night",
              "channel_id" => ctx.channel.id,
              "starts_at" => DateTime.to_iso8601(starts),
              "ends_at" => DateTime.to_iso8601(DateTime.add(starts, 7200, :second)),
              "repeat" => "weekly",
              "time_zone" => "Europe/Istanbul"
            },
            extra
          )
        )

      event
    end

    test "needs a known time zone and a last day not before the first", ctx do
      base = %{"title" => "X", "channel_id" => ctx.channel.id, "repeat" => "weekly"}
      starts = DateTime.utc_now(:second) |> DateTime.add(3600, :second) |> DateTime.to_iso8601()
      base = Map.put(base, "starts_at", starts)

      assert {:error, %Ecto.Changeset{errors: [time_zone: _]}} =
               ScheduledEvents.create(ctx.owner, ctx.community.id, base)

      assert {:error, %Ecto.Changeset{errors: [repeat: _]}} =
               ScheduledEvents.create(
                 ctx.owner,
                 ctx.community.id,
                 Map.merge(base, %{"repeat" => "hourly", "time_zone" => "Europe/Istanbul"})
               )

      assert {:error, %Ecto.Changeset{errors: [repeat_until: _]}} =
               ScheduledEvents.create(
                 ctx.owner,
                 ctx.community.id,
                 Map.merge(base, %{
                   "time_zone" => "Europe/Istanbul",
                   "repeat_until" => "2020-01-01"
                 })
               )
    end

    test "moves to its next time when a time ends, keeping its length and those interested",
         ctx do
      event = weekly(ctx)
      assert event.repeat == "weekly"
      :ok = ScheduledEvents.set_interest(ctx.member, event.id, true)

      # Its time is over (as the worker sees it later).
      later = DateTime.add(event.starts_at, 3 * 3600, :second)
      :ok = ScheduledEvents.tick(DateTime.add(event.starts_at, 60, :second))
      assert Repo.get!(Event, event.id).start_notified_at
      :ok = ScheduledEvents.tick(later)

      moved = Repo.get!(Event, event.id)

      assert is_nil(moved.ended_at) and is_nil(moved.started_at) and
               is_nil(moved.start_notified_at)

      assert DateTime.diff(moved.starts_at, event.starts_at) == 7 * 86_400
      assert DateTime.diff(moved.ends_at, moved.starts_at) == 7200
      assert Repo.get_by(Interest, event_id: event.id, user_id: ctx.member.id)
    end

    test "ending a time by hand moves it on; after its last day it ends", ctx do
      event = weekly(ctx)
      :ok = ScheduledEvents.start(ctx.owner, event.id)
      :ok = ScheduledEvents.finish(ctx.owner, event.id)
      moved = Repo.get!(Event, event.id)
      assert is_nil(moved.ended_at)
      assert DateTime.diff(moved.starts_at, event.starts_at) == 7 * 86_400

      today = DateTime.utc_now() |> DateTime.shift_zone!("Europe/Istanbul") |> DateTime.to_date()
      last = weekly(ctx, %{"repeat_until" => Date.to_iso8601(Date.add(today, 1))})
      :ok = ScheduledEvents.start(ctx.owner, last.id)
      :ok = ScheduledEvents.finish(ctx.owner, last.id)
      assert Repo.get!(Event, last.id).ended_at
    end

    test "moderators skip a time that is not on; members cannot", ctx do
      event = weekly(ctx)
      assert {:error, :forbidden} = ScheduledEvents.skip(ctx.member, event.id)
      :ok = ScheduledEvents.skip(ctx.owner, event.id)
      assert DateTime.diff(Repo.get!(Event, event.id).starts_at, event.starts_at) == 7 * 86_400

      :ok = ScheduledEvents.start(ctx.owner, event.id)
      assert {:error, :event_live} = ScheduledEvents.skip(ctx.owner, event.id)

      today = DateTime.utc_now() |> DateTime.shift_zone!("Europe/Istanbul") |> DateTime.to_date()
      once = weekly(ctx, %{"repeat_until" => Date.to_iso8601(Date.add(today, 1))})
      assert {:error, :last_time} = ScheduledEvents.skip(ctx.owner, once.id)
    end

    test "two who end or skip the same time move it on once (ADR 0204)", ctx do
      event = weekly(ctx)

      weeks = fn ->
        div(DateTime.diff(Repo.get!(Event, event.id).starts_at, event.starts_at), 604_800)
      end

      seen = DateTime.to_iso8601(event.starts_at)

      :ok = ScheduledEvents.start(ctx.owner, event.id, seen)
      assert :ok = ScheduledEvents.finish(ctx.owner, event.id, seen)
      assert :ok = ScheduledEvents.finish(ctx.owner, event.id, seen)
      assert weeks.() == 1
      # A late start does not start next week's.
      assert :ok = ScheduledEvents.start(ctx.owner, event.id, seen)
      assert Repo.get!(Event, event.id).started_at == nil

      seen = DateTime.to_iso8601(Repo.get!(Event, event.id).starts_at)
      assert :ok = ScheduledEvents.skip(ctx.owner, event.id, seen)
      assert :ok = ScheduledEvents.skip(ctx.owner, event.id, seen)
      assert weeks.() == 2

      for bad <- ["soon", 7, %{}],
          do:
            assert(
              {:error, {:invalid, "starts_at"}} = ScheduledEvents.finish(ctx.owner, event.id, bad)
            )

      assert {:error, :not_found} = ScheduledEvents.finish(ctx.owner, "nonsense", seen)
    end

    test "turning the repeat off clears its rule", ctx do
      event = weekly(ctx)
      {:ok, plain} = ScheduledEvents.update(ctx.owner, event.id, %{"repeat" => nil})
      assert plain.repeat == nil and plain.time_zone == nil and plain.series_start == nil
    end

    test "the API takes the rule and skips a time", ctx do
      starts = DateTime.utc_now(:second) |> DateTime.add(3600, :second) |> DateTime.to_iso8601()

      created =
        authed(ctx.owner)
        |> post(~p"/api/communities/#{ctx.community.id}/events", %{
          "title" => "Quiz",
          "location" => "Online",
          "starts_at" => starts,
          "repeat" => "monthly",
          "time_zone" => "Europe/Istanbul"
        })
        |> json_response(201)

      assert %{"repeat" => "monthly", "time_zone" => "Europe/Istanbul", "id" => id} =
               created["event"]

      assert authed(ctx.member) |> post(~p"/api/events/#{id}/skip") |> response(403)
      assert authed(ctx.owner) |> post(~p"/api/events/#{id}/skip") |> response(204)
    end
  end
end
