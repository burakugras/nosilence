# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.NewWordsTest do
  @moduledoc """
  What stops someone from writing stops them from rewriting too, and what a
  group or a reply needs to go on is not lost on the way (ADR 0212).
  """
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.LiveKitStub
  import Nosilence.MessagingFixtures

  alias Nosilence.{Communities, Events, Messaging, Moderation, Privacy, Repo, Social}
  alias Nosilence.Social.{Conversation, ConversationMessage}

  setup do
    [a, b, c] =
      for name <- ~w(A B C), do: confirmed_user_fixture(%{"display_name" => name})

    f = community_fixture(a, "Club")
    for u <- [b, c], do: :ok = join_fixture(a, f.community, u)

    for u <- [b, c] do
      {:ok, :requested} = Social.request_friend(a, {:id, u.id})
      :ok = Social.accept_friend(u, a.id)
    end

    %{a: a, b: b, c: c, community: f.community, channel: f.text_channel}
  end

  defp person(list, id), do: Enum.find(list, &(&1.id == id))

  describe "a block" do
    test "keeps new words out of old messages, both ways, until it is taken back", ctx do
      {:ok, dm} = Social.open_direct(ctx.b, ctx.a.id)
      {:ok, theirs} = send_dm(ctx.b, dm.id, "hi")
      {:ok, mine} = send_dm(ctx.a, dm.id, "hello")
      :ok = Social.block(ctx.a, ctx.b.id)

      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.a.id))
      assert {:error, :cannot_message} = edit_dm(ctx.b, theirs.id, "insult")
      assert {:error, :cannot_message} = edit_dm(ctx.a, mine.id, "insult")
      refute_receive %{event: "dm_updated"}, 50
      assert Repo.get(ConversationMessage, theirs.id).edit_count == 0

      # Taking one's own words back is not writing.
      assert :ok = Social.delete_message(ctx.b, theirs.id)

      :ok = Social.unblock(ctx.a, ctx.b.id)
      assert {:ok, _} = edit_dm(ctx.a, mine.id, "hello again")
    end
  end

  describe "a channel that became an announcement one" do
    test "keeps what members wrote before as it was", ctx do
      ch = ctx.channel.id
      {:ok, old} = send_text(ctx.b, ch, "hi")
      {:ok, news} = send_text(ctx.a, ch, "news")
      {:ok, _} = Communities.set_announcement(ctx.a, ch, true)

      assert {:error, :announcement_only} = edit_text(ctx.b, old.id, "buy this")
      assert {:ok, _} = edit_text(ctx.a, news.id, "better news")
      assert :ok = Messaging.delete_message(ctx.b, old.id)
    end

    test "and a timeout says itself why an edit is refused", ctx do
      {:ok, old} = send_text(ctx.b, ctx.channel.id, "hi")
      {:ok, _} = Moderation.timeout(ctx.a, ctx.community.id, ctx.b.id, 600)
      assert {:error, {:timed_out, _}} = edit_text(ctx.b, old.id, "still here")
    end
  end

  describe "an edited reply" do
    test "still names whom it answers, in channels and groups", ctx do
      ch = ctx.channel.id
      {:ok, question} = send_text(ctx.a, ch, "who comes?")
      {:ok, reply} = send_text(ctx.b, ch, "I do", %{"reply_to" => question.id})
      assert %{^ch => 1} = Messaging.mention_counts(ctx.a, [ch])
      {:ok, edited} = edit_text(ctx.b, reply.id, "I do!")
      assert edited.mentions == [ctx.a.id]
      assert %{^ch => 1} = Messaging.mention_counts(ctx.a, [ch])

      {:ok, group} = Social.create_group(ctx.a, [ctx.b.id, ctx.c.id], "G")
      {:ok, question} = send_dm(ctx.a, group.id, "who comes?")
      {:ok, reply} = send_dm(ctx.b, group.id, "I do", %{"reply_to" => question.id})
      {:ok, edited} = edit_dm(ctx.b, reply.id, "I do!")
      assert edited.mentions == [ctx.a.id]
    end

    test "but not someone who blocked its author since", ctx do
      {:ok, question} = send_text(ctx.a, ctx.channel.id, "who comes?")
      {:ok, reply} = send_text(ctx.b, ctx.channel.id, "I do", %{"reply_to" => question.id})
      :ok = Social.block(ctx.a, ctx.b.id)
      assert {:ok, %{mentions: []}} = edit_text(ctx.b, reply.id, "I do!")
    end
  end

  describe "a group whose owner leaves" do
    setup ctx do
      {:ok, group} = Social.create_group(ctx.a, [ctx.b.id, ctx.c.id], "G")

      # C has been in it longer than B.
      {1, _} =
        Repo.update_all(
          from(m in Nosilence.Social.ConversationMember,
            where: m.conversation_id == ^group.id and m.user_id == ^ctx.c.id
          ),
          set: [inserted_at: ~U[2026-01-01 00:00:00Z]]
        )

      %{group: group}
    end

    test "goes to whoever has been in it longest, who can then remove people", ctx do
      id = ctx.group.id
      assert {:error, :forbidden} = Social.remove_member(ctx.c, id, ctx.b.id)
      # Someone else leaving, or being removed, changes nothing about it.
      :ok = Social.remove_member(ctx.a, id, ctx.a.id)
      assert person(Social.list_conversations(ctx.b), id).owner_id == ctx.c.id
      assert {:error, :forbidden} = Social.remove_member(ctx.b, id, ctx.c.id)
      assert :ok = Social.remove_member(ctx.c, id, ctx.b.id)
      assert Repo.get(Conversation, id).owner_id == ctx.c.id
    end

    test "also when they delete their account", ctx do
      room_with([])

      assert :ok =
               Privacy.delete_account(ctx.a, %{
                 "confirm_email" => ctx.a.email,
                 "password" => valid_password()
               })

      assert Repo.get(Conversation, ctx.group.id).owner_id == ctx.c.id
    end
  end
end
