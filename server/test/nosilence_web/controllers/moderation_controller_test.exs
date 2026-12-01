# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ModerationControllerTest do
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.Accounts

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  setup do
    room_with([])
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  test "a timeout: its end in the answer and in the refusal; members see it", ctx do
    %{community: c, text_channel: ch, member: m} = ctx

    assert %{"timed_out_until" => until} =
             authed(ctx.owner)
             |> put(~p"/api/communities/#{c.id}/members/#{m.id}/timeout", %{seconds: 300})
             |> json_response(200)

    assert %{"error" => "You are timed out in this community.", "timed_out_until" => ^until} =
             authed(m)
             |> post(~p"/api/channels/#{ch.id}/messages", sealed_body(ch.id, "hi"))
             |> json_response(403)

    assert %{"members" => members} =
             authed(m) |> get(~p"/api/communities/#{c.id}/members") |> json_response(200)

    assert %{"timed_out_until" => ^until} = Enum.find(members, &(&1["user_id"] == m.id))
  end

  test "ban, list, unban and the log", ctx do
    %{community: c, member: m} = ctx
    {:ok, token, _} = Nosilence.Communities.create_invite(ctx.owner, c.id)

    assert authed(ctx.owner)
           |> put(~p"/api/communities/#{c.id}/bans/#{m.id}", %{reason: "spam"})
           |> response(204)

    assert %{"error" => "You are banned from this community."} =
             authed(m) |> post(~p"/api/invites/accept", %{token: token}) |> json_response(403)

    assert %{"bans" => [%{"user" => %{"id" => _}, "reason" => "spam"}]} =
             authed(ctx.owner) |> get(~p"/api/communities/#{c.id}/bans") |> json_response(200)

    assert authed(ctx.owner) |> delete(~p"/api/communities/#{c.id}/bans/#{m.id}") |> response(204)

    assert %{"entries" => [%{"action" => "unban"}, %{"action" => "ban"}], "kept_days" => 90} =
             authed(ctx.owner)
             |> get(~p"/api/communities/#{c.id}/moderation-log")
             |> json_response(200)
  end
end
