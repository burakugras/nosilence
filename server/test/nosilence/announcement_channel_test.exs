# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.AnnouncementChannelTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Events, Messaging}
  alias Nosilence.Communities.Channel

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    a = confirmed_user_fixture(%{"display_name" => "A"})
    fixture = community_fixture(owner, "Club")
    for u <- [mod, a], do: :ok = join_fixture(owner, fixture.community, u)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    Map.merge(fixture, %{owner: owner, mod: mod, a: a})
  end

  test "only the owner turns it on, for text channels only", ctx do
    ch = ctx.text_channel
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(ctx.community.id))

    assert {:error, :forbidden} = Communities.set_announcement(ctx.mod, ch.id, true)
    assert {:error, :forbidden} = Communities.set_announcement(ctx.a, ch.id, true)

    assert {:error, {:invalid, "announcement"}} =
             Communities.set_announcement(ctx.owner, ctx.channel.id, true)

    assert {:error, {:invalid, "announcement"}} =
             Communities.set_announcement(ctx.owner, ch.id, "yes")

    assert {:ok, %Channel{announcement: true}} =
             Communities.set_announcement(ctx.owner, ch.id, true)

    assert_receive %{event: "channels_changed"}

    # The same again sends nothing.
    assert {:ok, _} = Communities.set_announcement(ctx.owner, ch.id, true)
    refute_receive %{event: "channels_changed"}, 50
  end

  test "members read but do not write; moderators and the owner do", ctx do
    ch = ctx.text_channel
    {:ok, before} = send_text(ctx.a, ch.id, "before")
    {:ok, _} = Communities.set_announcement(ctx.owner, ch.id, true)

    assert {:error, :announcement_only} = send_text(ctx.a, ch.id, "hello")
    # Not in a thread either, nor scheduled for later.
    assert {:error, :announcement_only} =
             send_text(ctx.a, ch.id, "in a thread", %{"thread" => before.id})

    assert {:error, :announcement_only} = Messaging.writable_channel(ctx.a, ch.id, nil)

    assert {:ok, _} = send_text(ctx.mod, ch.id, "news")
    assert {:ok, _} = send_text(ctx.owner, ch.id, "more news")
    assert {:ok, _} = Messaging.writable_channel(ctx.mod, ch.id, nil)

    # Everyone still reads it.
    assert {:ok, %{messages: messages}} = Messaging.list_messages(ctx.a, ch.id)
    assert length(messages) == 3

    # Off again: members write.
    {:ok, _} = Communities.set_announcement(ctx.owner, ch.id, false)
    assert {:ok, _} = send_text(ctx.a, ch.id, "hello")
  end

  test "the controller answers 403 with its code", ctx do
    {:ok, _} = Communities.set_announcement(ctx.owner, ctx.text_channel.id, true)

    conn =
      Phoenix.ConnTest.build_conn()
      |> NosilenceWeb.FallbackController.call(send_text(ctx.a, ctx.text_channel.id, "hi"))

    assert conn.status == 403
    assert Jason.decode!(conn.resp_body)["code"] == "announcement_only"
  end
end
