# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.QueryGrowthTest do
  @moduledoc """
  Reading does not ask the database more as there is more to read (ADR 0194).
  Every GET route, taken from the router, is asked in a small world and again
  after it grew: the queries of one request are counted both times. One query a
  row is not seen with a few friends, and brings a server down with many.
  """
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Social}

  # A page may take a query or two more for something it had none of before.
  @more 3

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  defp ok!(conn) do
    assert conn.status in 200..299, "#{conn.request_path} #{conn.status}: #{conn.resp_body}"
    if conn.resp_body == "", do: %{}, else: Jason.decode!(conn.resp_body)
  end

  # Growing takes more in a second than a person may do.
  setup do
    limits = Application.fetch_env!(:nosilence, Nosilence.RateLimit)
    open = for {rule, opts} <- limits, do: {rule, Keyword.put(opts, :limit, 1_000_000)}
    Application.put_env(:nosilence, Nosilence.RateLimit, open)
    on_exit(fn -> Application.put_env(:nosilence, Nosilence.RateLimit, limits) end)
  end

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    username_fixture(owner, "owner")
    %{community: c, text_channel: text} = community_fixture(owner, "Grown")
    first = confirmed_user_fixture()
    username_fixture(first, "first")
    :ok = join_fixture(owner, c, first)
    second = confirmed_user_fixture()
    {:ok, root} = send_text(owner, text.id, "root")
    {:ok, group} = Social.create_group(owner, friends(owner, [first, second]), "G")
    {:ok, dm} = send_dm(owner, group.id, "hi")

    %{
      owner: owner,
      world: %{
        community: c,
        channel: text.id,
        root: root.id,
        conversation: group.id,
        dm: dm.id,
        first: first.id
      }
    }
  end

  defp friends(owner, users) do
    for u <- users do
      {:ok, :requested} = Social.request_friend(owner, {:id, u.id})
      :ok = Social.accept_friend(u, owner.id)
      u.id
    end
  end

  # One more of everything the owner can see in a list.
  defp grow(owner, w, i) do
    later = DateTime.utc_now() |> DateTime.add(3600 + i) |> DateTime.to_iso8601()
    u = confirmed_user_fixture(%{"display_name" => "U#{i}"})
    username_fixture(u, "user#{i}")
    :ok = join_fixture(owner, w.community, u)
    friends(owner, [u])
    o = fn -> authed(owner) end
    c = w.community.id

    {:ok, m} = send_text(u, w.channel, "m#{i}", %{"mentions" => [owner.id]})
    {:ok, _} = send_text(u, w.channel, "r#{i}", %{"reply_to" => w.root})
    {:ok, _} = send_text(u, w.channel, "t#{i}", %{"thread_id" => w.root})
    {:ok, own} = send_text(owner, w.channel, "own thread#{i}", %{"thread_id" => m.id})

    {:ok, poll} =
      send_text(u, w.channel, "p#{i}", %{"poll" => %{"options" => 2, "duration" => 3600}})

    o.() |> put("/api/messages/#{poll.id}/poll", %{choices: [0]}) |> ok!()
    o.() |> put("/api/messages/#{w.root}/reactions/%F0%9F%91%8D", %{}) |> ok!()
    authed(u) |> put("/api/messages/#{w.root}/reactions/%F0%9F%91%8D", %{}) |> ok!()
    if i < 5, do: o.() |> put("/api/messages/#{m.id}/pin", %{}) |> ok!()
    o.() |> put("/api/saved", %{kind: "channel", id: m.id, saved: true}) |> ok!()
    o.() |> put("/api/reminders", %{kind: "channel", id: m.id, at: later}) |> ok!()

    {:ok, direct} = Social.open_direct(owner, u.id)
    {:ok, dm} = send_dm(u, direct.id, "dm#{i}")
    {:ok, _} = send_dm(u, direct.id, "x")
    o.() |> put("/api/saved", %{kind: "conversation", id: dm.id, saved: true}) |> ok!()
    o.() |> put("/api/reminders", %{kind: "conversation", id: dm.id, at: later}) |> ok!()

    %{"channel" => %{"id" => channel}} =
      o.() |> post("/api/communities/#{c}/channels", %{name: "c#{i}", kind: "text"}) |> ok!()

    {:ok, _} = send_text(u, channel, "there")
    o.() |> put("/api/sidebar-pins/channel/#{channel}", %{}) |> ok!()
    o.() |> post("/api/communities/#{c}/categories", %{name: "Cat#{i}"}) |> ok!()

    %{"event" => %{"id" => event}} =
      o.()
      |> post("/api/communities/#{c}/events", %{
        title: "E#{i}",
        location: "Online",
        starts_at: later
      })
      |> ok!()

    authed(u) |> put("/api/events/#{event}/interest", %{interested: true}) |> ok!()
    if i < 9, do: o.() |> post("/api/channels/#{w.channel}/webhooks", %{name: "W#{i}"}) |> ok!()

    o.()
    |> post(
      "/api/scheduled",
      sealed_body(w.channel, "x", %{channel_id: w.channel, send_at: later, mentions: []})
    )
    |> ok!()

    authed(u)
    |> post("/api/communities/#{c}/reports", %{message_id: own.id, category: "spam"})
    |> ok!()

    # Another community of theirs, that the owner is in, with something new.
    %{community: other, text_channel: there} = community_fixture(u, "Other #{i}")
    :ok = join_fixture(u, other, owner)
    {:ok, _} = send_text(u, there.id, "hey", %{"mentions" => [owner.id]})

    gone = confirmed_user_fixture()
    :ok = join_fixture(owner, w.community, gone)
    {:ok, _} = Communities.remove_member(owner, c, gone.id)
    :ok
  end

  defp value("communities", w), do: w.community.id
  defp value("channels", w), do: w.channel
  defp value("messages", w), do: w.root
  defp value("conversations", w), do: w.conversation
  defp value("conversation-messages", w), do: w.dm
  defp value("users", w), do: w.first
  defp value("reactions", _w), do: "%F0%9F%91%8D"
  defp value("poll", _w), do: "0"
  defp value(_, _w), do: nil

  defp paths(w) do
    for %{verb: :get, path: "/api/" <> _ = path} <- Phoenix.Router.routes(NosilenceWeb.Router),
        segments = String.split(path, "/"),
        filled =
          Enum.zip_with([nil | segments], segments, fn
            before, ":" <> _ -> value(before, w)
            _, segment -> segment
          end),
        Enum.all?(filled),
        do: {path, Enum.join(filled, "/")}
  end

  defp count(user, path) do
    conn = authed(user)
    me = self()
    ref = make_ref()

    :telemetry.attach(
      ref,
      [:nosilence, :repo, :query],
      fn _, _, meta, _ -> send(me, {ref, meta.query}) end,
      nil
    )

    status = get(conn, path).status
    :telemetry.detach(ref)
    {status, drain(ref, [])}
  end

  defp drain(ref, seen) do
    receive do
      {^ref, query} -> drain(ref, [query | seen])
    after
      0 -> seen
    end
  end

  test "no route asks once for every row", %{owner: owner, world: w} do
    for i <- 1..2, do: grow(owner, w, i)
    before = Map.new(paths(w), fn {route, path} -> {route, count(owner, path)} end)
    for i <- 3..12, do: grow(owner, w, i)

    grown =
      for {route, path} <- paths(w),
          {_, small} = before[route],
          {status, large} = count(owner, path),
          length(large) - length(small) > @more or status >= 500 do
        {query, times} = (large -- small) |> Enum.frequencies() |> Enum.max_by(&elem(&1, 1))

        "#{route}: #{length(small)} -> #{length(large)}, #{times} times #{String.slice(query, 0, 200)}"
      end

    assert grown == []
    # The world is one the routes find something in.
    assert Enum.count(before, fn {_, {status, _}} -> status == 200 end) > 45
  end
end
