# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.FairShareTest do
  @moduledoc """
  One person cannot take the server from the others, and what is made is made
  once (ADR 0198). Not async: the limits are lowered.
  """
  use NosilenceWeb.ConnCase, async: false

  import Ecto.Query
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures
  import NosilenceWeb.World, only: [authed: 1]

  alias Nosilence.Accounts.UserToken
  alias Nosilence.{Accounts, Communities, Repo, Social}
  alias Nosilence.Communities.{Category, Channel, Community}
  alias Nosilence.Social.Conversation

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    Map.put(community_fixture(owner), :owner, owner)
  end

  defp lowered(module, change) do
    before = Application.fetch_env!(:nosilence, module)
    Application.put_env(:nosilence, module, Keyword.merge(before, change))
    on_exit(fn -> Application.put_env(:nosilence, module, before) end)
  end

  describe "limits" do
    test "all a user asks for together, and only theirs", %{owner: owner} do
      lowered(Nosilence.RateLimit, request: [limit: 3, window: 60_000])

      for path <- ~w(/api/me /api/friends /api/inbox),
          do: authed(owner) |> get(path) |> json_response(200)

      conn = authed(owner) |> get("/api/places")
      assert %{"reason" => "Too many requests."} = json_response(conn, 429)
      assert [_] = get_resp_header(conn, "retry-after")
      other = confirmed_user_fixture(%{"display_name" => "Other"})
      assert authed(other) |> get("/api/places") |> json_response(200)
    end

    test "downloads of all data", %{owner: owner} do
      lowered(Nosilence.RateLimit, data_export: [limit: 1, window: 60_000])
      assert authed(owner) |> get("/api/account/export") |> json_response(200)
      assert authed(owner) |> get("/api/account/export") |> json_response(429)
      assert authed(owner) |> get("/api/account/deletion") |> json_response(200)
    end

    test "changes every member hears of", %{owner: owner, community: c} do
      lowered(Nosilence.RateLimit, community_change: [limit: 2, window: 60_000])
      rename = fn name -> authed(owner) |> patch("/api/communities/#{c.id}", %{name: name}) end
      assert rename.("One").status < 300
      assert rename.("Two").status < 300
      assert rename.("Three") |> json_response(429)
      assert Repo.get!(Community, c.id).name == "Two"

      assert authed(owner) |> post("/api/communities/#{c.id}/events", %{}) |> json_response(429)
      # Reading goes on.
      assert authed(owner) |> get("/api/communities/#{c.id}") |> json_response(200)
    end

    test "coming and going, and how many one is in", %{owner: owner, community: c} do
      lowered(Nosilence.RateLimit, community_join: [limit: 1, window: 60_000])
      guest = confirmed_user_fixture(%{"display_name" => "Guest"})
      {:ok, token, invite} = Communities.create_invite(owner, c.id)
      assert {:ok, _} = Communities.accept_invite(guest, token)
      # A second click joins nothing.
      assert {:ok, _} = Communities.accept_invite(guest, token)
      :ok = Communities.leave_community(guest, c.id)
      assert {:error, :rate_limited, :community_join, _} = Communities.accept_invite(guest, token)
      assert authed(guest) |> post("/api/invites/accept", %{token: token}) |> json_response(429)

      lowered(Communities, max_joined: 0)
      body = authed(guest) |> post("/api/invites/accept", %{token: token}) |> json_response(422)
      assert body["error"] =~ "up to 0 communities"
      # A refused join does not use the invite up.
      assert Repo.reload!(invite).uses == 1
    end

    test "sessions of one account: the longest unused end", %{owner: owner} do
      lowered(Nosilence.AccountSecurity, max_sessions: 2)
      Repo.delete_all(UserToken.by_user_query(owner, "session"))
      [old, used] = for _ <- 1..2, do: Accounts.create_session(owner)
      {%{id: id}, _} = Accounts.get_session(old)
      long_ago = DateTime.add(DateTime.utc_now(:second), -3600)
      Repo.update_all(from(t in UserToken, where: t.id == ^id), set: [last_seen_at: long_ago])
      NosilenceWeb.Endpoint.subscribe(NosilenceWeb.Gateway.Socket.session_topic(id))
      new = Accounts.create_session(owner)
      assert_received %Phoenix.Socket.Broadcast{event: "disconnect"}
      refute Accounts.get_session(old)
      assert Accounts.get_session(used)
      assert Accounts.get_session(new)
    end

    test "a session just made never ends, though many are of one second", %{owner: owner} do
      lowered(Nosilence.AccountSecurity, max_sessions: 3)

      for _ <- 1..30 do
        token = Accounts.create_session(owner)
        assert Accounts.get_session(token)
      end

      assert Repo.aggregate(UserToken.by_user_query(owner, "session"), :count) == 3
    end
  end

  describe "made once, asked for twice" do
    test "a community, its channel, category and event", %{owner: owner, community: c} do
      body = twice(owner, "/api/communities", %{name: "New"}, Community)
      at = "/api/communities/#{c.id}"
      twice(owner, at <> "/channels", %{name: "new", kind: "text"}, Channel)
      twice(owner, at <> "/categories", %{name: "New"}, Category)
      starts = DateTime.utc_now(:second) |> DateTime.add(3600) |> DateTime.to_iso8601()
      event = %{title: "Night", location: "Here", starts_at: starts}
      twice(owner, at <> "/events", event, Nosilence.ScheduledEvents.Event)

      # Another person's number finds nothing of theirs.
      other = confirmed_user_fixture(%{"display_name" => "Other"})
      assert authed(other) |> post("/api/communities", body) |> json_response(422)
      bad = Map.put(body, :client_id, "one")
      assert authed(owner) |> post("/api/communities", bad) |> json_response(422)
    end

    test "even when the limit was reached with it", %{owner: owner} do
      body = %{name: "Last", client_id: Ecto.UUID.generate()}
      first = authed(owner) |> post("/api/communities", body) |> json_response(201)
      lowered(Communities, max_owned: 1)
      assert authed(owner) |> post("/api/communities", body) |> json_response(201) == first
    end

    test "a group and a scheduled message", %{owner: owner} = ctx do
      friends = for n <- 1..2, do: confirmed_user_fixture(%{"display_name" => "Friend #{n}"})
      {:ok, owner} = Social.set_username(owner, "owner#{System.unique_integer([:positive])}")

      for f <- friends do
        {:ok, :requested} = Social.request_friend(f, owner.username)
        :ok = Social.accept_friend(owner, f.id)
      end

      ids = Enum.map(friends, & &1.id)
      twice(owner, "/api/conversations", %{member_ids: ids, name: "Trio"}, Conversation)

      {:ok, channel} =
        Communities.create_channel(owner, ctx.community.id, %{"name" => "t", "kind" => "text"})

      at = DateTime.utc_now() |> DateTime.add(3600) |> DateTime.to_iso8601()
      body = sealed_body(channel.id, "later", %{channel_id: channel.id, send_at: at})
      twice(owner, "/api/scheduled", body, Nosilence.ScheduledMessages.Entry)
    end
  end

  # Asks twice with one number, then once without: two are there.
  defp twice(user, path, body, schema) do
    body = Map.put(body, :client_id, Ecto.UUID.generate())
    before = Repo.aggregate(schema, :count)
    ask = fn -> authed(user) |> post(path, body) |> json_response(201) end
    first = ask.()
    assert ask.() == first
    assert Repo.aggregate(schema, :count) == before + 1
    refute inspect(first) =~ body.client_id
    authed(user) |> post(path, Map.delete(body, :client_id)) |> json_response(201)
    assert Repo.aggregate(schema, :count) == before + 2
    body
  end
end
