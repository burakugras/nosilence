# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.SearchControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import ExUnit.CaptureLog
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Accounts, Messaging}

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  test "a community's results carry their channel; the words are not logged", ctx do
    {:ok, m} = Messaging.send_message(ctx.owner, ctx.text_channel.id, "Gizli buluşma yeri")
    id = m.id
    ch = ctx.text_channel.id

    log =
      capture_log([level: :debug], fn ->
        assert %{
                 "results" => [%{"id" => ^id, "channel" => %{"id" => ^ch}}],
                 "has_more" => false
               } =
                 authed(ctx.member)
                 |> get(~p"/api/communities/#{ctx.community.id}/search?q=bulusma")
                 |> json_response(200)
      end)

    refute log =~ "bulusma"

    assert %{"error" => "invalid q"} =
             authed(ctx.member)
             |> get(~p"/api/communities/#{ctx.community.id}/search?q=")
             |> json_response(422)

    assert %{"results" => [], "has_more" => false} =
             authed(ctx.member)
             |> get(~p"/api/conversations/search?q=bulusma")
             |> json_response(200)
  end
end
