# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.SidebarPinsTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Events, Privacy, SidebarPins, Social}

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    stranger = confirmed_user_fixture(%{"display_name" => "Stranger"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    {:ok, dm} = Social.open_direct(owner, member.id)
    Map.merge(fixture, %{owner: owner, member: member, stranger: stranger, dm: dm})
  end

  defp ids(user), do: Enum.map(SidebarPins.list(user), & &1.id)

  defp more_channels(ctx, n) do
    for i <- 1..n do
      {:ok, ch} =
        Communities.create_channel(ctx.owner, ctx.community.id, %{
          "name" => "extra #{i}",
          "kind" => "text"
        })

      ch.id
    end
  end

  test "channels and conversations, in order, with what a channel's row shows", ctx do
    ch = ctx.text_channel.id
    assert :ok = SidebarPins.pin(ctx.member, "channel", ch)
    assert :ok = SidebarPins.pin(ctx.member, "conversation", ctx.dm.id)
    # Pinned already: once is enough.
    assert :ok = SidebarPins.pin(ctx.member, "channel", ch)

    {:ok, _} = send_text(ctx.owner, ch, "hello")
    {:ok, _} = send_text(ctx.owner, ch, "you there?", %{"mentions" => [ctx.member.id]})

    assert [
             %{type: "channel", id: ^ch, unread: 2, mentions: 1, kind: "text"} = row,
             %{type: "conversation"} = talk
           ] = SidebarPins.list(ctx.member)

    assert row.name == ctx.text_channel.name and row.community_id == ctx.community.id
    assert talk == %{type: "conversation", id: ctx.dm.id}
    # One's own list only.
    assert SidebarPins.list(ctx.owner) == []

    assert :ok = SidebarPins.unpin(ctx.member, "channel", ch)
    assert ids(ctx.member) == [ctx.dm.id]
  end

  test "only places the user is in; hidden once they left", ctx do
    ch = ctx.text_channel.id
    assert {:error, :not_found} = SidebarPins.pin(ctx.stranger, "channel", ch)
    assert {:error, :not_found} = SidebarPins.pin(ctx.stranger, "conversation", ctx.dm.id)
    assert {:error, :not_found} = SidebarPins.pin(ctx.member, "channel", "nope")
    assert {:error, {:invalid, "type"}} = SidebarPins.pin(ctx.member, "community", ch)

    :ok = SidebarPins.pin(ctx.member, "channel", ch)
    assert %{sidebar_pins: [%{channel_id: ^ch}]} = Privacy.export(ctx.member)
    :ok = Communities.leave_community(ctx.member, ctx.community.id)
    assert SidebarPins.list(ctx.member) == []
    assert %{sidebar_pins: []} = Privacy.export(ctx.member)
  end

  test "reordered; ids not pinned are passed over, pinned ones not named stay below", ctx do
    [a, b, c] = more_channels(ctx, 3)
    for id <- [a, b, c], do: :ok = SidebarPins.pin(ctx.member, "channel", id)

    assert :ok = SidebarPins.reorder(ctx.member, [c, Ecto.UUID.generate(), a])
    assert ids(ctx.member) == [c, a, b]
    # A new one goes last.
    :ok = SidebarPins.pin(ctx.member, "conversation", ctx.dm.id)
    assert ids(ctx.member) == [c, a, b, ctx.dm.id]

    assert {:error, {:invalid, "ids"}} = SidebarPins.reorder(ctx.member, "a")
    assert :ok = SidebarPins.reorder(ctx.member, [%{}, nil])
    assert ids(ctx.member) == [c, a, b, ctx.dm.id]
  end

  test "at most 20", ctx do
    [last | rest] = more_channels(ctx, SidebarPins.max() + 1)
    for id <- rest, do: :ok = SidebarPins.pin(ctx.member, "channel", id)
    assert {:error, :too_many_pinned} = SidebarPins.pin(ctx.member, "channel", last)
    # One of them again is no more than there were.
    assert :ok = SidebarPins.pin(ctx.member, "channel", hd(rest))
  end

  test "the user's apps hear of changes, also when a pinned channel is renamed or deleted",
       ctx do
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
    ch = ctx.text_channel.id
    changed = fn -> assert_receive %Phoenix.Socket.Broadcast{event: "sidebar_pins_changed"} end

    :ok = SidebarPins.pin(ctx.member, "channel", ch)
    changed.()
    {:ok, _} = Communities.rename_channel(ctx.owner, ch, "renamed")
    changed.()
    assert [%{name: "renamed"}] = SidebarPins.list(ctx.member)
    {:ok, _} = Communities.set_announcement(ctx.owner, ch, true)
    changed.()
    {:ok, _} = Communities.delete_channel(ctx.owner, ch)
    changed.()
    assert SidebarPins.list(ctx.member) == []
  end

  test "the API", ctx do
    ch = ctx.text_channel.id

    api = fn ->
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(ctx.member))
    end

    assert api.() |> put("/api/sidebar-pins/channel/#{ch}") |> response(204)
    assert api.() |> put("/api/sidebar-pins/conversation/#{ctx.dm.id}") |> response(204)
    assert api.() |> put("/api/sidebar-pins", %{ids: [ctx.dm.id, ch]}) |> response(204)

    assert %{"pins" => [%{"type" => "conversation"}, %{"type" => "channel", "id" => ^ch}]} =
             api.() |> get("/api/sidebar-pins") |> json_response(200)

    assert api.() |> put("/api/sidebar-pins", %{}) |> json_response(422)
    assert api.() |> delete("/api/sidebar-pins/channel/#{ch}") |> response(204)
    assert ids(ctx.member) == [ctx.dm.id]
    assert build_conn() |> get("/api/sidebar-pins") |> json_response(401)
  end
end
