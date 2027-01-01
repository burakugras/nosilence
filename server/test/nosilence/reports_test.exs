# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.ReportsTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.LiveKitStub

  alias Nosilence.{Communities, Moderation, Privacy, Reports, Retention}
  alias Nosilence.Reports.Report

  setup do
    room_with([])
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    mod = confirmed_user_fixture(%{"display_name" => "Mod"})
    a = confirmed_user_fixture(%{"display_name" => "A"})
    b = confirmed_user_fixture(%{"display_name" => "B"})
    fixture = community_fixture(owner, "Club")
    for u <- [mod, a, b], do: :ok = join_fixture(owner, fixture.community, u)
    :ok = Communities.set_role(owner, fixture.community.id, mod.id, "moderator")
    {:ok, message} = send_text(b, fixture.text_channel.id, "rude words")
    Map.merge(fixture, %{owner: owner, mod: mod, a: a, b: b, message: message})
  end

  defp report_message(ctx, who, extra \\ %{}),
    do:
      Reports.create(
        who,
        ctx.community.id,
        Map.merge(%{"message_id" => ctx.message.id, "category" => "harassment"}, extra)
      )

  test "nobody sees or closes a report about themselves (ADR 0205)", ctx do
    cid = ctx.community.id

    about = fn who, by ->
      Reports.create(by, cid, %{"user_id" => who.id, "category" => "spam"})
    end

    for u <- [ctx.mod, ctx.owner],
        do: Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(u.id))

    assert {:ok, report} = about.(ctx.mod, ctx.a)
    assert_receive %Phoenix.Socket.Broadcast{topic: topic, event: "reports_changed"}
    assert topic == Nosilence.Events.user_topic(ctx.owner.id)
    refute_receive %Phoenix.Socket.Broadcast{event: "reports_changed"}, 50

    assert {:ok, []} = Reports.list(ctx.mod, cid)
    assert {:ok, 0} = Reports.open_count(ctx.mod, cid)
    close = &Reports.resolve(&1, cid, report.id, %{"resolution" => "dismissed"})
    assert {:error, :not_found} = close.(ctx.mod)
    assert {:ok, 1} = Reports.open_count(ctx.owner, cid)
    assert {:ok, 1} = close.(ctx.owner)
    # The second of two who close it together.
    assert {:error, :not_found} = close.(ctx.owner)
    assert {:ok, []} = Reports.list(ctx.mod, cid, "closed")

    # About the owner: the moderator sees it; without one, nobody could.
    assert {:ok, _} = about.(ctx.owner, ctx.a)
    assert {:ok, [%{reporter: %{display_name: "A"}}]} = Reports.list(ctx.mod, cid)
    :ok = Communities.set_role(ctx.owner, cid, ctx.mod.id, "member")
    assert {:error, :nobody_to_review} = about.(ctx.owner, ctx.b)
  end

  test "a member reports a message: moderators see it, sealed as it was stored", ctx do
    c = ctx.community

    for u <- [ctx.mod, ctx.owner],
        do: Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(u.id))

    assert {:ok, %Report{}} = report_message(ctx, ctx.a, %{"note" => "  not ok  "})
    cid = c.id

    assert_receive %Phoenix.Socket.Broadcast{
      event: "reports_changed",
      payload: %{community_id: ^cid, open: 1}
    }

    assert {:ok, [r]} = Reports.list(ctx.mod, c.id)
    assert r.kind == "message"
    assert r.category == "harassment"
    assert r.note == "not ok"
    assert r.reporter.id == ctx.a.id
    assert r.target.id == ctx.b.id
    assert r.message.id == ctx.message.id
    assert r.message.channel_id == ctx.text_channel.id
    assert r.message.exists
    # The copy is the stored, sealed message: the server never opens it.
    assert Base.decode64!(r.message.ciphertext) == ctx.message.content
    assert r.message.key_version == ctx.message.key_version
    assert {:ok, 1} = Reports.open_count(ctx.owner, c.id)

    # Members do not see reports.
    assert {:error, :forbidden} = Reports.list(ctx.a, c.id)
    assert {:error, :forbidden} = Reports.open_count(ctx.b, c.id)
  end

  test "one open report per person and thing; no reporting yourself", ctx do
    assert {:ok, _} = report_message(ctx, ctx.a)
    assert {:error, :already_reported} = report_message(ctx, ctx.a)
    assert {:error, {:invalid, "message_id"}} = report_message(ctx, ctx.b)

    assert {:error, {:invalid, "user_id"}} =
             Reports.create(ctx.a, ctx.community.id, %{
               "user_id" => ctx.a.id,
               "category" => "spam"
             })

    assert {:ok, %Report{kind: "member"}} =
             Reports.create(ctx.a, ctx.community.id, %{
               "user_id" => ctx.b.id,
               "category" => "spam"
             })

    assert {:error, :already_reported} =
             Reports.create(ctx.a, ctx.community.id, %{
               "user_id" => ctx.b.id,
               "category" => "hate"
             })

    assert {:error, {:invalid, "category"}} =
             report_message(ctx, ctx.mod, %{"category" => "boring"})

    assert {:error, {:invalid, "note"}} =
             report_message(ctx, ctx.mod, %{"note" => String.duplicate("x", 301)})
  end

  test "only things in the community can be reported, by its members", ctx do
    other = confirmed_user_fixture()
    elsewhere = community_fixture(other, "Elsewhere")
    {:ok, theirs} = send_text(other, elsewhere.text_channel.id, "hi")

    assert {:error, :not_found} =
             Reports.create(ctx.a, ctx.community.id, %{
               "message_id" => theirs.id,
               "category" => "spam"
             })

    assert {:error, :not_found} =
             Reports.create(ctx.a, ctx.community.id, %{
               "user_id" => other.id,
               "category" => "spam"
             })

    assert {:error, _} = report_message(ctx, other)
  end

  test "deleting resolves every report on the message, logs it and tells the reporters", ctx do
    c = ctx.community
    assert {:ok, first} = report_message(ctx, ctx.a)
    assert {:ok, _} = report_message(ctx, ctx.mod, %{"category" => "spam"})

    for u <- [ctx.a, ctx.mod],
        do: Phoenix.PubSub.subscribe(Nosilence.PubSub, Nosilence.Events.user_topic(u.id))

    assert {:error, :forbidden} =
             Reports.resolve(ctx.a, c.id, first.id, %{"resolution" => "deleted"})

    assert {:error, {:invalid, "resolution"}} =
             Reports.resolve(ctx.mod, c.id, first.id, %{"resolution" => "x"})

    assert {:ok, 2} = Reports.resolve(ctx.mod, c.id, first.id, %{"resolution" => "deleted"})
    cid = c.id

    assert_receive %Phoenix.Socket.Broadcast{
      event: "report_reviewed",
      payload: %{community_id: ^cid}
    }

    assert_receive %Phoenix.Socket.Broadcast{
      event: "reports_changed",
      payload: %{open: 0, new: false}
    }

    # The message is gone; the sealed copy stays with the closed reports.
    assert Repo.get(Nosilence.Messaging.Message, ctx.message.id) == nil
    assert {:ok, []} = Reports.list(ctx.mod, c.id)
    assert {:ok, closed} = Reports.list(ctx.mod, c.id, "closed")
    assert length(closed) == 2

    assert Enum.all?(
             closed,
             &(&1.resolution == "deleted" and &1.resolved_by == "Mod" and not &1.message.exists and
                 &1.message.ciphertext != nil)
           )

    assert {:ok,
            [
              %{action: "resolve_report", details: %{"resolution" => "deleted", "reports" => 2}}
              | _
            ]} =
             Moderation.list_log(ctx.owner, c.id)

    # Closed: it cannot be resolved again, and a new report is possible.
    assert {:error, :not_found} =
             Reports.resolve(ctx.mod, c.id, first.id, %{"resolution" => "dismissed"})
  end

  test "closing a member report leaves the reports on their messages open", ctx do
    c = ctx.community

    assert {:ok, report} =
             Reports.create(ctx.a, c.id, %{"user_id" => ctx.b.id, "category" => "spam"})

    assert {:ok, _} = report_message(ctx, ctx.mod)
    assert {:ok, 1} = Reports.resolve(ctx.owner, c.id, report.id, %{"resolution" => "dismissed"})
    assert {:ok, 1} = Reports.open_count(ctx.mod, c.id)
  end

  test "closed reports go after 90 days; the reporter's export lists theirs", ctx do
    assert {:ok, report} = report_message(ctx, ctx.a, %{"note" => "mean"})
    assert [%{category: "harassment", note: "mean", kind: "message"}] = Reports.made_by(ctx.a)
    assert %{reports: [_]} = Privacy.export(ctx.a)

    assert {:ok, 1} =
             Reports.resolve(ctx.mod, ctx.community.id, report.id, %{"resolution" => "dismissed"})

    old = DateTime.add(DateTime.utc_now(), -91 * 86_400)
    Repo.update_all(Report, set: [resolved_at: old])
    Retention.run()
    assert Repo.aggregate(Report, :count) == 0
  end

  test "reports are limited per person and community", ctx do
    others =
      for i <- 1..11 do
        u = confirmed_user_fixture(%{"display_name" => "U#{i}"})
        :ok = join_fixture(ctx.owner, ctx.community, u)
        u
      end

    results =
      for u <- others,
          do: Reports.create(ctx.a, ctx.community.id, %{"user_id" => u.id, "category" => "spam"})

    assert Enum.count(results, &match?({:ok, _}, &1)) == 10
    assert {:error, :rate_limited, :report, _} = List.last(results)

    # Another community keeps its own count.
    other = community_fixture(ctx.owner, "Elsewhere")
    for u <- [ctx.a, ctx.b], do: :ok = join_fixture(ctx.owner, other.community, u)

    assert {:ok, _} =
             Reports.create(ctx.a, other.community.id, %{
               "user_id" => ctx.b.id,
               "category" => "spam"
             })
  end
end
