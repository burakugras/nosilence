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

  # The apps send keyed fingerprints of words (ADR 0030); here a stand-in.
  defp tok(word),
    do: :crypto.hash(:sha256, word) |> Base.url_encode64(padding: false) |> binary_part(0, 11)

  # Inserted directly, a second apart: sending many at once would hit the rate limit.
  # `words`: what the author's app indexed; `version`: the key it sealed with.
  defp message(ch, author, text, seconds, words \\ nil, version \\ 1) do
    words = words || String.split(text)

    Repo.insert!(
      %Message{
        channel_id: ch.id,
        author_id: author.id,
        content: text,
        encryption: "community",
        key_version: version,
        search_tokens: Enum.map(words, &tok/1),
        inserted_at: DateTime.add(~U[2026-11-29 10:00:00.000000Z], seconds)
      },
      log: false
    )
  end

  defp texts({:ok, %{messages: ms}}), do: Enum.map(ms, & &1.content)

  defp find(ctx, user, words, q \\ "", before \\ nil, version \\ 1) do
    tokens = if words == [], do: nil, else: %{"#{version}" => Enum.map(words, &tok/1)}
    Search.in_community(user, ctx.community.id, q, tokens, before)
  end

  describe "parse/1" do
    test "words fold Turkish letters; from: and in: are filters" do
      assert {:ok, %{terms: ["kisi", "istanbul", "da", "isik"], from: "ayse", in: "genel"}} =
               Search.parse("Kişi İstanbul'da from:@ayse IŞIK in:#genel")

      assert {:error, {:invalid, "q"}} = Search.parse("  ,. ")
      assert {:ok, %{terms: [], from: "ayse"}} = Search.parse("from:ayse")
    end
  end

  describe "in a community (ADR 0030, blind index)" do
    test "every fingerprint must match, within its key version, newest first", ctx do
      ch = ctx.text_channel
      message(ch, ctx.owner, "toplanti istanbul", 1)
      message(ch, ctx.member, "kisiler", 2)
      message(ctx.other, ctx.owner, "toplanti saat", 3)
      message(ch, ctx.member, "toplanti eski", 4, nil, 2)

      assert texts(find(ctx, ctx.member, ["toplanti"])) == ["toplanti saat", "toplanti istanbul"]
      assert texts(find(ctx, ctx.member, ["toplanti", "istanbul"])) == ["toplanti istanbul"]
      assert texts(find(ctx, ctx.member, ["toplanti"], "", nil, 2)) == ["toplanti eski"]

      {:ok, %{messages: [found]}} = find(ctx, ctx.member, ["saat"])
      assert found.channel.name == "Oyun"

      # Words themselves are never used; fingerprints must be well formed.
      assert {:error, {:invalid, "q"}} =
               Search.in_community(ctx.member, ctx.community.id, "toplanti", nil)

      assert {:error, {:invalid, "tokens"}} =
               Search.in_community(ctx.member, ctx.community.id, "", %{"1" => ["word"]})
    end

    test "from:@username and in:#channel narrow it down", ctx do
      message(ctx.text_channel, ctx.owner, "plan A", 1)
      message(ctx.text_channel, ctx.member, "plan B", 2)
      message(ctx.other, ctx.member, "plan C", 3)

      assert texts(find(ctx, ctx.owner, ["plan"], "from:@ayse")) == ["plan C", "plan B"]
      assert texts(find(ctx, ctx.owner, [], "from:ayse in:#oyun")) == ["plan C"]
      assert texts(find(ctx, ctx.owner, ["plan"], "from:@nobody")) == []

      {:ok, news} =
        Communities.create_channel(ctx.owner, ctx.community.id, %{
          "name" => "İletişim",
          "kind" => "text"
        })

      message(news, ctx.owner, "plan D", 4)
      assert texts(find(ctx, ctx.owner, [], "in:#iletisim")) == ["plan D"]
    end

    test "pages backwards, edits are found by their new fingerprints", ctx do
      for i <- 1..30, do: message(ctx.text_channel, ctx.owner, "note #{i}", i)

      {:ok, first} = find(ctx, ctx.owner, ["note"])
      assert length(first.messages) == 25 and first.has_more

      {:ok, rest} = find(ctx, ctx.owner, ["note"], "", List.last(first.messages).id)

      assert Enum.map(rest.messages, & &1.content) == [
               "note 5",
               "note 4",
               "note 3",
               "note 2",
               "note 1"
             ]

      refute rest.has_more

      {:ok, m} =
        send_text(ctx.member, ctx.text_channel.id, "eski kelime", %{
          "search_tokens" => [tok("eski")]
        })

      {:ok, _} = edit_text(ctx.member, m.id, "yeni sözcük", %{"search_tokens" => [tok("sozcuk")]})
      assert texts(find(ctx, ctx.owner, ["eski"])) == []
      assert texts(find(ctx, ctx.owner, ["sozcuk"])) == ["yeni sözcük"]
    end

    test "leaves out people the user blocked; strangers find nothing", ctx do
      message(ctx.text_channel, ctx.member, "merhaba herkes", 1)
      :ok = Social.block(ctx.owner, ctx.member.id)
      assert texts(find(ctx, ctx.owner, ["merhaba"])) == []

      stranger = confirmed_user_fixture()
      assert {:error, _} = find(ctx, stranger, ["merhaba"])
    end
  end

  describe "in conversations (ADR 0025)" do
    test "only the user's own conversations", ctx do
      {:ok, :requested} = Social.request_friend(ctx.owner, "ayse")
      :ok = Social.accept_friend(ctx.member, ctx.owner.id)
      {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)

      Repo.insert!(
        %ConversationMessage{
          key_version: 1,
          conversation_id: c.id,
          author_id: ctx.owner.id,
          content: "Adres: Kadıköy",
          search_tokens: [tok("kadikoy")]
        },
        log: false
      )

      # Each conversation has its own keys: fingerprints per conversation and version.
      tokens = %{c.id => %{"1" => [tok("kadikoy")]}}
      assert {:ok, %{messages: [found]}} = Search.in_conversations(ctx.member, "", tokens)
      assert found.conversation_id == c.id

      assert texts(Search.in_conversations(ctx.member, "", %{c.id => %{"2" => [tok("kadikoy")]}})) ==
               []

      outsider = confirmed_user_fixture()
      assert texts(Search.in_conversations(outsider, "", tokens)) == []
      # Conversations have no channels: `in:` alone asks for nothing.
      assert {:error, {:invalid, "q"}} = Search.in_conversations(ctx.member, "in:#genel", nil)
    end
  end
end
