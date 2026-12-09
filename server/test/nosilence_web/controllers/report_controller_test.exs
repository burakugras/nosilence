# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ReportControllerTest do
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
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    fixture = community_fixture(owner)
    for u <- [member, other], do: :ok = join_fixture(owner, fixture.community, u)
    {:ok, message} = send_text(other, fixture.text_channel.id, "spam spam")
    Map.merge(fixture, %{owner: owner, member: member, other: other, message: message})
  end

  test "report, list, count and resolve", ctx do
    %{community: c, member: m} = ctx
    body = %{message_id: ctx.message.id, category: "spam", note: "ads"}

    assert %{"id" => id} =
             authed(m) |> post(~p"/api/communities/#{c.id}/reports", body) |> json_response(201)

    assert %{"error" => "You have already reported this."} =
             authed(m) |> post(~p"/api/communities/#{c.id}/reports", body) |> json_response(409)

    assert authed(m) |> get(~p"/api/communities/#{c.id}/reports") |> json_response(403)

    assert %{"open" => 1} =
             authed(ctx.owner)
             |> get(~p"/api/communities/#{c.id}/reports/count")
             |> json_response(200)

    assert %{"reports" => [%{"id" => ^id, "note" => "ads", "message" => %{"exists" => true}}]} =
             authed(ctx.owner) |> get(~p"/api/communities/#{c.id}/reports") |> json_response(200)

    assert %{"closed" => 1} =
             authed(ctx.owner)
             |> post(~p"/api/communities/#{c.id}/reports/#{id}/resolve", %{
               resolution: "dismissed"
             })
             |> json_response(200)

    assert %{"reports" => [%{"resolution" => "dismissed", "resolved_by" => "Owner"}]} =
             authed(ctx.owner)
             |> get(~p"/api/communities/#{c.id}/reports?status=closed")
             |> json_response(200)
  end
end
