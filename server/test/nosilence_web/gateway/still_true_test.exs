# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.StillTrueTest do
  @moduledoc "An app left open hears of what a freshly opened one would show (ADR 0215)."
  use NosilenceWeb.ChannelCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Communities, Messaging, Moderation, Privacy, Profiles, Social}
  alias NosilenceWeb.Gateway.Socket

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    fixture = community_fixture(owner, "Club")
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member, other: other})
  end

  defp join_own(user) do
    {:ok, socket} = connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(user)})
    {:ok, _, socket} = subscribe_and_join(socket, "user:" <> user.id, %{})
    socket
  end

  defp talk(a, b) do
    {:ok, :requested} = Social.request_friend(a, {:id, b.id})
    :ok = Social.accept_friend(b, a.id)
    {:ok, c} = Social.open_direct(a, b.id)
    c
  end

  test "a new name reaches who they wrote with, and no one else", ctx do
    talk(ctx.member, ctx.other)
    id = ctx.member.id

    assert Enum.sort(Social.acquaintances(id)) == Enum.sort([id, ctx.other.id])

    join_own(ctx.other)
    {:ok, _} = Profiles.set_display_name(ctx.member, "Renamed")
    assert_push "person_changed", %{user_id: ^id, display_name: "Renamed", avatar: nil}

    # The owner of an unrelated account is not among them.
    {:ok, _} = Profiles.set_display_name(ctx.owner, "Boss")
    refute_push "person_changed", %{display_name: "Boss"}
  end

  test "a new name reaches the communities they are in", ctx do
    NosilenceWeb.Endpoint.subscribe("community:" <> ctx.community.id)
    {:ok, _} = Profiles.set_display_name(ctx.member, "Renamed")
    id = ctx.member.id

    assert_receive %Phoenix.Socket.Broadcast{
      event: "person_changed",
      payload: %{user_id: ^id, display_name: "Renamed"} = told
    }

    # Nothing of the account beyond what a member's app is shown anyway.
    assert Enum.sort(Map.keys(told)) == [:avatar, :display_name, :user_id]
  end

  test "only moderators hear that something of theirs changed, and not what", ctx do
    community = ctx.community.id
    join_own(ctx.owner)
    {:ok, _, _} = Communities.create_invite(ctx.owner, community, %{})
    assert_push "moderation_changed", told
    assert told == %{community_id: community}

    assert Communities.moderators(community) == [ctx.owner.id]
  end

  test "a member hears nothing of bans and invites", ctx do
    join_own(ctx.member)
    :ok = join_fixture(ctx.owner, ctx.community, ctx.other)
    {:ok, _, _} = Communities.create_invite(ctx.owner, ctx.community.id, %{})
    :ok = Moderation.changed(ctx.community.id)
    refute_push "moderation_changed", %{}
  end

  test "an edited message is told by its id, an emptied one as gone", ctx do
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, "one")
    join_own(ctx.member)
    {id, channel} = {m.id, ctx.text_channel.id}

    {:ok, _} = edit_text(ctx.owner, id, "two")
    assert_push "message_changed", told
    assert told == %{id: id, channel_id: channel}

    # Its thread stays, its words do not.
    {:ok, _} = send_text(ctx.owner, channel, "reply", %{"thread_id" => id})
    :ok = Messaging.delete_message(ctx.owner, id)
    assert_push "messages_gone", %{ids: [^id]}
  end

  test "following a thread is told to one's own apps only", ctx do
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, "root")
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "reply", %{"thread_id" => m.id})
    id = m.id
    join_own(ctx.member)
    Messaging.follow_thread(ctx.member, ctx.text_channel.id, id, true)
    assert_push "thread_followed", %{thread_id: ^id, following: true}

    Messaging.follow_thread(ctx.owner, ctx.text_channel.id, id, false)
    refute_push "thread_followed", %{}
  end

  test "channels and offers of ownership that changed are asked for again", ctx do
    join_own(ctx.member)
    {:ok, _} = Communities.rename_channel(ctx.owner, ctx.text_channel.id, "news")
    assert_push "places_changed", %{}

    {:ok, _} = Communities.Succession.offer(ctx.owner, ctx.community.id, [ctx.member.id])
    assert_push "offers_changed", told
    assert told == %{}
  end

  for deleted? <- [true, false] do
    test "a deleted account is told to who wrote with it (messages too: #{deleted?})", ctx do
      # No voice server here: nobody is in a room.
      Req.Test.stub(Nosilence.Voice.LiveKitAPI, &Req.Test.json(&1, %{}))
      talk(ctx.other, ctx.member)
      join_own(ctx.other)
      id = ctx.member.id

      :ok =
        Privacy.delete_account(ctx.member, %{
          "confirm_email" => ctx.member.email,
          "password" => valid_password(),
          "delete_messages" => unquote(deleted?)
        })

      assert_push "account_deleted", %{user_id: ^id, messages_deleted: unquote(deleted?)}
      assert_push "friends_changed", %{}

      if unquote(deleted?),
        do: assert_push("messages_gone", %{author_id: ^id}),
        else: refute_push("messages_gone", %{})
    end
  end
end
