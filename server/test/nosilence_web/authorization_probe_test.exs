# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.AuthorizationProbeTest do
  @moduledoc """
  Every API route that names something, asked by someone with no right to it
  (ADR 0148). The routes come from the router itself, so a route added later
  is probed too, without anyone writing a test for it.

  A world is built through the API as its owner: a community with a member,
  its channels, a message, a thread, a category, an invite, an event, a
  webhook, emoji, a sticker, a sound, a report, a scheduled message, and a
  group conversation with a message. Each route's parameters are filled with
  those real ids, and the route is called as:

    * a stranger: signed in, in nothing of the owner's;
    * the member: in the community and the conversation, with no role.

  The stranger may get no 2xx anywhere but on the routes listed in
  `@stranger_may`; the member none on the routes in `@member_may_not`.

  The same routes, asked by the owner with nonsense in every field, answer with
  a refusal and never crash (ADR 0185).
  """
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures
  import Nosilence.LiveKitStub
  import Phoenix.ChannelTest, only: [subscribe_and_join: 3]
  require Phoenix.ChannelTest

  alias Nosilence.{Accounts, Social}
  alias Nosilence.Storage.Memory

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  defp created!(conn, status \\ 201), do: json_response(conn, status)

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    stranger = confirmed_user_fixture(%{"display_name" => "Stranger"})
    %{community: c, text_channel: text, channel: voice} = community_fixture(owner, "Probed")
    moderator = confirmed_user_fixture(%{"display_name" => "Moderator"})
    third = confirmed_user_fixture(%{"display_name" => "Third"})
    :ok = join_fixture(owner, c, member)
    :ok = join_fixture(owner, c, moderator)
    :ok = join_fixture(owner, c, third)
    :ok = Nosilence.Communities.set_role(owner, c.id, moderator.id, "moderator")
    room_with([])

    o = authed(owner)
    {:ok, message} = send_text(owner, text.id, "hello")
    {:ok, reply} = send_text(member, text.id, "in a thread", %{"thread" => message.id})

    %{"category" => %{"id" => category}} =
      o |> post(~p"/api/communities/#{c.id}/categories", %{name: "Cat"}) |> created!()

    {:ok, _, invite} = Nosilence.Communities.create_invite(owner, c.id)

    starts = DateTime.utc_now() |> DateTime.add(3600) |> DateTime.to_iso8601()

    %{"event" => %{"id" => event}} =
      authed(owner)
      |> post(~p"/api/communities/#{c.id}/events", %{
        "title" => "Quiz",
        "location" => "Online",
        "starts_at" => starts
      })
      |> created!()

    %{"webhook" => %{"id" => webhook}} =
      authed(owner) |> post("/api/channels/#{text.id}/webhooks", %{name: "Deploys"}) |> created!()

    %{"id" => emoji} =
      authed(owner) |> post(~p"/api/communities/#{c.id}/emoji", %{bytes: 900}) |> created!()

    %{"id" => sticker} =
      authed(owner) |> post(~p"/api/communities/#{c.id}/stickers", %{bytes: 900}) |> created!()

    %{"id" => sound} =
      authed(owner) |> post(~p"/api/communities/#{c.id}/sounds", %{bytes: 900}) |> created!()

    for {kind, id} <- [{"e", emoji}, {"e", sticker}, {"s", sound}],
        do: Memory.put("#{kind}/#{id}", 900)

    %{"id" => report} =
      authed(member)
      |> post(~p"/api/communities/#{c.id}/reports", %{message_id: message.id, category: "spam"})
      |> created!()

    member_name = username_fixture(member, "member")
    username_fixture(owner, "owner")
    {:ok, :requested} = Social.request_friend(owner, member_name)
    :ok = Social.accept_friend(member, owner.id)
    {:ok, :requested} = Social.request_friend(owner, username_fixture(third, "third"))
    :ok = Social.accept_friend(third, owner.id)
    {:ok, group} = Social.create_group(owner, [member.id, third.id], "G")
    {:ok, dm} = send_dm(owner, group.id, "hi there")

    later = DateTime.utc_now() |> DateTime.add(600) |> DateTime.to_iso8601()

    %{"scheduled" => %{"id" => scheduled}} =
      authed(owner)
      |> post(
        "/api/scheduled",
        sealed_body(text.id, "later", %{channel_id: text.id, send_at: later, mentions: []})
      )
      |> created!()

    [%{"id" => session} | _] =
      authed(owner)
      |> get(~p"/api/account/sessions")
      |> json_response(200)
      |> Map.fetch!("sessions")

    world = %{
      community: c.id,
      channels:
        c.id
        |> then(&Nosilence.Communities.get_community(owner, &1))
        |> elem(1)
        |> Map.fetch!(:channels)
        |> Enum.map(& &1.id),
      channel: text.id,
      voice: voice.id,
      message: message.id,
      thread: message.id,
      reply: reply.id,
      category: category,
      invite: invite.id,
      event: event,
      webhook: webhook,
      emoji: emoji,
      sticker: sticker,
      sound: sound,
      report: report,
      conversation: group.id,
      conversation_message: dm.id,
      scheduled: scheduled,
      session: session,
      owner: owner.id,
      member: member.id,
      # Who a community or conversation action is aimed at; set per probe.
      target: member.id
    }

    %{
      owner: owner,
      member: member,
      moderator: moderator,
      third: third,
      stranger: stranger,
      world: world
    }
  end

  # The id a parameter takes, by the path segment before it.
  # A voice token is for a voice channel.
  defp fill("/api/channels/:channel_id/voice-token", w),
    do: "/api/channels/#{w.voice}/voice-token"

  # A place is pinned to the sidebar by its kind: here a channel.
  defp fill("/api/sidebar-pins/:type/:id", w), do: "/api/sidebar-pins/channel/#{w.channel}"

  defp fill(path, w) do
    segs = String.split(path, "/")
    Enum.zip([nil | segs], segs) |> Enum.map_join("/", fn {prev, seg} -> value(prev, seg, w) end)
  end

  defp value(_prev, ":emoji", _w), do: "%F0%9F%91%8D"
  defp value(_prev, ":option", _w), do: "0"
  defp value(_prev, ":type", _w), do: "community"
  defp value(_prev, ":secret", _w), do: "nope"
  defp value("communities", ":id", w), do: w.community
  defp value("communities", ":community_id", w), do: w.community
  defp value("channels", ":channel_id", w), do: w.channel
  defp value("messages", ":id", w), do: w.message
  defp value("conversation-messages", ":message_id", w), do: w.conversation_message
  defp value("conversations", ":id", w), do: w.conversation
  defp value("conversations", ":conversation_id", w), do: w.conversation
  defp value("threads", ":thread_id", w), do: w.thread
  defp value("categories", ":category_id", w), do: w.category
  defp value("invites", ":invite_id", w), do: w.invite
  defp value("events", ":id", w), do: w.event
  defp value("webhooks", ":id", w), do: w.webhook
  defp value("hooks", ":id", w), do: w.webhook
  defp value("emoji", ":emoji_id", w), do: w.emoji
  defp value("stickers", ":sticker_id", w), do: w.sticker
  defp value("sounds", ":sound_id", w), do: w.sound
  defp value("reports", ":report_id", w), do: w.report
  defp value("scheduled", ":id", w), do: w.scheduled
  defp value("sessions", ":id", w), do: w.session
  # In a community or a conversation, the person acted on is its member;
  # elsewhere (friends, blocks, avatars) the owner.
  defp value("members", ":user_id", w), do: w.target
  defp value("bans", ":user_id", w), do: w.target
  defp value("voice", ":user_id", w), do: w.target
  defp value(_prev, ":user_id", w), do: w.owner
  defp value(_prev, ":transfer_id", _w), do: Ecto.UUID.generate()
  # /notification-settings/:type/:id: a community's.
  defp value(":type", ":id", w), do: w.community
  defp value(prev, ":" <> name, _w), do: flunk("no value for :#{name} after #{prev}")
  defp value(_prev, seg, _w), do: seg

  defp api_routes do
    for %{verb: verb, path: "/api/" <> _ = path} <- Phoenix.Router.routes(NosilenceWeb.Router),
        String.contains?(path, ":"),
        do: {verb, path}
  end

  # A body that names the world's things under the names the API takes them
  # by, so a request is turned away for who asks, not for its shape.
  defp body(w) do
    sealed_body(w.channel, "probe", %{
      message_id: w.message,
      channel_id: w.channel,
      conversation_id: w.conversation,
      user_id: w.member,
      user_ids: [w.member],
      name: "Probe",
      title: "Probe",
      bytes: 900,
      key_version: 1,
      role: "moderator",
      option: 0,
      options: [0],
      kind: "community",
      id: w.community,
      level: "all",
      minutes: 5,
      seconds: 5,
      reason: "probe",
      category: "spam",
      categories: [w.category],
      channels: [%{id: w.channel}],
      saved: true
    })
  end

  # Each request in a savepoint, rolled back: every route sees the same world,
  # whatever the one before it deleted.
  defp ask(user, verb, path, w) do
    {:error, status} =
      Nosilence.Repo.transaction(fn -> Nosilence.Repo.rollback(request(user, verb, path, w)) end)

    status
  end

  # Routes that check a body's shape before who asks: given one that passes,
  # so the probe reaches the check of who asks.
  defp body_for(path, w) do
    sealed = %{sealed: "YQ==", signature: "YQ=="}

    case path |> String.split("/") |> Enum.take(-2) do
      [_, "keys"] ->
        %{version: 2, envelopes: %{w.owner => sealed}, escrow: "YQ=="}

      ["keys", "share"] ->
        %{envelopes: [Map.merge(sealed, %{user_id: w.member, version: 1})]}

      ["keys", "escrow"] ->
        %{version: 1, escrow: "YQ=="}

      ["channels", "order"] ->
        %{ids: w.channels}

      [_, "announcement"] ->
        %{on: true}

      [_, "interest"] ->
        %{interested: true}

      [_, picture] when picture in ["avatar", "picture"] ->
        %{image: Base.encode64(Nosilence.WebpFixtures.lossless(64, 64))}

      ["verifications", _] ->
        %{identity_key: "YQ==", signature: "YQ=="}

      [_, "verify"] ->
        %{verification: "abcdefgh", step: "request"}

      ["threads", _] ->
        %{message_id: w.reply}

      [_, "read"] ->
        %{message_id: read_up_to(path, w)}

      _ ->
        %{}
    end
  end

  defp read_up_to(path, w) do
    cond do
      path =~ "/threads/" -> w.reply
      path =~ "/conversations/" -> w.conversation_message
      true -> w.message
    end
  end

  defp request(user, verb, path, w) do
    conn = authed(user)

    try do
      case verb do
        :get -> get(conn, path)
        :post -> post(conn, path, Map.merge(body(w), body_for(path, w)))
        :put -> put(conn, path, Map.merge(body(w), body_for(path, w)))
        :patch -> patch(conn, path, Map.merge(body(w), body_for(path, w)))
        :delete -> delete(conn, path, body(w))
      end
      |> Map.fetch!(:status)
    rescue
      e -> {:raised, Plug.Exception.status(e), e.__struct__}
    end
  end

  # "VERB /path" of each route that answered `user` with a 2xx (or raised).
  defp allowed(user, w) do
    for {verb, path} <- api_routes(),
        status = ask(user, verb, fill(path, w), w),
        not is_integer(status) or status in 200..299,
        do: "#{verb |> to_string() |> String.upcase()} #{path}"
  end

  # What anyone signed in may do to anyone: block them, and keep their own
  # marks and settings (no effect on others).
  @anyone [
    "POST /api/blocks/:user_id",
    "DELETE /api/blocks/:user_id",
    "DELETE /api/me/verifications/:user_id",
    "DELETE /api/notification-settings/:type/:id",
    "DELETE /api/sidebar-pins/:type/:id"
  ]

  # A member with no role, acting on another member: read, write, react, vote,
  # follow threads, their own settings; in the group, any member pins and
  # renames (ADR 0023, 0031); a call.
  @member @anyone ++
            [
              "GET /api/communities/:id",
              # Who sees a picture reads what the person says of themselves (ADR 0160).
              "GET /api/users/:user_id/bio",
              "GET /api/communities/:id/members",
              "GET /api/communities/:id/emoji",
              "GET /api/communities/:id/stickers",
              "GET /api/communities/:id/sounds",
              "GET /api/communities/:id/keys",
              "GET /api/communities/:id/ownership",
              "GET /api/communities/:community_id/events",
              "DELETE /api/communities/:id/membership",
              "POST /api/communities/:id/onboarding",
              "GET /api/channels/:channel_id/messages",
              "POST /api/channels/:channel_id/messages",
              "GET /api/channels/:channel_id/pins",
              "GET /api/channels/:channel_id/files",
              "POST /api/channels/:channel_id/read",
              "POST /api/channels/:channel_id/voice-token",
              "POST /api/conversations/:id/read",
              "GET /api/channels/:channel_id/threads",
              "PUT /api/channels/:channel_id/threads/:thread_id/follow",
              "DELETE /api/channels/:channel_id/threads/:thread_id/follow",
              "POST /api/channels/:channel_id/threads/:thread_id/read",
              "GET /api/messages/:id/reactions/:emoji",
              "PUT /api/messages/:id/reactions/:emoji",
              "DELETE /api/messages/:id/reactions/:emoji",
              "GET /api/messages/:id/poll/:option",
              "PUT /api/events/:id/interest",
              "GET /api/conversations/:id/messages",
              "POST /api/conversations/:id/messages",
              "GET /api/conversations/:id/pins",
              "GET /api/conversations/:id/files",
              "PATCH /api/conversations/:id",
              "POST /api/conversations/:id/call",
              "POST /api/conversations/:id/call/decline",
              "GET /api/conversations/:conversation_id/keys",
              "GET /api/conversation-messages/:message_id/reactions/:emoji",
              "PUT /api/conversation-messages/:message_id/reactions/:emoji",
              "DELETE /api/conversation-messages/:message_id/reactions/:emoji",
              "GET /api/conversation-messages/:message_id/poll/:option",
              "PUT /api/conversation-messages/:message_id/pin",
              "DELETE /api/conversation-messages/:message_id/pin",
              "PUT /api/notification-settings/:type/:id",
              "PUT /api/sidebar-pins/:type/:id",
              "DELETE /api/friends/:user_id",
              "POST /api/users/:user_id/verify"
            ]

  # A moderator also runs the community's day to day (the Policy module's
  # list): bans and the log, reports, emoji, stickers, sounds, slow mode, the
  # word filter, invites, webhooks, events, and any message (history, delete,
  # pin). Never structure, roles, ownership or statistics, and never on the
  # owner.
  @moderator @member ++
               [
                 "GET /api/communities/:id/bans",
                 "GET /api/communities/:id/moderation-log",
                 "POST /api/communities/:id/reports",
                 "GET /api/communities/:id/reports",
                 "GET /api/communities/:id/reports/count",
                 "POST /api/communities/:id/emoji",
                 "PUT /api/communities/:id/emoji/:emoji_id",
                 "DELETE /api/communities/:id/emoji/:emoji_id",
                 "POST /api/communities/:id/stickers",
                 "PUT /api/communities/:id/stickers/:sticker_id",
                 "DELETE /api/communities/:id/stickers/:sticker_id",
                 "POST /api/communities/:id/sounds",
                 "PUT /api/communities/:id/sounds/:sound_id",
                 "DELETE /api/communities/:id/sounds/:sound_id",
                 "PUT /api/channels/:channel_id/slow-mode",
                 "PUT /api/communities/:id/word-filter",
                 "GET /api/communities/:id/invites",
                 "POST /api/communities/:id/invites",
                 "DELETE /api/invites/:invite_id",
                 "GET /api/channels/:channel_id/webhooks",
                 "POST /api/channels/:channel_id/webhooks",
                 "PATCH /api/webhooks/:id",
                 "POST /api/webhooks/:id/renew",
                 "PUT /api/webhooks/:id/avatar",
                 "DELETE /api/webhooks/:id/avatar",
                 "DELETE /api/webhooks/:id",
                 "PATCH /api/events/:id",
                 "DELETE /api/events/:id",
                 "POST /api/events/:id/start",
                 "POST /api/events/:id/end",
                 "POST /api/events/:id/skip",
                 "POST /api/communities/:community_id/events",
                 "GET /api/messages/:id/history",
                 "DELETE /api/messages/:id",
                 "PUT /api/messages/:id/pin",
                 "DELETE /api/messages/:id/pin"
               ]

  test "a stranger gets nothing of anyone else's", ctx do
    assert allowed(ctx.stranger, ctx.world) -- @anyone == []
  end

  test "a member cannot run the community or act on another member", ctx do
    world = %{ctx.world | target: ctx.third.id}
    assert allowed(ctx.member, world) -- @member == []
  end

  test "a moderator never acts on the owner, nor changes structure, roles or ownership", ctx do
    world = %{ctx.world | target: ctx.owner.id}
    assert allowed(ctx.moderator, world) -- @moderator == []

    # Nor on another moderator: acting on someone needs a higher rank.
    :ok =
      Nosilence.Communities.set_role(ctx.owner, ctx.world.community, ctx.third.id, "moderator")

    assert allowed(ctx.moderator, %{ctx.world | target: ctx.third.id}) -- @moderator == []
  end

  # Someone who was in (ADR 0193): what they kept there must not go on telling
  # them about it.
  describe "someone no longer in the community and the group" do
    setup ctx do
      w = ctx.world
      later = DateTime.utc_now() |> DateTime.add(600) |> DateTime.to_iso8601()
      m = fn -> authed(ctx.member) end

      for {kind, id} <- [{"channel", w.message}, {"conversation", w.conversation_message}] do
        m.() |> put("/api/saved", %{kind: kind, id: id, saved: true}) |> done!()
        m.() |> put("/api/reminders", %{kind: kind, id: id, at: later}) |> done!()
      end

      for {type, id} <- [
            {"community", w.community},
            {"channel", w.channel},
            {"conversation", w.conversation}
          ] do
        if type != "community",
          do: m.() |> put("/api/sidebar-pins/#{type}/#{id}", %{}) |> done!()

        m.()
        |> put("/api/notification-settings/#{type}/#{id}", %{level: "all"})
        |> done!()
      end

      m.() |> put("/api/events/#{w.event}/interest", %{interested: true}) |> done!()

      m.()
      |> post(
        "/api/scheduled",
        sealed_body(w.channel, "x", %{channel_id: w.channel, send_at: later, mentions: []})
      )
      |> done!()

      # Named there, for the inbox.
      {:ok, named} = send_text(ctx.owner, w.channel, "you", %{"mentions" => [w.member]})

      {:ok, _} = Nosilence.Communities.remove_member(ctx.owner, w.community, w.member)

      authed(ctx.owner)
      |> delete("/api/conversations/#{w.conversation}/members/#{w.member}")
      |> done!()

      %{named: named.id}
    end

    defp done!(conn) do
      assert conn.status in 200..299, "#{conn.status}: #{conn.resp_body}"
      conn
    end

    test "may ask for no more than a stranger", ctx do
      :ok = Social.remove_friend(ctx.owner, ctx.member.id)
      # Their own scheduled message was another one.
      assert allowed(ctx.member, ctx.world) -- @anyone == []
    end

    test "finds nothing of it in their own lists", ctx do
      w = ctx.world

      ids =
        [w.community, w.channel, w.voice, w.conversation, w.event, ctx.named, "Probed", "Quiz"]

      lists =
        for %{verb: :get, path: "/api/" <> _ = path} <- Phoenix.Router.routes(NosilenceWeb.Router),
            not String.contains?(path, ":"),
            # What they wrote and set there themselves stays theirs: ids they
            # had, no names of theirs or words of others.
            path not in ~w(/api/account/export /api/scheduled /api/notification-settings),
            conn = authed(ctx.member) |> get(path),
            id <- ids,
            String.contains?(conn.resp_body || "", id),
            do: "#{path}: #{if id in ["Probed", "Quiz"], do: id, else: name_of(ctx, id)}"

      assert lists == []
    end

    defp name_of(ctx, id),
      do: Enum.find_value(ctx.world, "named", fn {k, v} -> if v == id, do: k end)

    test "hears nothing of it when a reminder comes due", ctx do
      Nosilence.Repo.update_all(Nosilence.Reminders.Entry,
        set: [remind_at: DateTime.add(DateTime.utc_now(), -60)]
      )

      Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(ctx.member.id))
      Nosilence.Reminders.tick()
      refute_receive %Phoenix.Socket.Broadcast{}, 100
    end
  end

  # Routes that take what they act on in the body, not the path.
  test "a stranger cannot name someone else's things in a body", ctx do
    w = ctx.world
    later = DateTime.utc_now() |> DateTime.add(600) |> DateTime.to_iso8601()
    s = authed(ctx.stranger)

    asks = [
      {:put, "/api/saved", %{kind: "channel", id: w.message, saved: true}},
      {:put, "/api/saved", %{kind: "conversation", id: w.conversation_message, saved: true}},
      {:put, "/api/reminders", %{kind: "channel", id: w.message, at: later}},
      {:put, "/api/reminders", %{kind: "conversation", id: w.conversation_message, at: later}},
      {:post, "/api/scheduled",
       sealed_body(w.channel, "x", %{channel_id: w.channel, send_at: later, mentions: []})},
      {:post, "/api/scheduled",
       sealed_dm_body(w.conversation, "x", %{
         conversation_id: w.conversation,
         send_at: later,
         mentions: []
       })},
      # Not friends, nothing shared: no conversation, direct or group.
      {:post, "/api/conversations", %{user_id: w.owner}},
      {:post, "/api/conversations", %{member_ids: [w.owner, w.member], name: "G"}}
    ]

    send = fn user, {verb, path, body} ->
      Phoenix.ConnTest.dispatch(authed(user), @endpoint, verb, path, body).status
    end

    for ask <- asks do
      status = send.(ctx.stranger, ask)
      assert status in 400..499, "stranger: #{inspect(ask)} -> #{status}"
    end

    # Control: the member, who may, gets each of the first six done; so the
    # stranger was turned away for who they are, not for the request.
    for ask <- Enum.take(asks, 6) do
      status = send.(ctx.member, ask)
      assert status in 200..299, "member: #{inspect(ask)} -> #{status}"
    end

    # And nothing was kept for the stranger.
    assert %{"saved" => []} = s |> get(~p"/api/saved/ids") |> json_response(200)
    assert %{"reminders" => []} = s |> get(~p"/api/reminders") |> json_response(200)
    assert %{"scheduled" => []} = s |> get(~p"/api/scheduled") |> json_response(200)
  end

  # The live topics: joined only by who may (community member, voice
  # channel's community member, conversation member, the user themselves).
  test "a stranger joins no one else's live topic", ctx do
    w = ctx.world

    topics = [
      {"community:" <> w.community, %{}},
      {"voice:" <> w.voice, %{"key_package" => Base.encode64("kp")}},
      {"call:" <> w.conversation, %{"key_package" => Base.encode64("kp")}},
      {"user:" <> w.owner, %{}}
    ]

    join = fn user, topic, params ->
      {:ok, socket} =
        Phoenix.ChannelTest.connect(NosilenceWeb.Gateway.Socket, %{},
          connect_info: %{auth_token: NosilenceWeb.Gateway.Socket.sign_ticket(user)}
        )

      subscribe_and_join(socket, topic, params)
    end

    for {topic, params} <- topics do
      assert {:error, %{reason: "not_found"}} = join.(ctx.stranger, topic, params), topic
    end

    # Control: the owner joins the community and their own topic.
    assert {:ok, _, _} = join.(ctx.owner, "community:" <> w.community, %{})
    assert {:ok, _, _} = join.(ctx.owner, "user:" <> w.owner, %{})
  end

  # Blocked in a direct conversation: the history stays readable (ADR 0015);
  # nothing more, but declining a ring, which changes nothing.
  @blocked [
    "GET /api/conversations/:id/messages",
    "GET /api/conversations/:id/files",
    "GET /api/conversations/:id/pins",
    "GET /api/conversations/:conversation_id/keys",
    "GET /api/conversation-messages/:message_id/reactions/:emoji",
    "GET /api/conversation-messages/:message_id/poll/:option",
    "POST /api/conversations/:id/call/decline",
    # Their own read position.
    "POST /api/conversations/:id/read"
  ]

  test "a blocked person only reads the direct conversation they had", ctx do
    {:ok, direct} = Social.open_direct(ctx.owner, ctx.member.id)
    {:ok, said} = send_dm(ctx.owner, direct.id, "before the block")
    :ok = Social.block(ctx.owner, ctx.member.id)

    world = %{
      ctx.world
      | conversation: direct.id,
        conversation_message: said.id,
        target: ctx.owner.id
    }

    conversation_routes =
      allowed(ctx.member, world) |> Enum.filter(&String.contains?(&1, "conversation"))

    assert conversation_routes -- @blocked == []
  end

  # Routes the owner, who may, still does not get done with this world: the
  # body would need what only the apps make (keys sealed to every member,
  # signatures, search fingerprints, a layout, a poll, an event's times), or
  # the target is not in that state (nobody banned, no avatar, no offer, the
  # owner cannot leave, befriend or block themselves). Every other route the
  # owner gets done, so the refusals above were for who asked. A new route
  # either gets done by the owner here or is added to this list, on purpose.
  @owner_unreached [
    "POST /api/hooks/:id/:secret",
    "PUT /api/me/verifications/:user_id",
    "POST /api/users/:user_id/verify",
    "POST /api/communities/:id/search",
    "POST /api/communities/:id/keys",
    "POST /api/communities/:id/keys/share",
    "POST /api/communities/:id/keys/escrow",
    "DELETE /api/communities/:id/bans/:user_id",
    "PUT /api/communities/:id/members/:user_id/timeout",
    "POST /api/communities/:id/reports",
    "POST /api/communities/:id/reports/:report_id/resolve",
    "PUT /api/communities/:id/emoji/:emoji_id",
    "PUT /api/communities/:id/stickers/:sticker_id",
    "PUT /api/communities/:id/sounds/:sound_id",
    "PUT /api/communities/:id/layout",
    "POST /api/communities/:id/ownership",
    "POST /api/ownership-offers/:transfer_id/accept",
    "POST /api/ownership-offers/:transfer_id/decline",
    "DELETE /api/communities/:id/membership",
    "POST /api/communities/:id/channels",
    "GET /api/webhooks/:id/avatar",
    "GET /api/communities/:id/picture",
    "POST /api/communities/:community_id/events",
    "PATCH /api/events/:id",
    "POST /api/events/:id/skip",
    "PUT /api/messages/:id/poll",
    "POST /api/messages/:id/poll/end",
    "GET /api/users/:user_id/avatar",
    "POST /api/friends/:user_id/accept",
    "DELETE /api/friends/:user_id",
    "POST /api/blocks/:user_id",
    "POST /api/conversations/:id/members",
    "PUT /api/conversation-messages/:message_id/poll",
    "POST /api/conversation-messages/:message_id/poll/end",
    "POST /api/conversations/:conversation_id/keys",
    "POST /api/conversations/:conversation_id/keys/share",
    "POST /api/conversations/:conversation_id/keys/escrow"
  ]

  test "control: the owner gets every route done but those listed", ctx do
    unreached =
      for {verb, path} <- api_routes(),
          status = ask(ctx.owner, verb, fill(path, ctx.world), ctx.world),
          not is_integer(status) or status not in 200..299,
          do: "#{verb |> to_string() |> String.upcase()} #{path}"

    assert Enum.sort(unreached) == Enum.sort(@owner_unreached)
  end

  # ---- Nonsense (ADR 0185) -------------------------------------------------

  # Every name a body or a query may use.
  @names ~w(id ids user_id user_ids name title text content ciphertext params message_id channel_id
            conversation_id community_id thread_id category_id reply_to thread emoji option options
            choices poll group size starts_at ends_at send_at remind_at repeat time_zone location
            description until duration seconds minutes hours level type kind capacity color bytes
            width height key_version search_tokens mentions mention attachments embeds image version
            envelopes escrow sealed signature identity_key verification step password
            current_password code secret email username display_name locale bio look status
            status_text friend_requests_from community_members_can_message age_confirmed word_filter
            welcome rules channels categories saved on interested order positions items muted
            max_uses expires_in_hours reason delete_messages note category resolution message user
            token ticket template query terms before after around cursor filter unread limit url
            candidates confirm confirm_email replace member_ids role active group_chats nonce)
  # What no field is for: nothing, the wrong kind, a zero byte, broken UTF-8
  # is refused before (the JSON parser), far too large, far too long.
  @nonsense [
    nil,
    "",
    "x",
    <<0>>,
    7,
    -1,
    99_999_999_999_999_999_999,
    1.5,
    true,
    [],
    [nil],
    [%{}],
    ["x", 7],
    %{},
    %{"x" => %{}},
    "9999-99-99T99:99:99Z",
    "00000000-0000-0000-0000-000000000000",
    String.duplicate("a", 70_000)
  ]

  defp all_routes do
    for %{verb: verb, path: "/api/" <> _ = path} <- Phoenix.Router.routes(NosilenceWeb.Router),
        path != "/api/livekit/webhook",
        do: {verb, path}
  end

  defp broken?(status) when is_integer(status), do: status >= 500
  defp broken?({:raised, status, _}), do: status >= 500

  defp send_nonsense(user, verb, path, params) do
    {:error, answer} =
      Nosilence.Repo.transaction(fn ->
        conn = authed(user)

        answer =
          try do
            case verb do
              :get -> get(conn, path <> "?" <> query(params))
              :post -> post(conn, path, params)
              :put -> put(conn, path, params)
              :patch -> patch(conn, path, params)
              :delete -> delete(conn, path, params)
            end
            |> Map.fetch!(:status)
          rescue
            e -> {:raised, Plug.Exception.status(e), {e.__struct__, where(__STACKTRACE__)}}
          catch
            kind, _ -> {:raised, 500, {kind, where(__STACKTRACE__)}}
          end

        Nosilence.Repo.rollback(answer)
      end)

    answer
  end

  # A query has only text and lists or maps of it.
  defp query(params) do
    params
    |> Enum.flat_map(fn
      {k, v} when is_map(v) -> [{"#{k}[x]", "1"}]
      {k, v} when is_list(v) -> [{"#{k}[]", "x"}]
      {k, v} -> [{k, to_string(v)}]
    end)
    |> URI.encode_query()
  end

  defp where(stack) do
    Enum.find_value(stack, fn {m, f, a, at} ->
      if String.starts_with?(inspect(m), "Nosilence") and
           not String.ends_with?(inspect(m), "Test"),
         do: "#{inspect(m)}.#{f}/#{if is_list(a), do: length(a), else: a}:#{at[:line]}"
    end)
  end

  # In parts: a test may keep its database connection for two minutes.
  @parts 6
  for part <- 0..(@parts - 1) do
    @tag :nonsense
    @tag timeout: 120_000
    test "nonsense is refused, never a crash (#{part + 1} of #{@parts})", ctx do
      %{owner: owner, world: w} = ctx
      limits = Application.fetch_env!(:nosilence, Nosilence.RateLimit)
      on_exit(fn -> Application.put_env(:nosilence, Nosilence.RateLimit, limits) end)

      Application.put_env(
        :nosilence,
        Nosilence.RateLimit,
        for({rule, _} <- limits, do: {rule, [limit: 1_000_000, window: 1_000]})
      )

      :rand.seed(:exsss, {1, 2, unquote(part)})
      mine = all_routes() |> Enum.drop(unquote(part)) |> Enum.take_every(@parts)

      broken =
        for {verb, route} <- mine,
            {path, params} <- nonsense_for(verb, route, w),
            answer = send_nonsense(owner, verb, path, params),
            broken?(answer),
            do: {verb, route, answer}

      assert Enum.uniq(broken) == []
    end
  end

  defp nonsense_for(verb, route, w) do
    path = fill(route, w)

    good =
      if(verb == :get, do: %{}, else: Map.merge(body(w), body_for(path, w)))
      |> Jason.encode!()
      |> Jason.decode!()

    in_path =
      if route =~ ":",
        do:
          for(
            bad <- ["x", "%00", String.duplicate("9", 300), "null"],
            do: {String.replace(route, ~r/:[a-z_]+/, bad), %{}}
          ),
        else: []

    Enum.map(@nonsense, fn bad -> {path, Map.new(@names, &{&1, bad})} end) ++
      for(key <- Map.keys(good), do: {path, Map.put(good, key, Enum.random(@nonsense))}) ++
      for(_ <- 1..3, do: {path, Map.put(good, Enum.random(@names), Enum.random(@nonsense))}) ++
      in_path
  end
end
