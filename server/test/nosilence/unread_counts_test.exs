# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.UnreadCountsTest do
  use Nosilence.DataCase, async: true

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.Messaging

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    reader = confirmed_user_fixture(%{"display_name" => "Reader"})

    channels =
      for i <- 1..6 do
        fixture = community_fixture(owner, "Club #{i}")
        :ok = join_fixture(owner, fixture.community, reader)
        fixture.text_channel
      end

    %{owner: owner, reader: reader, channels: channels}
  end

  defp put(owner, ch, n, text \\ "hello") do
    for i <- 1..n//1 do
      Repo.insert!(%Messaging.Message{
        key_version: 1,
        channel_id: ch.id,
        author_id: owner.id,
        content: "#{text} #{i}"
      })
    end
  end

  # The repo queries `fun` makes. Handlers are global and run in the process
  # that queries, so only this test's own process is counted.
  defp queries(fun) do
    me = self()
    id = {__MODULE__, make_ref()}

    :telemetry.attach(
      id,
      [:nosilence, :repo, :query],
      fn _, _, _, _ ->
        if self() == me, do: send(me, :query)
      end,
      nil
    )

    try do
      result = fun.()
      {result, drain(0)}
    after
      :telemetry.detach(id)
    end
  end

  defp drain(n) do
    receive do
      :query -> drain(n + 1)
    after
      0 -> n
    end
  end

  test "counts every channel in one query, each up to 100", ctx do
    [a, b, c, d, e, f] = ctx.channels
    put(ctx.owner, a, 3)
    put(ctx.owner, b, 105)
    put(ctx.owner, c, 2)
    [first | _] = put(ctx.owner, d, 4)
    :ok = Messaging.mark_read(ctx.reader, d.id, first.id)
    # The reader's own messages never count.
    Repo.insert!(%Messaging.Message{
      key_version: 1,
      channel_id: e.id,
      author_id: ctx.reader.id,
      content: "mine"
    })

    ids = Enum.map(ctx.channels, & &1.id)
    {counts, n} = queries(fn -> Messaging.unread_counts(ctx.reader, ids) end)

    assert n == 1
    assert counts == %{a.id => 3, b.id => 100, c.id => 2, d.id => 3, e.id => 0, f.id => 0}
  end

  test "mentions: one query for all channels", ctx do
    [a, b | _] = ctx.channels

    Repo.insert!(%Messaging.Message{
      key_version: 1,
      channel_id: a.id,
      author_id: ctx.owner.id,
      content: "hi @Reader",
      mentions: [ctx.reader.id]
    })

    put(ctx.owner, b, 2)
    ids = Enum.map(ctx.channels, & &1.id)

    # The blocked list is read first, then the counts: two queries in all.
    {counts, n} = queries(fn -> Messaging.mention_counts(ctx.reader, ids) end)
    assert n == 2
    assert counts[a.id] == 1
    assert counts[b.id] == 0
    assert map_size(counts) == 6
  end

  test "no ids, repeated ids and unknown ids", ctx do
    [a | _] = ctx.channels
    put(ctx.owner, a, 2)
    unknown = Ecto.UUID.generate()

    assert {%{}, 0} = queries(fn -> Messaging.unread_counts(ctx.reader, []) end)

    assert Messaging.unread_counts(ctx.reader, [a.id, a.id, unknown]) == %{
             a.id => 2,
             unknown => 0
           }
  end
end
