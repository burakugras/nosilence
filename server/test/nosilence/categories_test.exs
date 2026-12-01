# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.CategoriesTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.Communities
  alias Nosilence.Communities.Categories

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    fixture = community_fixture(owner, "Club")
    :ok = join_fixture(owner, fixture.community, mod)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    Map.merge(fixture, %{owner: owner, mod: mod})
  end

  defp layout(ctx) do
    {:ok, %{categories: cats, channels: chans}} =
      Communities.get_community(ctx.owner, ctx.community.id)

    {Enum.map(cats, & &1.name), Enum.map(chans, &{&1.name, &1.category_id})}
  end

  test "a new community starts with its two groups, as before", ctx do
    {:ok, %{categories: [text, voice], channels: chans}} =
      Communities.get_community(ctx.owner, ctx.community.id)

    assert {text.name, voice.name} == {"Text channels", "Voice channels"}

    assert [{"general", text.id}, {"General", voice.id}] ==
             Enum.map(chans, &{&1.name, &1.category_id})
  end

  test "a new channel joins its kind's category, or the one chosen, or none", ctx do
    c = ctx.community
    {:ok, %{categories: [text, voice]}} = Communities.get_community(ctx.owner, c.id)
    {:ok, games} = Categories.create(ctx.owner, c.id, " Oyun ")
    assert games.name == "Oyun"

    {:ok, a} =
      Communities.create_channel(ctx.owner, c.id, %{"name" => "sohbet", "kind" => "text"})

    {:ok, b} = Communities.create_channel(ctx.owner, c.id, %{"name" => "Oda", "kind" => "voice"})

    {:ok, d} =
      Communities.create_channel(ctx.owner, c.id, %{
        "name" => "lol",
        "kind" => "text",
        "category_id" => games.id
      })

    {:ok, e} =
      Communities.create_channel(ctx.owner, c.id, %{
        "name" => "duyuru",
        "kind" => "text",
        "category_id" => ""
      })

    assert {a.category_id, b.category_id, d.category_id, e.category_id} ==
             {text.id, voice.id, games.id, nil}

    # Another community's category is refused.
    other = community_fixture(ctx.owner, "Other")
    {:ok, %{categories: [foreign | _]}} = Communities.get_community(ctx.owner, other.community.id)

    assert {:error, {:invalid, "category_id"}} =
             Communities.create_channel(ctx.owner, c.id, %{
               "name" => "x",
               "kind" => "text",
               "category_id" => foreign.id
             })
  end

  test "the layout is saved as a whole: categories and channels in order", ctx do
    c = ctx.community

    {:ok, %{categories: [text, voice], channels: [general, voice_ch]}} =
      Communities.get_community(ctx.owner, c.id)

    Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.community_topic(c.id))

    # Voice first; the text channel leaves its category (shown above all).
    assert :ok =
             Categories.set_layout(ctx.owner, c.id, %{
               "categories" => [voice.id, text.id],
               "channels" => [
                 %{"id" => general.id, "category_id" => nil},
                 %{"id" => voice_ch.id, "category_id" => text.id}
               ]
             })

    assert_receive %Phoenix.Socket.Broadcast{event: "channels_changed"}

    assert layout(ctx) ==
             {["Voice channels", "Text channels"], [{"general", nil}, {"General", text.id}]}

    bad = [
      # A channel missing.
      %{"categories" => [voice.id, text.id], "channels" => [%{"id" => general.id}]},
      # A category missing.
      %{
        "categories" => [voice.id],
        "channels" => [%{"id" => general.id}, %{"id" => voice_ch.id}]
      },
      # A category that is not in the list.
      %{
        "categories" => [voice.id, text.id],
        "channels" => [
          %{"id" => general.id, "category_id" => Ecto.UUID.generate()},
          %{"id" => voice_ch.id}
        ]
      },
      # Twice.
      %{
        "categories" => [voice.id, text.id],
        "channels" => [%{"id" => general.id}, %{"id" => general.id}]
      }
    ]

    for l <- bad, do: assert({:error, {:invalid, _}} = Categories.set_layout(ctx.owner, c.id, l))

    assert layout(ctx) ==
             {["Voice channels", "Text channels"], [{"general", nil}, {"General", text.id}]}
  end

  test "renaming and deleting; the channels of a deleted category stay", ctx do
    c = ctx.community
    {:ok, %{categories: [text, _]}} = Communities.get_community(ctx.owner, c.id)
    assert {:ok, %{name: "Sohbet"}} = Categories.rename(ctx.owner, text.id, "Sohbet")
    assert {:error, %Ecto.Changeset{}} = Categories.rename(ctx.owner, text.id, "  ")
    assert :ok = Categories.delete(ctx.owner, text.id)
    assert {["Voice channels"], [{"general", nil}, {"General", _}]} = layout(ctx)
  end

  test "only the owner arranges the channel list", ctx do
    c = ctx.community
    {:ok, %{categories: [text, _]}} = Communities.get_community(ctx.owner, c.id)
    assert {:error, :forbidden} = Categories.create(ctx.mod, c.id, "Mine")
    assert {:error, :forbidden} = Categories.rename(ctx.mod, text.id, "Mine")
    assert {:error, :forbidden} = Categories.delete(ctx.mod, text.id)

    assert {:error, :forbidden} =
             Categories.set_layout(ctx.mod, c.id, %{"categories" => [], "channels" => []})
  end
end
