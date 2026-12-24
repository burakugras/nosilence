# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.EditHistoryTest do
  use NosilenceWeb.ConnCase, async: true

  import Ecto.Query
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{Accounts, Communities, Messaging, Repo, Social}
  alias Nosilence.EditHistory.Version

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    fixture = community_fixture(owner)
    for u <- [member, mod, other], do: :ok = join_fixture(owner, fixture.community, u)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    Map.merge(fixture, %{owner: owner, member: member, mod: mod, other: other})
  end

  defp texts(versions), do: Enum.map(versions, &Base.decode64!(&1.ciphertext))

  test "each edit keeps what the message said, in order, with when", ctx do
    {:ok, m} = send_text(ctx.member, ctx.text_channel.id, "first")
    assert {:ok, []} = Messaging.edit_history(ctx.member, m.id)

    {:ok, _} = edit_text(ctx.member, m.id, "second")
    {:ok, _} = edit_text(ctx.member, m.id, "third")
    {:ok, now} = edit_text(ctx.member, m.id, "fourth")
    assert now.content == "fourth"

    assert {:ok, versions} = Messaging.edit_history(ctx.member, m.id)
    assert texts(versions) == ["first", "second", "third"]
    [first, second, third] = versions
    assert DateTime.compare(first.written_at, m.inserted_at) == :eq
    assert DateTime.compare(second.written_at, first.replaced_at) == :eq
    assert DateTime.compare(third.replaced_at, now.edited_at) == :eq

    # At the limit, nothing more is kept.
    assert {:error, :edit_limit} = edit_text(ctx.member, m.id, "fifth")
    assert {:ok, versions} = Messaging.edit_history(ctx.member, m.id)
    assert length(versions) == 3
  end

  test "the author and those who may delete anyone's messages see it; nobody else", ctx do
    {:ok, m} = send_text(ctx.member, ctx.text_channel.id, "oops")
    {:ok, _} = edit_text(ctx.member, m.id, "fixed")

    for u <- [ctx.member, ctx.owner, ctx.mod],
        do: assert({:ok, [_]} = Messaging.edit_history(u, m.id))

    assert {:error, :forbidden} = Messaging.edit_history(ctx.other, m.id)
    stranger = confirmed_user_fixture()
    assert {:error, _} = Messaging.edit_history(stranger, m.id)
    assert {:error, :not_found} = Messaging.edit_history(ctx.member, Ecto.UUID.generate())
  end

  test "it goes with the message, and with an emptied thread start", ctx do
    {:ok, m} = send_text(ctx.member, ctx.text_channel.id, "gone soon")
    {:ok, _} = edit_text(ctx.member, m.id, "gone")
    :ok = Messaging.delete_message(ctx.member, m.id)
    assert Repo.aggregate(from(v in Version, where: v.message_id == ^m.id), :count) == 0

    {:ok, root} = send_text(ctx.member, ctx.text_channel.id, "plans")
    {:ok, _} = edit_text(ctx.member, root.id, "plans v2")
    {:ok, _} = send_text(ctx.owner, ctx.text_channel.id, "reply", %{"thread" => root.id})
    :ok = Messaging.delete_message(ctx.member, root.id)
    assert Repo.aggregate(from(v in Version, where: v.message_id == ^root.id), :count) == 0
  end

  test "in a conversation, for its author only; gone with the message", ctx do
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)
    {:ok, m} = send_dm(ctx.member, c.id, "hello")
    {:ok, _} = edit_dm(ctx.member, m.id, "hello there")

    assert {:ok, versions} = Social.edit_history(ctx.member, m.id)
    assert texts(versions) == ["hello"]
    assert {:error, :forbidden} = Social.edit_history(ctx.owner, m.id)
    assert {:error, :not_found} = Social.edit_history(ctx.other, m.id)

    :ok = Social.delete_message(ctx.member, m.id)

    assert Repo.aggregate(from(v in Version, where: v.conversation_message_id == ^m.id), :count) ==
             0
  end

  test "the API", ctx do
    {:ok, m} = send_text(ctx.member, ctx.text_channel.id, "draft")
    {:ok, _} = edit_text(ctx.member, m.id, "final")
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)
    {:ok, dm} = send_dm(ctx.member, c.id, "hi")
    {:ok, _} = edit_dm(ctx.member, dm.id, "hi!")

    conn = fn user ->
      build_conn()
      |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
    end

    assert %{"versions" => [%{"ciphertext" => ciphertext, "written_at" => _, "replaced_at" => _}]} =
             conn.(ctx.mod) |> get("/api/messages/#{m.id}/history") |> json_response(200)

    assert Base.decode64!(ciphertext) == "draft"
    assert conn.(ctx.other) |> get("/api/messages/#{m.id}/history") |> json_response(403)

    assert %{"versions" => [_]} =
             conn.(ctx.member)
             |> get("/api/conversation-messages/#{dm.id}/history")
             |> json_response(200)
  end
end
