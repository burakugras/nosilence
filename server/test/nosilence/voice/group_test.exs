# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Voice.GroupTest do
  use ExUnit.Case, async: true

  alias Nosilence.Voice.Group

  # A fake device: forwards what the group sends it, tagged with its name, and
  # says of each commit and Welcome whether it was good (`says`: true, false, or
  # nil for nothing; `send(pid, {:says, …})` changes it).
  defp device(name, says \\ true) do
    test = self()
    ch = Process.get(:channel)

    spawn(fn ->
      receive_loop = fn loop, says ->
        receive do
          {:voice_group, event, payload} ->
            epoch = if event == "welcome", do: payload.epoch - 1, else: payload[:epoch]

            if says != nil and event in ["welcome", "commit"],
              do: Group.applied(ch, Atom.to_string(name), self(), epoch, says)

            send(test, {name, event, payload})
            loop.(loop, says)

          {:says, says} ->
            loop.(loop, says)

          :stop ->
            :ok
        end
      end

      receive_loop.(receive_loop, says)
    end)
  end

  defp channel do
    ch = Ecto.UUID.generate()
    Process.put(:channel, ch)
    ch
  end

  defp start_group(ch) do
    a = device(:a)
    assert {:create, group_id} = Group.join(ch, "a", a, "kp-a")
    {a, group_id}
  end

  # Adds `name` through committer `by` (pid of device `by_name`).
  defp add(ch, name, {by_name, by}, says \\ true) do
    pid = device(name, says)
    id = Atom.to_string(name)
    assert {:wait, _} = Group.join(ch, id, pid, "kp-" <> id)
    assert_receive {^by_name, "commit_request", %{op: "add", user_id: ^id, epoch: epoch} = req}
    assert req.key_package == Base.encode64("kp-" <> id)
    assert :ok = Group.commit(ch, Atom.to_string(by_name), by, epoch, "commit+" <> id, "welcome")
    assert_receive {^name, "welcome", %{epoch: new_epoch, welcome: _, group_id: gid}}
    assert new_epoch == epoch + 1
    assert Base.decode64!(gid) == Group.state(ch).group_id
    pid
  end

  test "the first device creates the group; later ones are added by a member" do
    ch = channel()
    {a, group_id} = start_group(ch)
    _b = add(ch, :b, {:a, a})
    assert Group.state(ch).members == ["a", "b"]
    assert Group.state(ch).epoch == 1
    assert Group.state(ch).group_id == group_id

    # The next commit goes to everyone already in the group except the committer.
    _c = add(ch, :c, {:a, a})
    assert_receive {:b, "commit", %{epoch: 1, commit: commit}}
    assert commit == Base.encode64("commit+c")
    refute_received {:a, "commit", _}
  end

  test "only the asked committer, for the current epoch, can commit" do
    ch = channel()
    {a, _} = start_group(ch)
    b = device(:b)
    {:wait, _} = Group.join(ch, "b", b, "kp-b")
    assert_receive {:a, "commit_request", %{epoch: 0}}

    assert {:error, :stale} = Group.commit(ch, "a", a, 5, "c", "w"), "wrong epoch"
    assert {:error, :stale} = Group.commit(ch, "b", b, 0, "c", "w"), "not the committer"
    assert {:error, :stale} = Group.commit(ch, "a", self(), 0, "c", "w"), "not the session"
    assert {:error, :stale} = Group.commit(ch, "a", a, 0, "c", nil), "add needs a Welcome"
    assert :ok = Group.commit(ch, "a", a, 0, "c", "w")
    assert {:error, :stale} = Group.commit(ch, "a", a, 0, "c", "w"), "nothing pending now"
  end

  test "whoever disconnects is removed by a remaining member; they get nothing more" do
    ch = channel()
    {a, _} = start_group(ch)
    _b = add(ch, :b, {:a, a})
    c = add(ch, :c, {:a, a})
    assert_receive {:b, "commit", _}

    Process.exit(c, :kill)
    assert_receive {:a, "commit_request", %{op: "remove", user_id: "c", epoch: 2}}
    assert :ok = Group.commit(ch, "a", a, 2, "remove-c", nil)
    assert_receive {:b, "commit", %{epoch: 2}}
    refute_received {:c, _, _}
    assert Group.state(ch).members == ["a", "b"]
  end

  test "if the committer leaves or does not answer, the next member is asked" do
    ch = channel()
    {a, _} = start_group(ch)
    b = add(ch, :b, {:a, a})
    _c = add(ch, :c, {:a, a})

    # a is asked to add d but disconnects first: d's add and a's removal go to b.
    d = device(:d)
    {:wait, _} = Group.join(ch, "d", d, "kp-d")
    assert_receive {:a, "commit_request", %{user_id: "d"}}
    Process.exit(a, :kill)
    assert_receive {:b, "commit_request", %{user_id: "d", epoch: 2}}

    # b does not answer either: after the timeout c is asked.
    assert_receive {:c, "commit_request", %{user_id: "d", epoch: 2}}, 1_000
    assert {:error, :stale} = Group.commit(ch, "b", b, 2, "late", "w")
  end

  test "when every member is gone, a waiting device starts a new group" do
    ch = channel()
    {a, _} = start_group(ch)
    old_group = Group.state(ch).group_id
    b = device(:b)
    {:wait, _} = Group.join(ch, "b", b, "kp-b")
    assert_receive {:a, "commit_request", _}

    Process.exit(a, :kill)
    assert_receive {:b, "create", %{group_id: gid}}
    assert Base.decode64!(gid) != old_group
    assert Group.state(ch).members == ["b"]
    assert Group.state(ch).epoch == 0
  end

  test "the same account joining again replaces its old device" do
    ch = channel()
    {a, _} = start_group(ch)
    _b = add(ch, :b, {:a, a})

    b2 = device(:b2)
    assert {:wait, _} = Group.join(ch, "b", b2, "kp-b2")
    assert_receive {:b, "superseded", _}
    # Old leaf out first, then the new device in.
    assert_receive {:a, "commit_request", %{op: "remove", user_id: "b", epoch: 1}}
    :ok = Group.commit(ch, "a", a, 1, "remove-b", nil)
    assert_receive {:a, "commit_request", %{op: "add", user_id: "b", epoch: 2}}
  end

  test "the process stops when the channel is empty" do
    ch = channel()
    {a, _} = start_group(ch)
    pid = GenServer.whereis({:via, Registry, {Nosilence.Voice.GroupRegistry, ch}})
    ref = Process.monitor(pid)
    Process.exit(a, :kill)
    # Generous timeout: under a busy test run the chain of exits takes a moment.
    assert_receive {:DOWN, ^ref, :process, ^pid, :normal}, 1_000
    assert Group.state(ch) == nil
  end

  test "someone the members refuse starts over alone; the call goes on (ADR 0185)" do
    ch = channel()
    {a, _} = start_group(ch)
    b = add(ch, :b, {:a, a})
    before = Group.state(ch)

    x = device(:x)
    {:wait, _} = Group.join(ch, "x", x, "broken")
    assert_receive {:a, "commit_request", %{user_id: "x", epoch: 1}}
    # Not from who was asked, or for another epoch: ignored.
    Group.refuse(ch, "b", b, 1)
    Group.refuse(ch, "a", a, 0)
    Group.refuse(ch, "a", a, 1)
    assert_receive {:b, "commit_request", %{user_id: "x", epoch: 1}}
    Group.refuse(ch, "b", b, 1)
    assert_receive {:x, "reset", _}

    now = Group.state(ch)
    assert {now.group_id, now.epoch, now.members} == {before.group_id, 1, before.members}
    refute_received {:a, "reset", _}
    refute_received {:b, "reset", _}

    # An honest device gets in after it.
    c = device(:c)
    {:wait, _} = Group.join(ch, "c", c, "kp-c")
    assert_receive {:a, "commit_request", %{user_id: "c", epoch: 1}}
  end

  test "refused again and again, a person waits (ADR 0185)" do
    ch = channel()
    {a, _} = start_group(ch)

    for _ <- 1..3 do
      {:wait, _} = Group.join(ch, "x", device(:x), "broken")
      assert_receive {:a, "commit_request", %{user_id: "x"}}
      Group.refuse(ch, "a", a, 0)
      assert_receive {:x, "reset", _}
    end

    assert {:error, :refused} = Group.join(ch, "x", device(:x), "broken")
    refute_received {:a, "commit_request", _}
    assert {:wait, _} = Group.join(ch, "y", device(:y), "kp-y")
  end

  test "one member's silence and another's refusal is a refusal (ADR 0185)" do
    ch = channel()
    {a, _} = start_group(ch)
    _b = add(ch, :b, {:a, a})
    {:wait, _} = Group.join(ch, "x", device(:x), "broken")
    assert_receive {:a, "commit_request", %{user_id: "x"}}
    Group.refuse(ch, "a", a, 1)
    assert_receive {:b, "commit_request", %{user_id: "x"}}
    assert_receive {:x, "reset", _}, 1_000
    refute_received {:a, "reset", _}
    refute_received {:b, "reset", _}
  end

  test "a commit most members cannot apply is taken back; who made it starts over (ADR 0186)" do
    ch = channel()
    {a, _} = start_group(ch)
    b = add(ch, :b, {:a, a})
    c = add(ch, :c, {:a, a})
    before = Group.state(ch).group_id
    for pid <- [b, c], do: send(pid, {:says, false})

    {:wait, _} = Group.join(ch, "x", device(:x), "kp-x")
    assert_receive {:a, "commit_request", %{user_id: "x", epoch: 2}}
    assert :ok = Group.commit(ch, "a", a, 2, "garbage", "welcome")

    assert_receive {:a, "reset", _}
    # The newcomer was let into a group nobody else is in.
    assert_receive {:x, "reset", _}
    # Back where they were, b takes a out; nobody else starts over.
    assert_receive {:b, "commit_request", %{op: "remove", user_id: "a", epoch: 2}}
    assert Group.state(ch).group_id == before
    refute_received {:b, "reset", _}
    refute_received {:c, "reset", _}
  end

  test "with two in the call, a broken commit sends away who made it (ADR 0186)" do
    ch = channel()
    {a, _} = start_group(ch)
    b = add(ch, :b, {:a, a})
    send(b, {:says, false})
    {:wait, _} = Group.join(ch, "x", device(:x), "kp-x")
    assert_receive {:a, "commit_request", %{user_id: "x", epoch: 1}}
    assert :ok = Group.commit(ch, "a", a, 1, "garbage", "welcome")
    assert_receive {:a, "reset", _}
    assert_receive {:b, "commit_request", %{op: "remove", user_id: "a", epoch: 1}}
    refute_received {:b, "reset", _}
  end

  test "a removal that was taken back is made by someone else (ADR 0186)" do
    ch = channel()
    {a, _} = start_group(ch)
    b = add(ch, :b, {:a, a})
    c = add(ch, :c, {:a, a})
    x = add(ch, :x, {:a, a})
    for pid <- [b, c], do: send(pid, {:says, false})
    send(x, :stop)
    assert_receive {:a, "commit_request", %{op: "remove", user_id: "x", epoch: 3}}
    assert :ok = Group.commit(ch, "a", a, 3, "garbage", nil)
    assert_receive {:a, "reset", _}
    for pid <- [b, c], do: send(pid, {:says, true})
    assert_receive {:b, "commit_request", %{op: "remove", user_id: first, epoch: 3}}
    assert :ok = Group.commit(ch, "b", b, 3, "remove", nil)
    assert_receive {:b, "commit_request", %{op: "remove", user_id: second, epoch: 4}}
    assert Enum.sort([first, second]) == ["a", "x"]
  end

  test "one who alone cannot apply it starts over alone (ADR 0186)" do
    ch = channel()
    {a, _} = start_group(ch)
    _b = add(ch, :b, {:a, a})
    c = add(ch, :c, {:a, a})
    _d = add(ch, :d, {:a, a})
    send(c, {:says, false})
    _e = add(ch, :e, {:a, a})
    assert_receive {:c, "reset", _}
    assert_receive {:a, "commit_request", %{op: "remove", user_id: "c", epoch: 4}}
    :ok = Group.commit(ch, "a", a, 4, "remove-c", nil)
    for name <- [:a, :b, :d, :e], do: refute_received({^name, "reset", _})
    assert Group.state(ch).members == ["a", "b", "d", "e"]
  end

  test "who gives a newcomer a broken Welcome is not asked next time (ADR 0186)" do
    ch = channel()
    {a, _} = start_group(ch)
    b = add(ch, :b, {:a, a})
    {:wait, _} = Group.join(ch, "x", device(:x, false), "kp-x")
    assert_receive {:a, "commit_request", %{op: "add", user_id: "x", epoch: 1}}
    :ok = Group.commit(ch, "a", a, 1, "commit+x", "garbage")
    assert_receive {:x, "reset", _}
    assert_receive {:b, "commit_request", %{op: "remove", user_id: "x", epoch: 2}}
    :ok = Group.commit(ch, "b", b, 2, "remove-x", nil)
    {:wait, _} = Group.join(ch, "x", device(:x), "kp-x2")
    assert_receive {:b, "commit_request", %{op: "add", user_id: "x", epoch: 3}}
  end

  test "who says nothing holds nobody up for long (ADR 0186)" do
    ch = channel()
    {a, _} = start_group(ch)
    b = add(ch, :b, {:a, a})
    send(b, {:says, nil})
    _c = add(ch, :c, {:a, a})
    {:wait, _} = Group.join(ch, "d", device(:d), "kp-d")
    # Not while b may still say it was broken.
    refute_receive {:a, "commit_request", %{user_id: "d"}}, 50
    assert_receive {:a, "commit_request", %{op: "add", user_id: "d"}}, 1_000
    for name <- [:a, :b, :c], do: refute_received({^name, "reset", _})
  end
end
