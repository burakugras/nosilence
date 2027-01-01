# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.MixedIdsTest do
  @moduledoc """
  Someone who may do everything in their own community names a thing of another
  one in the same request (ADR 0200): the right checked must be the right to
  the thing itself, not only to the community in the path.
  """
  use NosilenceWeb.ConnCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.{Accounts, Repo}

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  defp made!(conn), do: json_response(conn, 201)

  defp place(owner, name) do
    %{community: c, text_channel: text, channel: voice} = community_fixture(owner, name)
    member = confirmed_user_fixture()
    :ok = join_fixture(owner, c, member)
    {:ok, message} = send_text(owner, text.id, "hello")
    {:ok, reply} = send_text(owner, text.id, "reply", %{"thread" => message.id})

    uploads =
      for kind <- ~w(emoji stickers sounds), into: %{} do
        %{"id" => id} =
          authed(owner) |> post("/api/communities/#{c.id}/#{kind}", %{bytes: 900}) |> made!()

        prefix = %{"emoji" => "e", "stickers" => "e", "sounds" => "s"}[kind]
        Nosilence.Storage.Memory.put("#{prefix}/#{id}", 900)
        {kind, id}
      end

    %{"category" => %{"id" => category}} =
      authed(owner) |> post("/api/communities/#{c.id}/categories", %{name: "Cat"}) |> made!()

    {:ok, theirs} = send_text(member, text.id, "spam")

    %{"id" => report} =
      authed(owner)
      |> post("/api/communities/#{c.id}/reports", %{message_id: theirs.id, category: "spam"})
      |> made!()

    {:ok, all} = Nosilence.Communities.get_community(owner, c.id)

    %{
      reply: reply.id,
      channels: Enum.map(all.channels, & &1.id),
      categories: Enum.map(all.categories, & &1.id),
      owner: owner,
      member: member.id,
      id: c.id,
      text: text.id,
      voice: voice.id,
      message: message.id,
      uploads: uploads,
      category: category,
      report: report
    }
  end

  setup do
    room_with([])
    mine = place(confirmed_user_fixture(), "Mine")
    theirs = place(confirmed_user_fixture(), "Theirs")
    %{mine: mine, theirs: theirs}
  end

  # Rolled back: every request meets the same world.
  defp ask(user, {verb, path, body}) do
    {:error, answer} =
      Repo.transaction(fn ->
        conn = Phoenix.ConnTest.dispatch(authed(user), @endpoint, verb, path, body)
        Repo.rollback({conn.status, conn.resp_body})
      end)

    answer
  end

  # `at` is the community in the path; `of` the one the thing belongs to.
  defp asks(at, of) do
    c = "/api/communities/#{at.id}"
    later = DateTime.utc_now() |> DateTime.add(3600) |> DateTime.to_iso8601()

    uploads =
      for {kind, id} <- of.uploads,
          verb <- [:put, :delete],
          do: {verb, "#{c}/#{kind}/#{id}", %{ciphertext: Base.encode64("x"), key_version: 1}}

    uploads ++
      [
        {:post, "#{c}/reports/#{of.report}/resolve", %{resolution: "dismissed"}},
        {:patch, "#{c}/members/#{of.member}", %{role: "moderator"}},
        {:delete, "#{c}/members/#{of.member}", %{}},
        {:put, "#{c}/members/#{of.member}/timeout", %{seconds: 300}},
        {:post, "#{c}/ownership", %{candidates: [of.member]}},
        {:post, "#{c}/channels", %{name: "probe", kind: "text", category_id: of.category}},
        {:post, "#{c}/channels/order", %{ids: of.channels}},
        {:put, "#{c}/layout",
         %{
           categories: at.categories,
           channels: Enum.map(at.channels, &%{id: &1, category_id: of.category})
         }},
        {:put, "#{c}/layout",
         %{categories: of.categories, channels: Enum.map(at.channels, &%{id: &1})}},
        {:put, "#{c}/layout",
         %{categories: at.categories, channels: Enum.map(of.channels, &%{id: &1})}},
        {:post, "#{c}/events", %{title: "Probe", starts_at: later, channel_id: of.voice}},
        {:get, "/api/channels/#{at.text}/messages?thread=#{of.message}", nil},
        {:get, "/api/channels/#{at.text}/messages?before=#{of.message}", nil},
        {:get, "/api/channels/#{at.text}/messages?around=#{of.message}", nil},
        {:post, "/api/channels/#{at.text}/read", %{message_id: of.message}},
        {:put, "/api/channels/#{at.text}/threads/#{of.message}/follow", %{}},
        {:post, "/api/channels/#{at.text}/threads/#{of.message}/read", %{message_id: of.reply}},
        {:post, "/api/channels/#{at.text}/messages",
         sealed_body(at.text, "x", %{thread: of.message})},
        {:post, "/api/channels/#{at.text}/messages",
         sealed_body(at.text, "x", %{reply_to: of.message})}
      ]
  end

  test "another community's things are out of reach through one's own", ctx do
    for {ask, control} <- Enum.zip(asks(ctx.mine, ctx.theirs), asks(ctx.mine, ctx.mine)) do
      {verb, path, _} = ask
      {status, body} = ask(ctx.mine.owner, ask)
      assert status in [404, 422], "#{verb} #{path}: #{status} #{body}"

      # Control: the same request with their own thing is done, so the refusal
      # was for whose it is, not for its shape.
      {status, body} = ask(ctx.mine.owner, control)
      assert status in 200..299, "control #{verb} #{path}: #{status} #{body}"
    end
  end

  test "someone of another community cannot be mentioned, nor its channels muted", ctx do
    %{mine: mine, theirs: theirs} = ctx

    %{"message" => %{"id" => id}} =
      authed(mine.owner)
      |> post(
        "/api/channels/#{mine.text}/messages",
        sealed_body(mine.text, "x", %{mentions: [theirs.member, mine.member]})
      )
      |> made!()

    assert Repo.get!(Nosilence.Messaging.Message, id).mentions == [mine.member]

    conn =
      authed(mine.owner)
      |> post("/api/communities/#{mine.id}/onboarding", %{muted: [theirs.text, mine.text]})

    assert conn.status == 204
    settings = authed(mine.owner) |> get("/api/notification-settings") |> Map.fetch!(:resp_body)
    assert settings =~ mine.text
    refute settings =~ theirs.text
  end
end
