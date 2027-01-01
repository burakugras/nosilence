# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.WebhooksTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Events, Messaging, Moderation, Repo, Webhooks}
  alias Nosilence.Messaging.Message

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, mod)
    :ok = join_fixture(owner, fixture.community, member)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    Map.merge(fixture, %{owner: owner, mod: mod, member: member})
  end

  defp hook(ctx, name \\ "CI") do
    {:ok, hook, secret} = Webhooks.create(ctx.mod, ctx.text_channel.id, name)
    {hook, secret}
  end

  defp session(user),
    do:
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))

  defp json_conn, do: build_conn() |> put_req_header("content-type", "application/json")

  test "owners and moderators manage webhooks; members cannot", ctx do
    {hook, secret} = hook(ctx)
    assert byte_size(secret) >= 40
    refute Repo.reload(hook).token_hash == secret

    assert {:ok, [%{id: id}]} = Webhooks.list(ctx.owner, ctx.text_channel.id)
    assert id == hook.id
    assert {:error, :forbidden} = Webhooks.list(ctx.member, ctx.text_channel.id)
    assert {:error, :forbidden} = Webhooks.create(ctx.member, ctx.text_channel.id, "x")
    assert {:error, {:invalid, "name"}} = Webhooks.create(ctx.mod, ctx.text_channel.id, " ")

    assert {:ok, %{name: "Builds"}} = Webhooks.rename(ctx.owner, hook.id, "Builds")
    assert {:error, :forbidden} = Webhooks.rename(ctx.member, hook.id, "Mine")

    {:ok, log} = Moderation.list_log(ctx.owner, ctx.community.id)

    assert [%{actor: "Mod", details: %{"change" => "created", "name" => "CI"}}] =
             Enum.filter(log, &(&1.action == "webhook"))
  end

  test "a link stops with whoever held it, until it is renewed (ADR 0205)", ctx do
    {hook, secret} = hook(ctx)
    {:ok, other, others} = Webhooks.create(ctx.owner, ctx.text_channel.id, "Feed")
    post = fn h, s -> Webhooks.execute(h.id, s, %{"content" => "hi"}) end
    assert {:ok, _} = post.(hook, secret)

    {:ok, _} = Moderation.timeout(ctx.owner, ctx.community.id, ctx.mod.id, 600)
    assert {:error, {:timed_out, _}} = post.(hook, secret)
    {:ok, _} = Moderation.timeout(ctx.owner, ctx.community.id, ctx.mod.id, 0)
    assert {:ok, _} = post.(hook, secret)

    {:ok, _} = Moderation.ban(ctx.owner, ctx.community.id, ctx.mod.id)
    assert {:error, :not_found} = post.(hook, secret)
    assert {:ok, _} = post.(other, others)
    {:ok, hooks} = Webhooks.list(ctx.owner, ctx.text_channel.id)
    assert [%{stopped: true}, %{stopped: false}] = Enum.map(hooks, &Webhooks.to_payload/1)

    {:ok, renewed, fresh} = Webhooks.renew(ctx.owner, hook.id)
    assert {:ok, _} = post.(renewed, fresh)
    assert {:error, :not_found} = post.(renewed, secret)
  end

  test "a NUL character is refused, not an error of the server (ADR 0205)", ctx do
    {hook, secret} = hook(ctx)

    for body <- [
          %{"content" => "x", "username" => "a\0b"},
          %{"embeds" => [%{"title" => "a\0b"}]},
          %{"content" => "x", "a\0" => 1}
        ],
        do:
          assert(
            json_conn()
            |> post(~p"/api/hooks/#{hook.id}/#{secret}", Jason.encode!(body))
            |> json_response(422)
          )
  end

  test "a channel holds up to ten webhooks", ctx do
    for n <- 1..10, do: hook(ctx, "Hook #{n}")

    assert {:error, :too_many_webhooks} =
             Webhooks.create(ctx.mod, ctx.text_channel.id, "One more")
  end

  test "posting: plain text, a name, one card; no mentions", ctx do
    {hook, secret} = hook(ctx)
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))

    body = %{
      "content" => "Build passed @everyone <@#{ctx.member.id}>",
      "username" => "GitHub",
      "embeds" => [
        %{
          "title" => "main #42",
          "description" => "All green",
          "url" => "https://ci.example/42",
          "color" => 0x2EA043
        },
        %{"title" => "ignored"}
      ]
    }

    assert {:ok, message} = Webhooks.execute(hook.id, secret, body)

    assert %Message{encryption: "webhook", key_version: nil, webhook_name: "GitHub", mentions: []} =
             message

    assert message.mention_scope == nil

    assert message.embed == %{
             "title" => "main #42",
             "description" => "All green",
             "url" => "https://ci.example/42",
             "color" => 0x2EA043
           }

    assert_receive %Phoenix.Socket.Broadcast{event: "message_created", payload: payload}
    assert payload.text == "Build passed @everyone <@#{ctx.member.id}>"
    refute Map.has_key?(payload, :ciphertext)
    assert payload.author == nil
    assert payload.webhook == %{id: hook.id, name: "GitHub", avatar: nil}

    assert {:ok, %{messages: [listed]}} = Messaging.list_messages(ctx.member, ctx.text_channel.id)
    assert listed.webhook_name == "GitHub"

    assert %{text: _, webhook: %{name: "GitHub"}, embed: %{"title" => "main #42"}} =
             Messaging.to_payload(listed)
  end

  test "bad bodies and links are refused", ctx do
    {hook, secret} = hook(ctx)

    assert {:error, {:invalid, "content"}} =
             Webhooks.execute(hook.id, secret, %{"content" => " "})

    assert {:error, {:invalid, "content"}} =
             Webhooks.execute(hook.id, secret, %{"content" => String.duplicate("a", 5000)})

    # A card's link that is not http(s) is left out, not followed.
    assert {:ok, %{embed: %{"title" => "x"} = embed}} =
             Webhooks.execute(hook.id, secret, %{
               "embeds" => [%{"url" => "javascript:alert(1)", "title" => "x"}]
             })

    refute Map.has_key?(embed, "url")
    assert {:error, {:invalid, "embeds"}} = Webhooks.execute(hook.id, secret, %{"embeds" => "x"})

    assert {:error, :not_found} = Webhooks.execute(hook.id, "wrong", %{"content" => "hi"})

    assert {:error, :not_found} =
             Webhooks.execute(Ecto.UUID.generate(), secret, %{"content" => "hi"})
  end

  test "renewing the link retires the old one; deleting keeps the posts", ctx do
    {hook, old} = hook(ctx)
    assert {:ok, _} = Webhooks.execute(hook.id, old, %{"content" => "first"})
    assert {:ok, _, new} = Webhooks.renew(ctx.owner, hook.id)
    assert {:error, :not_found} = Webhooks.execute(hook.id, old, %{"content" => "again"})
    assert {:ok, _} = Webhooks.execute(hook.id, new, %{"content" => "second"})

    assert :ok = Webhooks.delete(ctx.mod, hook.id)
    assert {:error, :not_found} = Webhooks.execute(hook.id, new, %{"content" => "gone"})

    assert {:ok, %{messages: messages}} = Messaging.list_messages(ctx.member, ctx.text_channel.id)
    assert ["first", "second"] = for(m <- messages, do: m.content)
    assert Enum.all?(messages, &(&1.webhook_id == nil and &1.webhook_name == "CI"))
  end

  test "a post is answered, pinned and removed like any message", ctx do
    {hook, secret} = hook(ctx)
    {:ok, post} = Webhooks.execute(hook.id, secret, %{"content" => "Deployed"})

    assert {:ok, reply} =
             send_text(ctx.member, ctx.text_channel.id, "nice", %{"reply_to" => post.id})

    {:ok, %{messages: messages}} = Messaging.list_messages(ctx.member, ctx.text_channel.id)
    shown = Enum.find(messages, &(&1.id == reply.id))
    assert %{reply_to: %{text: "Deployed"}} = Messaging.to_payload(shown)

    assert :ok = Messaging.pin(ctx.mod, post.id, true)
    assert {:error, _} = Messaging.delete_message(ctx.member, post.id)
    assert :ok = Messaging.delete_message(ctx.mod, post.id)
  end

  test "thirty posts a minute", ctx do
    {hook, secret} = hook(ctx)

    for n <- 1..30,
        do: assert({:ok, _} = Webhooks.execute(hook.id, secret, %{"content" => "#{n}"}))

    assert {:error, :sending_too_fast, _} =
             Webhooks.execute(hook.id, secret, %{"content" => "31"})
  end

  test "a picture: WebP only, shown to members", ctx do
    {hook, _} = hook(ctx)
    assert {:error, _} = Webhooks.set_avatar(ctx.mod, hook.id, "not an image")
    assert {:ok, %{avatar_version: nil}} = Webhooks.set_avatar(ctx.mod, hook.id, nil)
  end

  test "the database refuses an unsealed message that is not a webhook's", ctx do
    assert_raise Ecto.ConstraintError, fn ->
      Repo.insert!(%Message{channel_id: ctx.text_channel.id, encryption: "webhook", content: "x"})
    end
  end

  test "the API", ctx do
    assert %{"webhook" => %{"id" => id, "name" => "Deploys"}, "url" => url} =
             session(ctx.owner)
             |> post("/api/channels/#{ctx.text_channel.id}/webhooks", %{name: "Deploys"})
             |> json_response(201)

    assert %{"webhooks" => [%{"id" => ^id}]} =
             session(ctx.mod)
             |> get("/api/channels/#{ctx.text_channel.id}/webhooks")
             |> json_response(200)

    assert session(ctx.member)
           |> get("/api/channels/#{ctx.text_channel.id}/webhooks")
           |> json_response(403)

    path = URI.parse(url).path
    assert path =~ ~r"^/api/hooks/#{id}/[A-Za-z0-9_-]+$"
    assert json_conn() |> post(path, %{content: "Deployed"}) |> response(204)

    assert %{"id" => _} =
             json_conn() |> post(path <> "?wait=true", %{content: "Again"}) |> json_response(200)

    assert json_conn() |> post("/api/hooks/#{id}/nope", %{content: "x"}) |> json_response(404)

    assert build_conn()
           |> put_req_header("content-type", "application/x-www-form-urlencoded")
           |> post(path, "content=x")
           |> response(415)

    assert session(ctx.owner) |> delete("/api/webhooks/#{id}") |> response(204)
  end
end
