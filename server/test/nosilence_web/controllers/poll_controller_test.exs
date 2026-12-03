# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.PollControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.Accounts

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  test "a sealed poll message, votes, voters and the end" do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    %{community: c, text_channel: ch} = community_fixture(owner)
    :ok = join_fixture(owner, c, member)

    %{"message" => %{"id" => id, "poll" => %{"options" => 2, "multiple" => false}}} =
      authed(owner)
      |> post(
        ~p"/api/channels/#{ch.id}/messages",
        sealed_body(ch.id, "Pizza?", %{poll: %{options: 2, duration: 3600}})
      )
      |> json_response(201)

    assert authed(member) |> put(~p"/api/messages/#{id}/poll", %{choices: [1]}) |> response(204)

    %{"messages" => [%{"poll_votes" => votes}]} =
      authed(member) |> get(~p"/api/channels/#{ch.id}/messages") |> json_response(200)

    assert votes == %{"counts" => [0, 1], "voters" => 1, "mine" => [1]}

    assert %{"names" => ["Member"], "total" => 1} =
             authed(owner) |> get(~p"/api/messages/#{id}/poll/1") |> json_response(200)

    assert authed(member) |> post(~p"/api/messages/#{id}/poll/end") |> response(403)
    assert authed(owner) |> post(~p"/api/messages/#{id}/poll/end") |> response(204)

    assert %{"error" => "This poll has ended."} =
             authed(member)
             |> put(~p"/api/messages/#{id}/poll", %{choices: [0]})
             |> json_response(422)
  end
end
