# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ThreadControllerTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.Accounts

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  test "a thread: replies, its page, the list, following and reading" do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    %{community: c, text_channel: ch} = community_fixture(owner)
    :ok = join_fixture(owner, c, member)

    %{"message" => %{"id" => root}} =
      authed(owner)
      |> post(~p"/api/channels/#{ch.id}/messages", sealed_body(ch.id, "Plans?"))
      |> json_response(201)

    %{"message" => %{"id" => reply, "thread_id" => ^root}} =
      authed(member)
      |> post(~p"/api/channels/#{ch.id}/messages", sealed_body(ch.id, "Sat", %{thread: root}))
      |> json_response(201)

    %{"messages" => [main], "threads_unread" => 1} =
      authed(owner) |> get(~p"/api/channels/#{ch.id}/messages") |> json_response(200)

    assert %{"id" => ^root, "thread" => %{"replies" => 1, "following" => true, "unread" => 1}} =
             main

    %{"messages" => [%{"id" => ^reply}], "root" => %{"id" => ^root}} =
      authed(owner)
      |> get(~p"/api/channels/#{ch.id}/messages?thread=#{root}")
      |> json_response(200)

    assert %{"threads" => [%{"id" => ^root}]} =
             authed(owner) |> get(~p"/api/channels/#{ch.id}/threads") |> json_response(200)

    assert authed(owner)
           |> post(~p"/api/channels/#{ch.id}/threads/#{root}/read", %{message_id: reply})
           |> response(204)

    assert authed(owner)
           |> delete(~p"/api/channels/#{ch.id}/threads/#{root}/follow")
           |> response(204)

    %{
      "messages" => [%{"thread" => %{"following" => false, "unread" => 0}}],
      "threads_unread" => 0
    } =
      authed(owner) |> get(~p"/api/channels/#{ch.id}/messages") |> json_response(200)

    assert authed(owner)
           |> put(~p"/api/channels/#{ch.id}/threads/#{root}/follow")
           |> response(204)

    assert authed(owner)
           |> get(~p"/api/channels/#{ch.id}/messages?thread=#{reply}")
           |> json_response(422)
  end
end
