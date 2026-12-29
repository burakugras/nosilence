# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.NonsenseTest do
  # What no app sends, on the live connection (ADR 0185): answered or ignored,
  # and the topic goes on. A crash would take the user's presence with it.
  use NosilenceWeb.ChannelCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias NosilenceWeb.Gateway.Socket

  @values [
    nil,
    "",
    "x",
    <<0>>,
    7,
    -1,
    99_999_999_999_999_999_999,
    true,
    [],
    [nil],
    %{},
    String.duplicate("a", 5000)
  ]
  @names ~w(channel_id conversation_id user_id on until minutes idle game muted deafened away epoch
            commit welcome screen_sharing watching)
  @events ~w(voice_join voice_leave screen_share voice_state screen_watch activity ready ready_call
             typing playing commit refuse applied state unknown)

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    Map.put(community_fixture(owner), :owner, owner)
  end

  defp connect_as(user) do
    {:ok, socket} = connect(Socket, %{}, connect_info: %{auth_token: Socket.sign_ticket(user)})
    socket
  end

  defp outlives_nonsense(socket) do
    Process.unlink(socket.channel_pid)
    watch = Process.monitor(socket.channel_pid)

    for event <- @events,
        payload <-
          for(v <- @values, do: Map.new(@names, &{&1, v})) ++
            for(n <- @names, v <- @values, do: %{n => v}) ++ [%{"on" => true, "until" => 7}] do
      push(socket, event, payload)
      # Handled before the next one is sent.
      :sys.get_state(socket.channel_pid)
      refute_received {:DOWN, ^watch, _, _, _}, "#{event} #{inspect(payload, limit: 5)}"
    end
  end

  test "a community's topic goes on", %{owner: owner, community: c} do
    {:ok, _, socket} = owner |> connect_as() |> subscribe_and_join("community:" <> c.id, %{})
    outlives_nonsense(socket)
  end

  test "the user's own topic goes on", %{owner: owner} do
    {:ok, _, socket} = owner |> connect_as() |> subscribe_and_join("user:" <> owner.id, %{})
    outlives_nonsense(socket)
  end

  test "topics and join parameters that are none", %{owner: owner, community: c, channel: voice} do
    for topic <- ["community:x", "community:", "user:x", "voice:x", "call:x", "voice:#{c.id}"],
        do: assert({:error, _} = owner |> connect_as() |> subscribe_and_join(topic, %{}))

    # The server cannot read a key package, only refuse what is none.
    for v <- [nil, "%%%", 7, [], %{}, String.duplicate("a", 9000)],
        do:
          assert(
            {:error, _} =
              owner
              |> connect_as()
              |> subscribe_and_join("voice:#{voice.id}", %{"key_package" => v})
          )
  end

  test "a call's topic goes on", %{owner: owner, channel: voice} do
    {:ok, _, socket} =
      owner
      |> connect_as()
      |> subscribe_and_join("voice:#{voice.id}", %{"key_package" => Base.encode64("kp")})

    outlives_nonsense(socket)
  end
end
