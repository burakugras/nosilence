# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.World do
  @moduledoc """
  Tests: a community, a group and what people do in them, one more of
  everything at a time (`grow/3`). For what must hold however much there is
  (ADR 0194), and once some of it is gone (ADR 0195).
  """
  use NosilenceWeb.ConnCase

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Social}

  def authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  def ok!(conn) do
    assert conn.status in 200..299, "#{conn.request_path} #{conn.status}: #{conn.resp_body}"
    if conn.resp_body == "", do: %{}, else: Jason.decode!(conn.resp_body)
  end

  @doc "Growing takes more in a second than a person may do: no limits for this test."
  def without_limits do
    limits = Application.fetch_env!(:nosilence, Nosilence.RateLimit)
    open = for {rule, opts} <- limits, do: {rule, Keyword.put(opts, :limit, 1_000_000)}
    Application.put_env(:nosilence, Nosilence.RateLimit, open)

    ExUnit.Callbacks.on_exit(fn ->
      Application.put_env(:nosilence, Nosilence.RateLimit, limits)
    end)
  end

  @doc "An owner, their community and a group."
  def small do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    username_fixture(owner, "owner")
    %{community: c, text_channel: text} = community_fixture(owner, "Grown")
    first = confirmed_user_fixture()
    username_fixture(first, "first")
    :ok = join_fixture(owner, c, first)
    # Someone besides the owner has to be there to look at reports (ADR 0205).
    :ok = Communities.set_role(owner, c.id, first.id, "moderator")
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

  @doc "One more of everything the owner can see in a list."
  def grow(owner, w, i) do
    later = DateTime.utc_now() |> DateTime.add(3600 + i) |> DateTime.to_iso8601()
    u = confirmed_user_fixture(%{"display_name" => "U#{i}"})
    username_fixture(u, "user#{i}")
    :ok = join_fixture(owner, w.community, u)
    friends(owner, [u])
    o = fn -> authed(owner) end
    c = w.community.id

    {:ok, m} = send_text(u, w.channel, "m#{i}", %{"mentions" => [owner.id]})
    {:ok, _} = send_text(u, w.channel, "r#{i}", %{"reply_to" => w.root})
    {:ok, _} = send_text(u, w.channel, "t#{i}", %{"thread" => w.root})
    {:ok, own} = send_text(owner, w.channel, "own thread#{i}", %{"thread" => m.id})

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
end
