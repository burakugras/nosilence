# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ScheduledEventsTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Accounts, Communities, Events, Repo, ScheduledEvents}
  alias Nosilence.ScheduledEvents.Event

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    stranger = confirmed_user_fixture(%{"display_name" => "Stranger"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    :ok = join_fixture(owner, fixture.community, other)
    Map.merge(fixture, %{owner: owner, member: member, other: other, stranger: stranger})
  end

  defp at(seconds), do: DateTime.utc_now(:second) |> DateTime.add(seconds, :second)
  defp iso(seconds), do: DateTime.to_iso8601(at(seconds))

  defp game_night(ctx, extra \\ %{}) do
    {:ok, event} =
      ScheduledEvents.create(
        ctx.owner,
        ctx.community.id,
        Map.merge(
          %{"title" => " Game night ", "channel_id" => ctx.channel.id, "starts_at" => iso(3600)},
          extra
        )
      )

    event
  end

  test "moderators and the owner create events; members see them", ctx do
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))
    # Members hear it on their own topic too: Home lists every community's events.
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
    event = game_night(ctx, %{"description" => "Bring snacks"})
    assert_receive %Phoenix.Socket.Broadcast{topic: "community:" <> _, event: "events_changed"}
    cid = ctx.community.id

    assert_receive %Phoenix.Socket.Broadcast{
      topic: "user:" <> _,
      event: "events_changed",
      payload: %{community_id: ^cid}
    }

    assert event.title == "Game night"
    assert event.status == "scheduled"
    # No end given: three hours after the start.
    assert DateTime.diff(event.end_at, event.starts_at) == 3 * 3600

    assert {:error, :forbidden} =
             ScheduledEvents.create(ctx.member, ctx.community.id, %{
               "title" => "Mine",
               "location" => "Park",
               "starts_at" => iso(3600)
             })

    assert {:error, :not_found} = ScheduledEvents.list(ctx.stranger, ctx.community.id)
    assert {:ok, [listed]} = ScheduledEvents.list(ctx.member, ctx.community.id)
    assert listed.id == event.id
    assert listed.creator.display_name == "Owner"

    assert :ok = Communities.set_role(ctx.owner, ctx.community.id, ctx.member.id, "moderator")

    assert {:ok, %{location: "The park"}} =
             ScheduledEvents.create(ctx.member, ctx.community.id, %{
               "title" => "Picnic",
               "location" => "The park",
               "starts_at" => iso(7200)
             })
  end

  test "a place is a voice channel here or a written place, and times make sense", ctx do
    base = %{"title" => "Night", "starts_at" => iso(3600)}
    create = &ScheduledEvents.create(ctx.owner, ctx.community.id, Map.merge(base, &1))

    assert {:error, %Ecto.Changeset{errors: [location: _]}} = create.(%{})

    assert {:error, %Ecto.Changeset{errors: [location: _]}} =
             create.(%{"channel_id" => ctx.channel.id, "location" => "Park"})

    assert {:error, %Ecto.Changeset{errors: [channel_id: _]}} =
             create.(%{"channel_id" => ctx.text_channel.id})

    assert {:error, %Ecto.Changeset{errors: [starts_at: _]}} =
             create.(%{"location" => "Park", "starts_at" => iso(-3600)})

    assert {:error, %Ecto.Changeset{errors: [ends_at: _]}} =
             create.(%{"location" => "Park", "ends_at" => iso(1800)})

    assert {:error, %Ecto.Changeset{errors: [ends_at: _]}} =
             create.(%{"location" => "Park", "ends_at" => iso(3600 + 25 * 3600)})

    assert {:error, %Ecto.Changeset{errors: [title: _]}} =
             create.(%{"location" => "Park", "title" => "   "})

    assert {:ok, %{ends_at: ends}} = create.(%{"location" => "Park", "ends_at" => iso(5400)})
    assert ends
  end

  test "interest is counted for members only, and can be taken back", ctx do
    event = game_night(ctx)
    assert :ok = ScheduledEvents.set_interest(ctx.member, event.id, true)
    assert :ok = ScheduledEvents.set_interest(ctx.member, event.id, true)
    assert :ok = ScheduledEvents.set_interest(ctx.other, event.id, true)
    assert {:error, :not_found} = ScheduledEvents.set_interest(ctx.stranger, event.id, true)

    assert {:ok, [%{interested: [a, b]}]} = ScheduledEvents.list(ctx.owner, ctx.community.id)
    assert [a, b] == [ctx.member.id, ctx.other.id]

    assert :ok = ScheduledEvents.set_interest(ctx.member, event.id, false)
    assert {:ok, [%{interested: [only]}]} = ScheduledEvents.list(ctx.owner, ctx.community.id)
    assert only == ctx.other.id

    # Someone who left is not counted.
    :ok = Communities.leave_community(ctx.other, ctx.community.id)
    assert {:ok, [%{interested: []}]} = ScheduledEvents.list(ctx.owner, ctx.community.id)
  end

  test "it starts at its time and tells those interested, once", ctx do
    event = game_night(ctx)
    :ok = ScheduledEvents.set_interest(ctx.member, event.id, true)
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.other.id))

    assert :ok = ScheduledEvents.tick(at(60))
    refute_receive %Phoenix.Socket.Broadcast{event: "event_started"}

    assert :ok = ScheduledEvents.tick(at(3601))

    assert_receive %Phoenix.Socket.Broadcast{
      topic: "user:" <> to,
      event: "event_started",
      payload: %{title: "Game night", community_name: "Nosilence Fans", channel_id: channel}
    }

    assert to == ctx.member.id
    assert channel == ctx.channel.id
    assert :ok = ScheduledEvents.tick(at(3700))
    refute_receive %Phoenix.Socket.Broadcast{event: "event_started"}

    # Three hours later it ends by itself and leaves the list.
    assert :ok = ScheduledEvents.tick(at(3600 + 3 * 3600 + 1))
    assert Repo.get!(Event, event.id).ended_at
    assert {:ok, []} = ScheduledEvents.list(ctx.member, ctx.community.id)
    assert {:error, :event_ended} = ScheduledEvents.set_interest(ctx.member, event.id, true)

    # A week after it ended it is gone.
    assert :ok = ScheduledEvents.tick(at(3600 + 3 * 3600 + 8 * 86_400))
    refute Repo.get(Event, event.id)
  end

  test "moderators start it early, edit it and end it; members cannot", ctx do
    event = game_night(ctx)
    :ok = ScheduledEvents.set_interest(ctx.member, event.id, true)
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))

    assert {:error, :forbidden} = ScheduledEvents.start(ctx.member, event.id)
    assert :ok = ScheduledEvents.start(ctx.owner, event.id)
    assert_receive %Phoenix.Socket.Broadcast{event: "event_started"}
    assert {:ok, [%{status: "live"}]} = ScheduledEvents.list(ctx.member, ctx.community.id)

    # Started: the start stays; the rest can change.
    assert {:ok, edited} =
             ScheduledEvents.update(ctx.owner, event.id, %{
               "title" => "Game night 2",
               "starts_at" => iso(9000),
               "channel_id" => nil,
               "location" => "Upstairs"
             })

    assert edited.title == "Game night 2"
    assert edited.location == "Upstairs"
    assert edited.starts_at == event.starts_at
    assert edited.interested == [ctx.member.id]

    # Its time comes: not told again.
    assert :ok = ScheduledEvents.tick(at(3601))
    refute_receive %Phoenix.Socket.Broadcast{event: "event_started"}

    assert {:error, :forbidden} = ScheduledEvents.finish(ctx.member, event.id)
    assert :ok = ScheduledEvents.finish(ctx.owner, event.id)
    assert {:ok, []} = ScheduledEvents.list(ctx.member, ctx.community.id)
    assert {:error, :event_ended} = ScheduledEvents.update(ctx.owner, event.id, %{"title" => "x"})
  end

  test "deleting an event, and at most fifty open", ctx do
    event = game_night(ctx)
    assert {:error, :forbidden} = ScheduledEvents.delete(ctx.member, event.id)
    assert :ok = ScheduledEvents.delete(ctx.owner, event.id)
    assert {:ok, []} = ScheduledEvents.list(ctx.member, ctx.community.id)
    assert {:error, :not_found} = ScheduledEvents.delete(ctx.owner, event.id)

    for _ <- 1..ScheduledEvents.max_open(), do: game_night(ctx)

    assert {:error, :too_many_events} =
             ScheduledEvents.create(ctx.owner, ctx.community.id, %{
               "title" => "One more",
               "location" => "Park",
               "starts_at" => iso(3600)
             })
  end

  test "a deleted voice channel leaves the event without a place; the export has it", ctx do
    event = game_night(ctx)
    :ok = ScheduledEvents.set_interest(ctx.member, event.id, true)
    Repo.delete!(Repo.get!(Nosilence.Communities.Channel, ctx.channel.id))
    assert {:ok, [%{channel_id: nil}]} = ScheduledEvents.list(ctx.owner, ctx.community.id)

    assert %{created: [%{title: "Game night"}], interested: []} =
             ScheduledEvents.for_export(ctx.owner)

    assert %{interested: [%{event_id: id}]} = ScheduledEvents.for_export(ctx.member)
    assert id == event.id
  end

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  test "upcoming: live and this week's in the user's communities, and later ones they want",
       ctx do
    soon = game_night(ctx, %{"title" => "Soon", "starts_at" => iso(2 * 86_400)})
    later = game_night(ctx, %{"title" => "Later", "starts_at" => iso(20 * 86_400)})
    _unwanted = game_night(ctx, %{"title" => "Unwanted", "starts_at" => iso(30 * 86_400)})
    live = game_night(ctx, %{"title" => "Live", "starts_at" => iso(3 * 86_400)})
    :ok = ScheduledEvents.start(ctx.owner, live.id)
    :ok = ScheduledEvents.set_interest(ctx.member, later.id, true)

    # Another community the member is not in.
    elsewhere = community_fixture(ctx.stranger, "Elsewhere")

    {:ok, _} =
      ScheduledEvents.create(ctx.stranger, elsewhere.community.id, %{
        "title" => "Not mine",
        "location" => "Park",
        "starts_at" => iso(3600)
      })

    member_id = ctx.member.id

    assert [
             %{
               title: "Live",
               status: "live",
               community_name: "Nosilence Fans",
               channel_name: "General"
             },
             %{title: "Soon", status: "scheduled"},
             %{title: "Later", interested: [^member_id]}
           ] = ScheduledEvents.upcoming(ctx.member)

    assert [%{title: "Live"}] = ScheduledEvents.upcoming(ctx.member, 1)
    assert soon.id in Enum.map(ScheduledEvents.upcoming(ctx.owner), & &1.id)

    assert %{"events" => [%{"title" => "Live", "community_id" => _} | _]} =
             authed(ctx.member) |> get(~p"/api/events/upcoming") |> json_response(200)
  end

  test "the API", ctx do
    created =
      authed(ctx.owner)
      |> post(~p"/api/communities/#{ctx.community.id}/events", %{
        "title" => "Quiz",
        "location" => "Online",
        "starts_at" => iso(3600)
      })
      |> json_response(201)

    id = created["event"]["id"]

    assert %{"events" => [%{"id" => ^id}]} =
             authed(ctx.member)
             |> get(~p"/api/communities/#{ctx.community.id}/events")
             |> json_response(200)

    assert authed(ctx.member)
           |> put(~p"/api/events/#{id}/interest", %{"interested" => true})
           |> response(204)

    assert authed(ctx.member) |> post(~p"/api/events/#{id}/start") |> response(403)
    assert authed(ctx.owner) |> post(~p"/api/events/#{id}/start") |> response(204)
    assert authed(ctx.owner) |> post(~p"/api/events/#{id}/end") |> response(204)

    assert %{"error" => "This event has ended."} =
             authed(ctx.owner)
             |> patch(~p"/api/events/#{id}", %{"title" => "x"})
             |> json_response(422)

    assert authed(ctx.owner) |> delete(~p"/api/events/#{id}") |> response(204)
  end
end
