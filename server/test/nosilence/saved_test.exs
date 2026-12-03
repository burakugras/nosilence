# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.SavedTest do
  use NosilenceWeb.ConnCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Events, Messaging, Repo, Saved, Social}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.ConversationMessage

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    stranger = confirmed_user_fixture(%{"display_name" => "Stranger"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member, stranger: stranger})
  end

  defp say(ctx, text) do
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, text)
    m
  end

  # Straight into the table: sending many would meet the rate limit.
  defp stored(ctx, text) do
    Repo.insert!(%Message{
      key_version: 1,
      channel_id: ctx.text_channel.id,
      author_id: ctx.owner.id,
      content: text
    })
  end

  defp listed(user) do
    {:ok, %{saved: saved}} = Saved.list(user)
    Enum.map(saved, & &1.message.id)
  end

  test "a reader saves a channel message, sees it with its place, and lets it go", ctx do
    m = say(ctx, "Saturday at 8")
    Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(ctx.member.id))
    assert :ok = Saved.set(ctx.member, "channel", m.id, true)
    assert_receive %Phoenix.Socket.Broadcast{event: "saved_changed"}
    # Saving twice keeps one.
    assert :ok = Saved.set(ctx.member, "channel", m.id, true)

    assert {:ok, %{saved: [entry], next: nil}} = Saved.list(ctx.member)
    assert entry.kind == "channel"
    assert entry.community_id == ctx.community.id
    assert entry.channel_name == ctx.text_channel.name
    assert entry.message.ciphertext == Base.encode64("Saturday at 8")
    assert Saved.ids(ctx.member) == [%{kind: "channel", id: m.id}]
    assert listed(ctx.owner) == []

    assert :ok = Saved.set(ctx.member, "channel", m.id, false)
    assert listed(ctx.member) == []
  end

  test "only what the user can read is saved or listed", ctx do
    m = say(ctx, "members only")
    assert {:error, :not_found} = Saved.set(ctx.stranger, "channel", m.id, true)
    assert {:error, :not_found} = Saved.set(ctx.member, "channel", Ecto.UUID.generate(), true)
    assert {:error, {:invalid, "kind"}} = Saved.set(ctx.member, "elsewhere", m.id, true)

    :ok = Saved.set(ctx.member, "channel", m.id, true)
    :ok = Communities.leave_community(ctx.member, ctx.community.id)
    assert listed(ctx.member) == []
    # Letting go still works.
    assert :ok = Saved.set(ctx.member, "channel", m.id, false)
    assert Saved.ids(ctx.member) == []
  end

  test "a deleted message takes its bookmarks with it", ctx do
    m = say(ctx, "soon gone")
    :ok = Saved.set(ctx.member, "channel", m.id, true)
    :ok = Messaging.delete_message(ctx.owner, m.id)
    assert Saved.ids(ctx.member) == []
  end

  test "conversation messages, for members only", ctx do
    for {u, name} <- [{ctx.owner, "owner"}, {ctx.member, "member"}],
        do: {:ok, _} = Social.set_username(u, name)

    {:ok, :requested} = Social.request_friend(ctx.owner, "member")
    :ok = Social.accept_friend(ctx.member, ctx.owner.id)
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)

    m =
      Repo.insert!(%ConversationMessage{
        key_version: 1,
        conversation_id: c.id,
        author_id: ctx.owner.id,
        content: "address"
      })

    assert {:error, :not_found} = Saved.set(ctx.stranger, "conversation", m.id, true)
    assert :ok = Saved.set(ctx.member, "conversation", m.id, true)
    assert {:ok, %{saved: [%{kind: "conversation", message: msg}]}} = Saved.list(ctx.member)
    assert msg.conversation_id == c.id
  end

  test "pages, newest saved first", ctx do
    ids =
      for i <- 1..32 do
        m = stored(ctx, "m#{i}")

        # One second apart: the clock may not tell quick saves apart.
        Repo.insert!(%Saved.Entry{
          user_id: ctx.member.id,
          message_id: m.id,
          inserted_at: DateTime.add(DateTime.utc_now(), i, :second)
        })

        m.id
      end

    {:ok, %{saved: first, next: next}} = Saved.list(ctx.member)
    assert length(first) == 30
    assert hd(first).message.id == List.last(ids)
    {:ok, %{saved: rest, next: nil}} = Saved.list(ctx.member, next)
    assert Enum.map(rest, & &1.message.id) == ids |> Enum.take(2) |> Enum.reverse()
    assert {:error, {:invalid, "before"}} = Saved.list(ctx.member, "nope")
  end

  test "at most 500", ctx do
    m = say(ctx, "one more")

    Repo.insert_all(
      Saved.Entry,
      for _ <- 1..500 do
        %{
          id: Ecto.UUID.generate(),
          user_id: ctx.member.id,
          message_id: stored(ctx, "x").id,
          inserted_at: DateTime.utc_now()
        }
      end
    )

    assert {:error, :too_many_saved} = Saved.set(ctx.member, "channel", m.id, true)
  end

  describe "the API" do
    test "saves, lists and lets go", ctx do
      m = say(ctx, "api")

      conn =
        build_conn()
        |> put_req_header("content-type", "application/json")
        |> put_req_cookie(
          NosilenceWeb.UserAuth.cookie_name(),
          Accounts.create_session(ctx.member)
        )

      assert conn
             |> put("/api/saved", %{kind: "channel", id: m.id, saved: true})
             |> response(204)

      assert %{"saved" => [%{"kind" => "channel", "id" => id}]} =
               conn |> get("/api/saved/ids") |> json_response(200)

      assert id == m.id

      assert %{"saved" => [%{"channel_name" => _, "message" => %{"id" => ^id}}]} =
               conn |> get("/api/saved") |> json_response(200)

      assert %{"error" => _} =
               conn
               |> put("/api/saved", %{kind: "channel", id: Ecto.UUID.generate(), saved: true})
               |> json_response(404)
    end
  end
end
