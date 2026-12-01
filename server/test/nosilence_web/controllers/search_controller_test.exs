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

  test "a community's results carry their channel; fingerprints are not logged", ctx do
    # The app indexes word starts as keyed fingerprints (ADR 0030); a stand-in here.
    token = "bulusmaTok1"

    {:ok, m} =
      send_text(ctx.owner, ctx.text_channel.id, "Gizli buluşma yeri", %{
        "search_tokens" => [token]
      })

    id = m.id
    ch = ctx.text_channel.id

    search = fn body ->
      authed(ctx.member) |> post(~p"/api/communities/#{ctx.community.id}/search", body)
    end

    log =
      capture_log([level: :debug], fn ->
        assert %{
                 "results" => [%{"id" => ^id, "channel" => %{"id" => ^ch}, "key_version" => 1}],
                 "has_more" => false
               } = search.(%{q: "", tokens: %{"1" => [token]}}) |> json_response(200)
      end)

    refute log =~ token

    assert %{"error" => "invalid q"} = search.(%{q: ""}) |> json_response(422)

    # Conversations: fingerprints per conversation; none of the member's match.
    assert %{"results" => [], "has_more" => false} =
             authed(ctx.member)
             |> post(~p"/api/conversations/search", %{
               q: "",
               tokens: %{Ecto.UUID.generate() => %{"1" => [token]}}
             })
             |> json_response(200)
  end
end
