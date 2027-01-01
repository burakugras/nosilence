# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.NothingLeftTest do
  @moduledoc """
  What a deletion leaves behind, looked for in every table there is, and who
  hears of a change when (ADR 0195). A new table that keeps something of a
  deleted account fails here.
  """
  use NosilenceWeb.ConnCase, async: false

  import Ecto.Query, only: [from: 2]
  import NosilenceWeb.World
  import Nosilence.AccountsFixtures
  import Nosilence.MessagingFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.Accounts.User
  alias Nosilence.{Communities, Events, Messaging, Privacy, Repo, Social, Storage}
  alias Nosilence.Social.{Conversation, ConversationMember}
  alias Nosilence.Storage.Memory

  setup do
    room_with([])
    without_limits()
    small()
  end

  defp tables do
    Repo.query!(
      "select table_name from information_schema.tables where table_schema = 'public' and table_name <> 'schema_migrations'"
    ).rows
    |> List.flatten()
  end

  defp count(table, where \\ "true", params \\ []),
    do: hd(hd(Repo.query!("select count(*) from \"#{table}\" x where #{where}", params).rows))

  defp where_named(id),
    do: tables() |> Enum.filter(&(count(&1, "x::text like $1", ["%#{id}%"]) > 0)) |> Enum.sort()

  defp leaves(user) do
    :ok =
      Privacy.delete_account(user, %{
        "confirm_email" => user.email,
        "password" => valid_password()
      })
  end

  defp hear(user), do: Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(user.id))

  test "a deleted account is named only where others wrote to or with them", ctx do
    %{owner: owner, world: w} = ctx
    for i <- 1..2, do: grow(owner, w, i)
    assert length(where_named(owner.id)) > 10

    leaves(owner)

    # The key of a conversation the other person still has, and whom others'
    # messages mention.
    assert where_named(owner.id) == ["conversations", "messages"]

    # Their community went whole.
    assert where_named(w.community.id) == []
    assert where_named(w.channel) == []
  end

  test "when everyone has gone, nothing they wrote is left", %{owner: owner, world: w} do
    for i <- 1..2, do: grow(owner, w, i)
    for u <- Repo.all(User), do: leaves(u)

    # Kept for as long as the law asks (ADR 0009), and counts without names.
    assert Enum.filter(tables(), &(count(&1) > 0)) -- ["traffic_logs", "daily_metrics"] == []
  end

  test "a conversation both left at the same moment goes with the clean-up", ctx do
    %{owner: owner, world: w} = ctx
    grow(owner, w, 1)
    [id | _] = Social.direct_conversation_ids(owner)
    before = Repo.aggregate(Conversation, :count)
    Repo.delete_all(from m in ConversationMember, where: m.conversation_id == ^id)

    assert Nosilence.Retention.run().conversations == 1
    refute Repo.get(Conversation, id)
    assert Repo.aggregate(Conversation, :count) == before - 1
  end

  describe "a deletion in a larger one" do
    setup %{world: %{community: c}} do
      key = Ecto.UUID.generate()
      Memory.put(key, 100)
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(c.id))
      %{key: key}
    end

    defp delete_all_of(ctx) do
      Storage.delete(ctx.key)
      {:ok, _} = Communities.delete_community(ctx.owner, ctx.world.community.id)
      assert Memory.stored?(ctx.key)
      refute_received %Phoenix.Socket.Broadcast{event: "community_deleted"}
      # Noted in it: a stop right after it forgets no file.
      assert count("storage_leftovers") == 1
    end

    defp as_before(ctx) do
      assert Memory.stored?(ctx.key)
      refute_received %Phoenix.Socket.Broadcast{event: "community_deleted"}
      assert count("storage_leftovers") == 0
      refute Repo.settling?()
    end

    test "leaves the files and tells nobody when undone", ctx do
      assert {:error, :undone} =
               Repo.settled(fn ->
                 delete_all_of(ctx)
                 Repo.rollback(:undone)
               end)

      as_before(ctx)
    end

    test "nor when it crashed", ctx do
      assert_raise RuntimeError, fn ->
        Repo.settled(fn ->
          delete_all_of(ctx)
          raise "no"
        end)
      end

      as_before(ctx)
    end

    test "does both, once, when saved", ctx do
      assert {:ok, _} = Repo.settled(fn -> delete_all_of(ctx) end)

      refute Memory.stored?(ctx.key)
      assert_received %Phoenix.Socket.Broadcast{event: "community_deleted"}
      refute_received %Phoenix.Socket.Broadcast{event: "community_deleted"}
      # Deleted once more by the clean-up (ADR 0208).
      assert count("storage_leftovers") == 1
    end
  end

  describe "the user's other apps" do
    test "hear how far a channel, a thread and a conversation were read, once", ctx do
      %{owner: owner, world: w} = ctx
      first = Repo.get!(User, w.first)
      {:ok, m} = send_text(first, w.channel, "new")
      {:ok, dm} = send_dm(first, w.conversation, "psst")
      :ok = Messaging.follow_thread(owner, w.channel, w.root, true)
      {:ok, reply} = send_text(first, w.channel, "more", %{"thread" => w.root})
      hear(owner)
      {channel, community, conversation, seq} = {w.channel, w.community.id, w.conversation, m.seq}

      :ok = Messaging.mark_read(owner, channel, m.id)

      assert_received %Phoenix.Socket.Broadcast{
        event: "channel_read",
        payload: %{channel_id: ^channel, community_id: ^community, seq: ^seq}
      }

      :ok = Social.mark_read(owner, conversation, dm.id)

      assert_received %Phoenix.Socket.Broadcast{
        event: "conversation_read",
        payload: %{conversation_id: ^conversation}
      }

      :ok = Messaging.mark_thread_read(owner, channel, w.root, reply.id)
      assert_received %Phoenix.Socket.Broadcast{event: "thread_read"}

      # Read already: nothing moved, nothing to say.
      :ok = Messaging.mark_read(owner, channel, m.id)
      :ok = Social.mark_read(owner, conversation, dm.id)
      :ok = Messaging.mark_thread_read(owner, channel, w.root, reply.id)
      refute_received %Phoenix.Socket.Broadcast{event: "channel_read"}
      refute_received %Phoenix.Socket.Broadcast{event: "conversation_read"}
      refute_received %Phoenix.Socket.Broadcast{event: "thread_read"}
    end

    test "hear that the account changed, not what; others do not", %{owner: owner, world: w} do
      hear(owner)
      hear(%{id: w.first})

      for change <- [
            fn -> Nosilence.Profiles.set_locale(owner, "tr") end,
            fn -> Nosilence.Profiles.set_display_name(owner, "New") end,
            fn -> Social.update_privacy(owner, %{"friend_requests_from" => "communities"}) end
          ] do
        assert {:ok, _} = change.()
        assert_received %Phoenix.Socket.Broadcast{event: "account_changed", payload: payload}
        assert payload == %{}
        refute_received %Phoenix.Socket.Broadcast{event: "account_changed"}
      end

      assert {:error, _} = Nosilence.Profiles.set_locale(owner, "xx")
      refute_received %Phoenix.Socket.Broadcast{event: "account_changed"}
    end
  end
end
