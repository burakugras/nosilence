# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.PaceTest do
  # How much one connection may send and pass on (ADR 0191).
  use NosilenceWeb.ChannelCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import ExUnit.CaptureLog

  alias NosilenceWeb.Gateway.{Pace, Socket}

  # Shorter than the real ones, so the tests need not wait.
  defp limits(limits) do
    before = Application.fetch_env!(:nosilence, Pace)
    Application.put_env(:nosilence, Pace, Keyword.merge(before, limits))
    on_exit(fn -> Application.put_env(:nosilence, Pace, before) end)
  end

  test "a bucket: a burst at once, then so many a second" do
    rule = [burst: 2, per_second: 4]
    {:ok, b} = Pace.take(nil, rule, 0)
    {:ok, b} = Pace.take(b, rule, 0)
    {:wait, 250, b} = Pace.take(b, rule, 0)
    {:ok, b} = Pace.take(b, rule, 250)
    {:wait, _, b} = Pace.take(b, rule, 260)
    # It fills up again, to the burst and no further.
    {:ok, b} = Pace.take(b, rule, 60_000)
    {:ok, b} = Pace.take(b, rule, 60_000)
    assert {:wait, _, _} = Pace.take(b, rule, 60_000)
  end

  test "a connection that sends far too many messages is closed" do
    limits(messages: [burst: 3, per_second: 1])
    owner = confirmed_user_fixture()

    # The transport's own way in, as the web server calls it.
    {:ok, state} =
      Socket.connect(%{
        endpoint: NosilenceWeb.Endpoint,
        transport: :websocket,
        options: [serializer: [{Phoenix.Socket.V2.JSONSerializer, "~> 2.0.0"}]],
        params: %{"vsn" => "2.0.0"},
        connect_info: %{auth_token: Socket.sign_ticket(owner)}
      })

    {:ok, state} = Socket.init(state)
    beat = {~s([null,"1","phoenix","heartbeat",{}]), [opcode: :text]}
    for _ <- 1..3, do: assert({:reply, :ok, _, _} = Socket.handle_in(beat, state))

    assert capture_log(fn ->
             assert {:stop, {:shutdown, :too_many_messages}, _} = Socket.handle_in(beat, state)
           end) =~ "too many messages"
  end

  describe "changes of presence" do
    setup do
      owner = confirmed_user_fixture()
      %{community: community} = community_fixture(owner)
      {:ok, socket} = connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(owner)})
      %{owner: owner, community: community, socket: socket}
    end

    defp idle(owner, community) do
      "community:#{community.id}"
      |> NosilenceWeb.Gateway.Presence.list()
      |> get_in([owner.id, :metas])
      |> Enum.map(& &1[:idle])
    end

    test "past the burst only the latest goes on, when its turn comes", ctx do
      limits(presence: [burst: 2, per_second: 5])
      {:ok, _, socket} = subscribe_and_join(ctx.socket, "community:#{ctx.community.id}", %{})
      assert_push "presence_state", _
      assert_broadcast "presence_diff", _

      for i <- 1..51 do
        ref = push(socket, "activity", %{"idle" => rem(i, 2) == 1})
        assert_reply ref, :ok
      end

      # The two of the burst, and one for the other 49.
      for _ <- 1..3, do: assert_broadcast("presence_diff", _, 1000)
      refute_broadcast "presence_diff", _, 400
      assert idle(ctx.owner, ctx.community) == [true]
    end

    test "one that changes nothing goes to nobody", ctx do
      {:ok, _, socket} = subscribe_and_join(ctx.socket, "community:#{ctx.community.id}", %{})
      assert_broadcast "presence_diff", _
      for _ <- 1..3, do: assert_reply(push(socket, "activity", %{"idle" => false}), :ok)
      refute_broadcast "presence_diff", _, 100
    end

    test "the same on the user's own topic", ctx do
      limits(presence: [burst: 2, per_second: 5])
      topic = "community:#{ctx.community.id}"
      {:ok, _, socket} = subscribe_and_join(ctx.socket, "user:#{ctx.owner.id}", %{})

      Phoenix.PubSub.subscribe(
        Nosilence.PubSub,
        Nosilence.Events.community_topic(ctx.community.id)
      )

      assert Nosilence.Events.community_topic(ctx.community.id) == topic

      for i <- 1..51,
          do: assert_reply(push(socket, "activity", %{"idle" => rem(i, 2) == 1}), :ok)

      Process.sleep(500)

      {:messages, messages} = Process.info(self(), :messages)

      diffs =
        Enum.count(messages, &match?(%Phoenix.Socket.Broadcast{event: "presence_diff"}, &1))

      # Joining, the two of the burst, and one for the other 49.
      assert diffs in 3..4
      assert idle(ctx.owner, ctx.community) == [true]
    end
  end
end
