# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.RepliesTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Messaging, Social}

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  test "a reply carries a preview of the original and notifies its author (ADR 0021)", ctx do
    ch = ctx.text_channel.id
    {:ok, original} = send_text(ctx.owner, ch, "Akşam oyuna geliyor musun?")

    {:ok, reply} =
      send_text(ctx.member, ch, "Geliyorum", %{"reply_to" => original.id})

    owner_id = ctx.owner.id
    assert reply.mentions == [owner_id]

    # The original's ciphertext, whole, for the app to open (ADR 0030).
    sealed = Base.encode64("Akşam oyuna geliyor musun?")

    assert %{
             reply_to: %{
               id: id,
               author: %{display_name: "Owner"},
               ciphertext: ^sealed,
               key_version: 1
             }
           } = Messaging.to_payload(reply)

    assert id == original.id

    # The page carries the previews too.
    {:ok, page} = Messaging.list_messages(ctx.owner, ch)

    assert [%{reply_to: nil}, %{reply_to: %{id: ^id}}] =
             Enum.map(page.messages, &Messaging.to_payload/1)

    # An edited reply keeps its preview.
    {:ok, edited} = edit_text(ctx.member, reply.id, "Geliyorum!")
    assert %{reply_to: %{id: ^id, ciphertext: ^sealed}} = Messaging.to_payload(edited)

    # A deleted original leaves the reply pointing at it.
    :ok = Messaging.delete_message(ctx.owner, original.id)
    {:ok, page} = Messaging.list_messages(ctx.owner, ch)

    assert [%{reply_to: %{id: ^id, deleted: true}}] =
             Enum.map(page.messages, &Messaging.to_payload/1)
  end

  test "replying to oneself or to someone who blocked you notifies no one", ctx do
    ch = ctx.text_channel.id
    {:ok, mine} = send_text(ctx.member, ch, "first")
    {:ok, reply} = send_text(ctx.member, ch, "second", %{"reply_to" => mine.id})
    assert reply.mentions == []

    {:ok, theirs} = send_text(ctx.owner, ch, "hello")
    :ok = Social.block(ctx.owner, ctx.member.id)
    {:ok, reply} = send_text(ctx.member, ch, "hi", %{"reply_to" => theirs.id})
    assert reply.mentions == []
  end

  test "only to a message of the same channel", ctx do
    {:ok, other} =
      Communities.create_channel(ctx.owner, ctx.community.id, %{
        "name" => "news",
        "kind" => "text"
      })

    {:ok, elsewhere} = send_text(ctx.owner, other.id, "elsewhere")

    for bad <- [elsewhere.id, Ecto.UUID.generate(), "nope", 5] do
      assert {:error, {:invalid, "reply_to"}} =
               send_text(ctx.member, ctx.text_channel.id, "x", %{"reply_to" => bad})
    end
  end

  test "replies in conversations", ctx do
    for {u, name} <- [{ctx.owner, "owner"}, {ctx.member, "member"}],
        do: {:ok, _} = Social.set_username(u, name)

    {:ok, :requested} = Social.request_friend(ctx.owner, "member")
    :ok = Social.accept_friend(ctx.member, ctx.owner.id)
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)
    {:ok, original} = send_dm(ctx.owner, c.id, "hey")
    {:ok, reply} = send_dm(ctx.member, c.id, "yo", %{"reply_to" => original.id})

    assert reply.mentions == [ctx.owner.id]

    sealed = Base.encode64("hey")

    assert %{reply_to: %{ciphertext: ^sealed, author: %{display_name: "Owner"}}} =
             Social.to_payload(reply)
  end
end
