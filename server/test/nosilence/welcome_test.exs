# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.WelcomeTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Messaging, NotificationSettings}

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  defp rules(ctx, rules, welcome \\ "Hello") do
    {:ok, _} =
      Communities.set_welcome(ctx.owner, ctx.community.id, %{
        "welcome" => welcome,
        "rules" => rules
      })
  end

  defp session(user),
    do:
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))

  test "a new member reads but cannot write or react until they accept the rules", ctx do
    {:ok, said} = send_text(ctx.owner, ctx.text_channel.id, "hi")
    rules(ctx, ["Be kind"])
    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)

    assert {:ok, %{messages: [_]}} = Messaging.list_messages(ctx.member, ctx.text_channel.id)
    assert {:error, :rules_not_accepted} = send_text(ctx.member, ctx.text_channel.id, "hello")
    assert {:error, :rules_not_accepted} = Messaging.react(ctx.member, said.id, "👍", true)

    assert :ok = Communities.finish_onboarding(ctx.member, ctx.community.id, [])
    assert {:ok, _} = send_text(ctx.member, ctx.text_channel.id, "hello")
    assert :ok = Messaging.react(ctx.member, said.id, "👍", true)
  end

  test "without rules nothing waits; members from before rules came are not asked", ctx do
    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)
    assert {:ok, _} = send_text(ctx.member, ctx.text_channel.id, "free")

    # The owner went through it by making the community; the member was
    # already in when the first rules came.
    rules(ctx, ["Be kind"])
    assert {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "mine")
    assert {:ok, _} = send_text(ctx.member, ctx.text_channel.id, "still free")

    # Changed rules ask nobody again; a newcomer accepts them.
    rules(ctx, ["Be kind", "No spam"])
    assert {:ok, _} = send_text(ctx.member, ctx.text_channel.id, "still")
    newcomer = confirmed_user_fixture()
    :ok = join_fixture(ctx.owner, ctx.community, newcomer)
    assert {:error, :rules_not_accepted} = send_text(newcomer, ctx.text_channel.id, "hi")
  end

  test "the channels a member skips are muted for them", ctx do
    rules(ctx, ["Be kind"])
    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)
    other = community_fixture(ctx.owner, "Other").text_channel

    assert :ok =
             Communities.finish_onboarding(ctx.member, ctx.community.id, [
               ctx.channel.id,
               other.id
             ])

    levels = Map.new(NotificationSettings.list(ctx.member), &{&1.id, &1.level})
    assert levels == %{ctx.channel.id => "none"}

    assert {:error, {:invalid, "muted"}} =
             Communities.finish_onboarding(ctx.member, ctx.community.id, "all")
  end

  test "only the owner sets them; blank rules are dropped and limits apply", ctx do
    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)

    assert {:error, :forbidden} =
             Communities.set_welcome(ctx.member, ctx.community.id, %{"rules" => ["Mine"]})

    {:ok, c} =
      Communities.set_welcome(ctx.owner, ctx.community.id, %{
        "welcome" => "  Line one\r\nLine two  ",
        "rules" => [" Be kind ", "", "  "]
      })

    assert c.welcome == "Line one\nLine two"
    assert c.rules == ["Be kind"]

    assert {:error, %Ecto.Changeset{errors: errors}} =
             Communities.set_welcome(ctx.owner, ctx.community.id, %{
               "rules" => List.duplicate("x", 16)
             })

    assert errors[:rules]

    assert {:error, %Ecto.Changeset{}} =
             Communities.set_welcome(ctx.owner, ctx.community.id, %{
               "rules" => [String.duplicate("x", 301)]
             })
  end

  test "a template drafts a welcome and rules; blank has none", ctx do
    {:ok, gaming} =
      Communities.create_community(ctx.owner, %{"name" => "G", "template" => "gaming"})

    {:ok, %{community: g}} = Communities.get_community(ctx.owner, gaming.id)
    assert g.welcome =~ "looking-for-group"
    assert length(g.rules) == 3

    {:ok, %{community: blank}} = Communities.get_community(ctx.owner, ctx.community.id)
    assert blank.welcome == nil and blank.rules == []
  end

  test "the API", ctx do
    assert %{"rules" => ["Be kind"]} =
             session(ctx.owner)
             |> put("/api/communities/#{ctx.community.id}/welcome", %{
               welcome: "Hi",
               rules: ["Be kind"]
             })
             |> json_response(200)

    :ok = join_fixture(ctx.owner, ctx.community, ctx.member)

    assert %{"community" => %{"welcome" => "Hi", "rules" => ["Be kind"], "onboarded" => false}} =
             session(ctx.member)
             |> get("/api/communities/#{ctx.community.id}")
             |> json_response(200)

    assert %{"rules_not_accepted" => true} =
             session(ctx.member)
             |> post(
               "/api/channels/#{ctx.text_channel.id}/messages",
               sealed_body(ctx.text_channel.id, "x")
             )
             |> json_response(403)

    assert session(ctx.member)
           |> post("/api/communities/#{ctx.community.id}/onboarding", %{muted: []})
           |> response(204)

    assert %{"community" => %{"onboarded" => true}} =
             session(ctx.member)
             |> get("/api/communities/#{ctx.community.id}")
             |> json_response(200)
  end
end
