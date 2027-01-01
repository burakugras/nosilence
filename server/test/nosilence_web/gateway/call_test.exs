# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.CallTest do
  @moduledoc "Calls in conversations (ADR 0110): ringing, joining, leaving and their line."
  use NosilenceWeb.ChannelCase, async: false

  import Phoenix.ConnTest, except: [connect: 2, connect: 3]
  import Plug.Conn, only: [put_req_header: 3]
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.{Accounts, Events, Social}
  alias NosilenceWeb.Gateway.Socket
  alias Phoenix.Socket.Broadcast

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    other = confirmed_user_fixture(%{"display_name" => "Other"})
    fixture = community_fixture(owner, "Club")
    :ok = join_fixture(owner, fixture.community, member)
    :ok = join_fixture(owner, fixture.community, other)

    for user <- [member, other] do
      {:ok, _} = Social.set_username(user, "caller#{System.unique_integer([:positive])}")
      {:ok, :requested} = Social.request_friend(owner, Nosilence.Repo.reload!(user).username)
      :ok = Social.accept_friend(user, owner.id)
    end

    {:ok, group} = Social.create_group(owner, [member.id, other.id], "Weekend")
    room_with([])
    on_exit(&forget_calls/0)
    %{owner: owner, member: member, other: other, group: group}
  end

  # Calls live in one process for the whole suite. A test that leaves one going
  # must not have it end, and write its line, after the test's database is gone
  # (ADR 0147): drop what is left and wait for lines being written.
  defp forget_calls do
    :sys.get_state(Nosilence.Calls)
    :sys.replace_state(Nosilence.Calls, fn _ -> %{} end)

    for pid <- Task.Supervisor.children(Nosilence.TaskSupervisor) do
      ref = Process.monitor(pid)
      assert_receive {:DOWN, ^ref, _, _, _}, 5_000
    end
  end

  defp authed(user) do
    build_conn()
    |> put_req_header("content-type", "application/json")
    |> put_req_cookie(NosilenceWeb.UserAuth.cookie_name(), Accounts.create_session(user))
  end

  defp call(user, id), do: authed(user) |> post("/api/conversations/#{id}/call", %{})

  defp join_call(user, id) do
    {:ok, socket} =
      connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(user)})

    subscribe_and_join(socket, "call:" <> id, %{"key_package" => Base.encode64("kp")})
  end

  defp listen(user), do: Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.user_topic(user.id))

  defp leave_and_wait(socket) do
    ref = Process.monitor(socket.channel_pid)
    Process.unlink(socket.channel_pid)
    close(socket)
    assert_receive {:DOWN, ^ref, _, _, _}
  end

  test "starting rings the others; a stranger cannot; declining stops one's ringing", ctx do
    listen(ctx.member)
    id = ctx.group.id

    assert %{"token" => _, "room" => ^id, "started" => true, "call" => call} =
             json_response(call(ctx.owner, id), 200)

    assert Enum.sort(call["ringing"]) == Enum.sort([ctx.member.id, ctx.other.id])
    owner_id = ctx.owner.id

    assert_receive %Broadcast{
      event: "call_ring",
      payload: %{conversation_id: ^id, caller_id: ^owner_id}
    }

    assert json_response(call(confirmed_user_fixture(), id), 404)

    assert response(authed(ctx.member) |> post("/api/conversations/#{id}/call/decline"), 204)
    assert_receive %Broadcast{event: "call_ring_end", payload: %{missed: false}}

    other_id = ctx.other.id
    assert_receive %Broadcast{event: "call_state", payload: %{ringing: [^other_id]}}
    assert [%{ringing: [^other_id]}] = Nosilence.Calls.for_user(ctx.member.id)

    # A second press joins the call going on.
    assert %{"started" => false} = json_response(call(ctx.other, id), 200)
  end

  test "people in the call, their state, and the line it leaves when it ends", ctx do
    id = ctx.group.id
    listen(ctx.other)
    call(ctx.owner, id)
    assert {:ok, %{action: "create"}, owner_socket} = join_call(ctx.owner, id)
    call(ctx.member, id)
    assert {:ok, %{action: "wait"}, member_socket} = join_call(ctx.member, id)

    member_id = ctx.member.id

    assert_receive %Broadcast{event: "call_state", payload: %{people: people}}
                   when length(people) == 2

    ref = push(member_socket, "state", %{"muted" => true, "screen_sharing" => true})
    assert_reply ref, :ok

    assert_receive %Broadcast{event: "call_state", payload: %{people: people}}
                   when is_list(people) and length(people) == 2 and
                          is_map_key(hd(people), :muted)

    assert Enum.any?(people, &(&1.id == member_id and &1.muted and &1.screen_sharing))
    assert [%{answered: true}] = Nosilence.Calls.for_user(ctx.owner.id)

    leave_and_wait(member_socket)
    leave_and_wait(owner_socket)

    assert_receive %Broadcast{event: "call_state", payload: %{active: false}}

    assert_receive %Broadcast{
      event: "dm_created",
      payload: %{call: %{"missed" => false, "duration_s" => _}, conversation_id: ^id}
    }

    assert Nosilence.Calls.for_user(ctx.member.id) == []
    # The line cannot be edited.
    [line] = Nosilence.Repo.all(Nosilence.Social.ConversationMessage)
    assert {:error, {:invalid, "call"}} = Social.edit_message(ctx.owner, line.id, "x", %{})
  end

  test "the process that keeps the calls dies: the call goes on as it was (ADR 0201)", ctx do
    id = ctx.group.id
    call(ctx.owner, id)
    {:ok, _, owner_socket} = join_call(ctx.owner, id)
    call(ctx.member, id)
    {:ok, _, member_socket} = join_call(ctx.member, id)

    # The devices agree on a key, as they do in the app: else the group starts over.
    assert_push "commit_request", %{epoch: 0}
    sealed = %{"epoch" => 0, "commit" => Base.encode64("c"), "welcome" => Base.encode64("w")}
    assert_reply push(owner_socket, "commit", sealed), :ok

    for socket <- [owner_socket, member_socket],
        do: assert_reply(push(socket, "applied", %{"epoch" => 1, "ok" => true}), :ok)

    assert_reply push(member_socket, "state", %{"muted" => true}), :ok
    [before] = Nosilence.Calls.for_user(ctx.owner.id)

    pid = Process.whereis(Nosilence.Calls)
    ref = Process.monitor(pid)
    Process.exit(pid, :kill)
    assert_receive {:DOWN, ^ref, _, _, _}

    again = wait_for(fn -> call_of(ctx.owner, 2) end)
    assert again.started_at == before.started_at
    assert again.started_by == ctx.owner.id
    refute_push "reset", %{}
    assert Enum.sort_by(again.people, & &1.id) == Enum.sort_by(before.people, & &1.id)

    # And it ends as any other.
    listen(ctx.other)
    leave_and_wait(member_socket)
    leave_and_wait(owner_socket)
    assert_receive %Broadcast{event: "call_state", payload: %{active: false}}
    assert_receive %Broadcast{event: "dm_created", payload: %{call: %{"missed" => false}}}
  end

  # The call with `count` people in it, or nil; also while its process is away.
  defp call_of(user, count) do
    Enum.find(Nosilence.Calls.for_user(user.id), &(length(&1.people) == count))
  catch
    :exit, _ -> nil
  end

  defp wait_for(ask, tries \\ 40) do
    cond do
      found = ask.() -> found
      tries == 0 -> flunk("it did not come")
      true -> Process.sleep(50) && wait_for(ask, tries - 1)
    end
  end

  test "nobody answers: they missed it, and the line says so", ctx do
    Application.put_env(:nosilence, Nosilence.Calls, ring_ms: 50)
    on_exit(fn -> Application.delete_env(:nosilence, Nosilence.Calls) end)
    id = ctx.group.id
    listen(ctx.member)
    call(ctx.owner, id)
    {:ok, _, owner_socket} = join_call(ctx.owner, id)

    assert_receive %Broadcast{event: "call_ring_end", payload: %{missed: true}}, 1_000
    leave_and_wait(owner_socket)

    assert_receive %Broadcast{event: "dm_created", payload: %{call: %{"missed" => true}}}
  end

  test "a declined call is not missed for who declined it, and the caller is not told (ADR 0130)",
       ctx do
    # Long enough that the member declines while it still rings, on a busy
    # machine too (ADR 0147).
    Application.put_env(:nosilence, Nosilence.Calls, ring_ms: 500)
    on_exit(fn -> Application.delete_env(:nosilence, Nosilence.Calls) end)
    id = ctx.group.id
    listen(ctx.member)
    listen(ctx.other)
    call(ctx.owner, id)
    {:ok, _, owner_socket} = join_call(ctx.owner, id)
    assert response(authed(ctx.member) |> post("/api/conversations/#{id}/call/decline"), 204)
    # The other one lets it ring out.
    other_topic = Events.user_topic(ctx.other.id)

    assert_receive %Broadcast{
                     topic: ^other_topic,
                     event: "call_ring_end",
                     payload: %{missed: true}
                   },
                   2_000

    listen(ctx.owner)
    leave_and_wait(owner_socket)

    # Each one's own line: only the member's says they declined; nobody gets the list.
    member_id = ctx.member.id

    payloads =
      for _ <- 1..3 do
        assert_receive %Broadcast{event: "dm_created", payload: p}
        p
      end

    assert Enum.all?(payloads, &(not Map.has_key?(&1.call, "declined_ids")))
    assert Enum.count(payloads, &(&1.call["declined"] == true)) == 1

    own_view = fn user ->
      json_response(authed(user) |> get("/api/conversations/#{id}/messages"), 200)["messages"]
      |> Enum.find(& &1["call"])
      |> Map.fetch!("call")
    end

    assert %{"missed" => true, "declined" => true} = own_view.(ctx.member)
    refute Map.has_key?(own_view.(ctx.owner), "declined")
    refute Map.has_key?(own_view.(ctx.owner), "declined_ids")
    refute Map.has_key?(own_view.(ctx.other), "declined")

    # Missed for the other, not for the member who declined it.
    [line] = Nosilence.Repo.all(Nosilence.Social.ConversationMessage)
    assert line.call["declined_ids"] == [member_id]

    calls = fn user ->
      {:ok, page} = Nosilence.Inbox.list(user, %{"kind" => "calls"})
      page.items
    end

    assert calls.(ctx.member) == []
    assert [%{message: %{id: line_id}}] = calls.(ctx.other)
    assert line_id == line.id
  end

  test "only during a call, only its members; leaving the group leaves the call", ctx do
    id = ctx.group.id
    assert {:error, %{reason: "not_found"}} = join_call(ctx.owner, id)

    call(ctx.owner, id)
    assert {:error, %{reason: "not_found"}} = join_call(confirmed_user_fixture(), id)
    {:ok, _, _owner_socket} = join_call(ctx.owner, id)
    {:ok, _, member_socket} = join_call(ctx.member, id)
    Process.unlink(member_socket.channel_pid)
    ref = Process.monitor(member_socket.channel_pid)

    :ok = Social.remove_member(ctx.owner, id, ctx.member.id)
    assert_push "removed", %{}
    assert_receive {:DOWN, ^ref, _, _, _}
  end

  test "someone added while the call goes on sees it and may join (ADR 0212)", ctx do
    new = confirmed_user_fixture(%{"display_name" => "New"})
    {:ok, :requested} = Social.request_friend(ctx.owner, {:id, new.id})
    :ok = Social.accept_friend(new, ctx.owner.id)
    id = ctx.group.id
    call(ctx.owner, id)
    {:ok, _, _} = join_call(ctx.owner, id)

    listen(new)
    :ok = Social.add_members(ctx.owner, id, [new.id])
    topic = Events.user_topic(new.id)

    assert_receive %Broadcast{topic: ^topic, event: "call_state", payload: %{active: true}}
    assert %{"started" => false} = json_response(call(new, id), 200)
    assert {:ok, _, _} = join_call(new, id)
  end

  test "a block takes whoever blocks out of the call, and the other one cannot come after them",
       ctx do
    {:ok, %{id: id}} = Social.open_direct(ctx.owner, ctx.member.id)
    call(ctx.owner, id)
    {:ok, _, owner_socket} = join_call(ctx.owner, id)
    call(ctx.member, id)
    {:ok, _, member_socket} = join_call(ctx.member, id)
    Process.unlink(owner_socket.channel_pid)
    ref = Process.monitor(owner_socket.channel_pid)

    :ok = Social.block(ctx.owner, ctx.member.id)
    assert_receive {:DOWN, ^ref, _, _, _}
    # Out of the room as well, not only out of its messages.
    owner_id = ctx.owner.id
    assert_receive {:livekit, "RemoveParticipant", %{"room" => ^id, "identity" => ^owner_id}, _}
    assert Nosilence.Calls.for_user(owner_id) == []
    # The other one sees them gone, as when someone hangs up.
    member_id = ctx.member.id
    assert [%{people: [%{id: ^member_id}]}] = Nosilence.Calls.for_user(member_id)

    for user <- [ctx.owner, ctx.member], do: assert({:error, _} = join_call(user, id))
    leave_and_wait(member_socket)
    assert Nosilence.Calls.for_user(member_id) == []
  end

  test "a block while it rings: it rings no longer, whoever called", ctx do
    {:ok, %{id: id}} = Social.open_direct(ctx.owner, ctx.member.id)
    call(ctx.owner, id)
    listen(ctx.member)
    :ok = Social.block(ctx.member, ctx.owner.id)
    assert_receive %Broadcast{event: "call_ring_end", payload: %{conversation_id: ^id}}

    # The caller blocks before their own device was in.
    {:ok, %{id: id}} = Social.open_direct(ctx.owner, ctx.other.id)
    call(ctx.owner, id)
    listen(ctx.other)
    :ok = Social.block(ctx.owner, ctx.other.id)
    assert_receive %Broadcast{event: "call_ring_end", payload: %{conversation_id: ^id}}
    assert Nosilence.Calls.for_user(ctx.other.id) == []
  end

  test "a block stops a direct call", ctx do
    {:ok, direct} = Social.open_direct(ctx.owner, ctx.member.id)
    assert %{"started" => true} = json_response(call(ctx.owner, direct.id), 200)

    {:ok, other_direct} = Social.open_direct(ctx.owner, ctx.other.id)
    :ok = Social.block(ctx.other, ctx.owner.id)
    assert json_response(call(ctx.owner, other_direct.id), 403)
  end
end
