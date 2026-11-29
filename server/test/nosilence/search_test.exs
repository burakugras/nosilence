# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.SearchTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Communities, Messaging, Search, Social}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.ConversationMessage

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)

    for {u, name} <- [{owner, "owner"}, {member, "ayse"}],
        do: {:ok, _} = Social.set_username(u, name)

    {:ok, other} =
      Communities.create_channel(owner, fixture.community.id, %{
        "name" => "Oyun",
        "kind" => "text"
      })

    Map.merge(fixture, %{owner: owner, member: member, other: other})
  end

  # Inserted directly, a second apart: sending many at once would hit the rate limit.
  defp message(ch, author, text, seconds) do
    Repo.insert!(
      %Message{
        channel_id: ch.id,
        author_id: author.id,
        content: text,
        inserted_at: DateTime.add(~U[2026-11-29 10:00:00.000000Z], seconds)
      },
      log: false
    )
  end

  defp texts({:ok, %{messages: ms}}), do: Enum.map(ms, & &1.content)

  describe "parse/1" do
    test "words fold Turkish letters; from: and in: are filters" do
      assert {:ok, %{terms: ["kisi", "istanbul", "da", "isik"], from: "ayse", in: "genel"}} =
               Search.parse("Kişi İstanbul'da from:@ayse IŞIK in:#genel")

      assert {:error, {:invalid, "q"}} = Search.parse("  ,. ")
      assert {:ok, %{terms: [], from: "ayse"}} = Search.parse("from:ayse")
    end
  end

  describe "in a community (ADR 0025)" do
    test "words match the start of words, Turkish letters folded, newest first", ctx do
      ch = ctx.text_channel
      message(ch, ctx.owner, "Yarınki toplantıyı İstanbul'da yapalım", 1)
      message(ch, ctx.member, "Kişiler geliyor mu?", 2)
      message(ch, ctx.member, "gelmek istemiyorum", 3)
      message(ctx.other, ctx.owner, "toplantı saat 9'da", 4)

      assert texts(Search.in_community(ctx.member, ctx.community.id, "toplanti")) ==
               ["toplantı saat 9'da", "Yarınki toplantıyı İstanbul'da yapalım"]

      assert texts(Search.in_community(ctx.member, ctx.community.id, "istanbul yarin")) ==
               ["Yarınki toplantıyı İstanbul'da yapalım"]

      assert texts(Search.in_community(ctx.member, ctx.community.id, "kisi")) ==
               ["Kişiler geliyor mu?"]

      assert texts(Search.in_community(ctx.member, ctx.community.id, "GEL")) ==
               ["gelmek istemiyorum", "Kişiler geliyor mu?"]

      {:ok, %{messages: [found]}} = Search.in_community(ctx.member, ctx.community.id, "saat")
      assert found.channel.name == "Oyun"
    end

    test "from:@username and in:#channel narrow it down", ctx do
      message(ctx.text_channel, ctx.owner, "plan A", 1)
      message(ctx.text_channel, ctx.member, "plan B", 2)
      message(ctx.other, ctx.member, "plan C", 3)

      assert texts(Search.in_community(ctx.owner, ctx.community.id, "plan from:@ayse")) ==
               ["plan C", "plan B"]

      assert texts(Search.in_community(ctx.owner, ctx.community.id, "from:ayse in:#oyun")) ==
               ["plan C"]

      assert texts(Search.in_community(ctx.owner, ctx.community.id, "plan from:@nobody")) == []

      {:ok, news} =
        Communities.create_channel(ctx.owner, ctx.community.id, %{
          "name" => "İletişim",
          "kind" => "text"
        })

      message(news, ctx.owner, "plan D", 4)
      assert texts(Search.in_community(ctx.owner, ctx.community.id, "in:#iletisim")) == ["plan D"]
    end

    test "pages backwards, edits are found by their new words", ctx do
      for i <- 1..30, do: message(ctx.text_channel, ctx.owner, "note #{i}", i)

      {:ok, first} = Search.in_community(ctx.owner, ctx.community.id, "note")
      assert length(first.messages) == 25 and first.has_more

      {:ok, rest} =
        Search.in_community(ctx.owner, ctx.community.id, "note", List.last(first.messages).id)

      assert Enum.map(rest.messages, & &1.content) == [
               "note 5",
               "note 4",
               "note 3",
               "note 2",
               "note 1"
             ]

      refute rest.has_more

      {:ok, m} = Messaging.send_message(ctx.member, ctx.text_channel.id, "eski kelime")
      {:ok, _} = Messaging.edit_message(ctx.member, m.id, "yeni sözcük")
      assert texts(Search.in_community(ctx.owner, ctx.community.id, "eski")) == []
      assert texts(Search.in_community(ctx.owner, ctx.community.id, "sozcuk")) == ["yeni sözcük"]
    end

    test "leaves out people the user blocked; strangers find nothing", ctx do
      message(ctx.text_channel, ctx.member, "merhaba herkes", 1)
      :ok = Social.block(ctx.owner, ctx.member.id)
      assert texts(Search.in_community(ctx.owner, ctx.community.id, "merhaba")) == []

      stranger = confirmed_user_fixture()
      assert {:error, _} = Search.in_community(stranger, ctx.community.id, "merhaba")
    end
  end

  describe "in conversations (ADR 0025)" do
    test "only the user's own conversations", ctx do
      {:ok, :requested} = Social.request_friend(ctx.owner, "ayse")
      :ok = Social.accept_friend(ctx.member, ctx.owner.id)
      {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)

      Repo.insert!(
        %ConversationMessage{
          conversation_id: c.id,
          author_id: ctx.owner.id,
          content: "Adres: Kadıköy"
        },
        log: false
      )

      assert {:ok, %{messages: [found]}} = Search.in_conversations(ctx.member, "kadikoy")
      assert found.conversation_id == c.id

      outsider = confirmed_user_fixture()
      assert texts(Search.in_conversations(outsider, "kadikoy")) == []
      # Conversations have no channels: `in:` alone asks for nothing.
      assert {:error, {:invalid, "q"}} = Search.in_conversations(ctx.member, "in:#genel")
    end
  end
end
