# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.InTurnTest do
  @moduledoc """
  Requests that really arrive together (ADR 0189). The other tests share one
  database connection, where nothing can overlap; here every request has its
  own, outside the sandbox, so what they make is deleted afterwards.
  """
  use ExUnit.Case, async: false

  import Ecto.Query
  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Ecto.Adapters.SQL.Sandbox
  alias Nosilence.{Accounts, AccountSecurity, Communities, Moderation, Repo, Social}
  alias Nosilence.{Messaging, MessagingFixtures, ScheduledEvents, ScheduledMessages, Webhooks}
  alias Nosilence.Communities.{Channel, Community, Membership, OwnershipTransfer, Succession}
  alias Nosilence.Social.Conversation

  @again 8

  defp real(fun), do: Sandbox.unboxed_run(Repo, fun)

  # Everyone starts at once; what each got, in order.
  defp together(funs) do
    funs
    |> Enum.map(fn fun ->
      Task.async(fn ->
        real(fn ->
          receive do: (:go -> fun.())
        end)
      end)
    end)
    |> tap(fn tasks -> for t <- tasks, do: send(t.pid, :go) end)
    |> Task.await_many(30_000)
  end

  defp count(query), do: Repo.aggregate(query, :count)

  setup do
    [a, b, c] = people = real(fn -> for _ <- 1..3, do: confirmed_user_fixture() end)
    ids = Enum.map(people, & &1.id)

    on_exit(fn ->
      real(fn ->
        mine = from m in Membership, where: m.user_id in ^ids, select: m.community_id
        Repo.delete_all(from x in Community, where: x.id in subquery(mine))
        members = Nosilence.Social.ConversationMember
        talks = from m in members, where: m.user_id in ^ids, select: m.conversation_id
        Repo.delete_all(from x in Conversation, where: x.id in subquery(talks))
        Repo.delete_all(from u in Accounts.User, where: u.id in ^ids)
      end)
    end)

    %{a: a, b: b, c: c}
  end

  defp club(owner, members) do
    real(fn ->
      fixture = community_fixture(owner, "Club")
      for m <- members, do: :ok = join_fixture(owner, fixture.community, m)
      fixture.community
    end)
  end

  test "two people asking each other become friends, once", %{a: a, b: b} do
    results =
      together([
        fn -> Social.request_friend(a, {:id, b.id}) end,
        fn -> Social.request_friend(b, {:id, a.id}) end
      ])

    assert Enum.sort(results) == [{:ok, :accepted}, {:ok, :requested}]
    assert real(fn -> Social.friends?(a.id, b.id) end)
  end

  test "a conversation opened twice at once is one", %{a: a, b: b} do
    real(fn ->
      {:ok, _} = Social.request_friend(a, {:id, b.id})
      :ok = Social.accept_friend(b, a.id)
    end)

    ids =
      for {:ok, c} <-
            together(for u <- [a, b, a, b], do: fn -> Social.open_direct(u, other(u, a, b)) end),
          do: c.id

    assert length(ids) == 4
    assert length(Enum.uniq(ids)) == 1
  end

  defp other(u, a, b), do: if(u.id == a.id, do: b.id, else: a.id)

  test "of many pins at once, only as many as there is room for (ADR 0212)", %{a: a} do
    {channel, ids} =
      real(fn ->
        channel = community_fixture(a, "Club").text_channel

        {channel,
         for(n <- 1..9, do: elem(MessagingFixtures.send_text(a, channel.id, "#{n}"), 1).id)}
      end)

    results = together(for id <- ids, do: fn -> Messaging.pin(a, id, true) end)
    assert Enum.count(results, &(&1 == :ok)) == Messaging.max_pins()
    {:ok, pinned} = real(fn -> Messaging.list_pinned(a, channel.id) end)
    assert length(pinned) == Messaging.max_pins()
  end

  test "slow mode takes one of many sent at once (ADR 0213)", %{a: a, b: b} do
    club = club(a, [b])

    channel =
      real(fn ->
        channel = Repo.get_by!(Channel, community_id: club.id, kind: "text")
        {:ok, channel} = Nosilence.AutoModeration.set_slow_mode(a, channel.id, 60)
        MessagingFixtures.channel_key(channel.id)
        channel
      end)

    results =
      together(
        for n <- 1..@again, do: fn -> MessagingFixtures.send_text(b, channel.id, "#{n}") end
      )

    assert Enum.count(results, &match?({:ok, _}, &1)) == 1
    assert Enum.count(results, &match?({:error, :slow_mode, _}, &1)) == @again - 1
  end

  test "what a community may have at most holds for many made at once (ADR 0213)", %{a: a} do
    club = club(a, [])
    limits = Application.fetch_env!(:nosilence, Communities)
    on_exit(fn -> Application.put_env(:nosilence, Communities, limits) end)

    small = [max_channels: 5, max_invites: 2, max_owned: 3]
    Application.put_env(:nosilence, Communities, Keyword.merge(limits, small))
    later = DateTime.utc_now() |> DateTime.add(3600) |> DateTime.to_iso8601()
    event = %{"title" => "E", "location" => "here", "starts_at" => later}
    channel = real(fn -> Repo.get_by!(Channel, community_id: club.id, kind: "text") end)

    real(fn ->
      row = %ScheduledEvents.Event{community_id: club.id, title: "E", location: "here"}
      at = DateTime.add(DateTime.utc_now(:second), 3600)
      for _ <- 2..ScheduledEvents.max_open(), do: Repo.insert!(%{row | starts_at: at})

      for n <- 2..Webhooks.max_per_channel(),
          do: {:ok, _, _} = Webhooks.create(a, channel.id, "#{n}")
    end)

    many = fn fun -> together(for n <- 1..@again, do: fn -> fun.("n#{n}") end) end
    many.(&Communities.create_channel(a, club.id, %{"name" => &1, "kind" => "text"}))
    many.(fn _ -> Communities.create_invite(a, club.id) end)
    many.(&Communities.create_community(a, %{"name" => &1}))
    many.(fn _ -> ScheduledEvents.create(a, club.id, event) end)
    many.(&Webhooks.create(a, channel.id, &1))

    {:ok, events} = real(fn -> ScheduledEvents.list(a, club.id) end)
    {:ok, invites} = real(fn -> Communities.list_invites(a, club.id) end)
    {:ok, hooks} = real(fn -> Webhooks.list(a, channel.id) end)

    assert real(fn -> count(from ch in Channel, where: ch.community_id == ^club.id) end) == 5
    assert length(invites) == 2
    assert length(real(fn -> Communities.owned_communities(a) end)) == 3
    assert length(events) == ScheduledEvents.max_open()
    assert length(hooks) == Webhooks.max_per_channel()
  end

  test "channels put in two orders at once end in one of them (ADR 0213)", %{a: a} do
    club = club(a, [])

    ids =
      real(fn ->
        for n <- 1..20,
            do: {:ok, _} = Communities.create_channel(a, club.id, %{"name" => "c#{n}"})

        Repo.all(from ch in Channel, where: ch.community_id == ^club.id, select: ch.id)
      end)

    orders = for _ <- 1..@again, do: Enum.shuffle(ids)
    results = together(for o <- orders, do: fn -> Communities.reorder_channels(a, club.id, o) end)
    assert Enum.uniq(results) == [:ok]

    {:ok, %{channels: channels}} = real(fn -> Communities.get_community(a, club.id) end)
    assert Enum.map(channels, & &1.id) in orders
  end

  test "kicking, leaving and banning at once takes them out once", %{a: a, b: b} do
    club = club(a, [b])

    results =
      together([
        fn -> Communities.remove_member(a, club.id, b.id) end,
        fn -> Communities.leave_community(b, club.id) end,
        fn -> Moderation.ban(a, club.id, b.id) end,
        fn -> Moderation.ban(a, club.id, b.id) end
      ])

    # Out once; one ban, who was already out or not (ADR 0213).
    out? = &(&1 == :ok or match?({:ok, _}, &1))
    [removed, left | bans] = Enum.map(results, out?)
    refute removed and left
    assert Enum.count(bans, & &1) <= 1
    assert removed or left or Enum.any?(bans)
    refute real(fn -> Repo.get_by(Membership, community_id: club.id, user_id: b.id) end)
  end

  test "someone banned is never in, however they hurry", %{a: a, b: b} do
    club = club(a, [b])
    {:ok, token, _} = real(fn -> Communities.create_invite(a, club.id) end)

    for _ <- 1..@again do
      join = fn -> Communities.accept_invite(b, token) end
      together([fn -> Moderation.ban(a, club.id, b.id) end, join, join])

      real(fn ->
        member? = Repo.exists?(from m in Membership, where: m.user_id == ^b.id)
        refute member? and Moderation.banned?(club.id, b.id)
        Moderation.unban(a, club.id, b.id)
        Communities.accept_invite(b, token)
      end)
    end
  end

  test "an invite's last use clicked twice lets the person in", %{a: a, b: b} do
    club = club(a, [])
    {:ok, token, _} = real(fn -> Communities.create_invite(a, club.id, %{"max_uses" => 1}) end)

    results = together(for _ <- 1..4, do: fn -> Communities.accept_invite(b, token) end)
    assert Enum.all?(results, &match?({:ok, _}, &1))
  end

  test "a community has one owner, whatever is asked at once", %{a: a, b: b, c: c} do
    club = club(a, [b, c])

    for _ <- 1..@again do
      real(fn -> Repo.update_all(transfers(club), set: [status: "declined"]) end)

      real(fn ->
        roles(club, "member")
        Repo.update_all(from(m in members(club), where: m.user_id == ^a.id), set: [role: "owner"])
      end)

      {:ok, t} = real(fn -> Succession.offer(a, club.id, [b.id, c.id]) end)

      [cancelled, accepted | _] =
        together([
          fn -> Succession.cancel(a, club.id) end,
          fn -> Succession.accept(b, t.id) end,
          fn -> Communities.leave_community(b, club.id) end
        ])

      owners = from m in members(club), where: m.role == "owner", select: m.user_id
      assert [owner] = real(fn -> Repo.all(owners) end)
      assert owner == if(accepted == :ok, do: b.id, else: a.id)
      # Withdrawn, or accepted: never both.
      refute cancelled == :ok and accepted == :ok

      real(fn ->
        Repo.insert_all(
          Membership,
          [
            %{
              id: Ecto.UUID.generate(),
              community_id: club.id,
              user_id: b.id,
              role: "member",
              inserted_at: DateTime.utc_now(:second),
              updated_at: DateTime.utc_now(:second)
            }
          ],
          on_conflict: :nothing
        )
      end)
    end
  end

  defp members(club), do: from(m in Membership, where: m.community_id == ^club.id)
  defp roles(club, role), do: Repo.update_all(members(club), set: [role: role])

  defp transfers(club),
    do: from(t in OwnershipTransfer, where: t.community_id == ^club.id)

  test "a sign-in with the old password does not outlive the new one", %{a: a} do
    attrs = fn n -> %{"password" => "another password #{n}", "key_salt" => key_salt()} end

    for n <- 1..@again do
      a = real(fn -> Repo.get!(Accounts.User, a.id) end)

      together([
        fn ->
          case Accounts.authenticate(a.email, password(n - 1)) do
            {:ok, user} -> signed_in(user)
            refused -> refused
          end
        end,
        fn -> signed_in(a) end,
        fn -> AccountSecurity.change_password(a, password(n - 1), attrs.(n), nil_id()) end
      ])

      sessions =
        from t in Accounts.UserToken, where: t.user_id == ^a.id and t.context == "session"

      assert real(fn -> count(sessions) end) == 0
    end
  end

  defp password(0), do: valid_password()
  defp password(n), do: "another password #{n}"
  defp nil_id, do: Ecto.UUID.generate()

  defp signed_in(user) do
    Accounts.create_session(user)
  rescue
    Accounts.PasswordChanged -> :refused
  end

  test "a scheduled message that goes while it is changed is gone, not an error", %{a: a} do
    club(a, [])

    for _ <- 1..@again do
      entry =
        real(fn ->
          [%{community: %{id: id}}] = Communities.list_communities(a)
          ch = Repo.one!(from c in Channel, where: c.community_id == ^id and c.kind == "text")
          key = Nosilence.MessagingFixtures.channel_key(ch.id)
          at = DateTime.utc_now() |> DateTime.add(3600) |> DateTime.to_iso8601()
          where = %{"channel_id" => ch.id, "key_version" => key, "send_at" => at}
          {:ok, entry} = ScheduledMessages.schedule(a, "hello", where)
          entry
        end)

      at = DateTime.utc_now() |> DateTime.add(7200) |> DateTime.to_iso8601()

      [sent, changed] =
        together([
          fn -> ScheduledMessages.send_now(a, entry.id) end,
          fn -> ScheduledMessages.update(a, entry.id, nil, %{"send_at" => at}) end
        ])

      # Whichever came first: it went, or it was being changed and waits.
      assert sent in [:ok, {:error, :not_found}] or match?({:error, _, _}, sent)
      assert match?({:ok, _}, changed) or changed == {:error, :not_found}
      real(fn -> Repo.delete_all(from s in ScheduledMessages.Entry, where: s.id == ^entry.id) end)
    end
  end

  test "a reset link works once", %{a: a} do
    {token, row} = Accounts.UserToken.build(a, "reset_password", a.email)
    real(fn -> Repo.insert!(row) end)

    results =
      together(
        for n <- 1..4 do
          fn ->
            Accounts.reset_password(token, %{"password" => password(n), "key_salt" => key_salt()})
          end
        end
      )

    assert Enum.count(results, &match?({:ok, _}, &1)) == 1
    assert Enum.count(results, &(&1 == {:error, :invalid_token})) == 3
  end

  test "the last two leaving a group at once leave nothing behind", %{a: a, b: b, c: c} do
    group =
      real(fn ->
        for u <- [b, c] do
          {:ok, _} = Social.request_friend(a, {:id, u.id})
          :ok = Social.accept_friend(u, a.id)
        end

        {:ok, group} = Social.create_group(a, [b.id, c.id])
        group
      end)

    results = together(for u <- [a, b, c], do: fn -> Social.remove_member(u, group.id, u.id) end)
    assert results == [:ok, :ok, :ok]
    refute real(fn -> Repo.get(Conversation, group.id) end)
  end
end
