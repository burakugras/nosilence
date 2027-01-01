# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.InTheWayTest do
  @moduledoc "One person's things do not stand in another's way, and an answer is whole (ADR 0208)."
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures
  import Nosilence.MessagingFixtures

  alias Nosilence.{
    AccountSecurity,
    Accounts,
    Attachments,
    AutoModeration,
    Communities,
    Identity,
    Messaging,
    Moderation,
    Privacy,
    Reminders,
    Saved,
    ScheduledMessages,
    Search,
    Storage
  }

  alias Nosilence.Accounts.TOTP
  alias Nosilence.Attachments.Attachment
  alias Nosilence.Communities.Succession
  alias Nosilence.ScheduledMessages.Entry
  alias Nosilence.Storage.Memory

  setup do
    owner = confirmed_user_fixture(%{"display_name" => "Owner"})
    member = confirmed_user_fixture(%{"display_name" => "Member"})
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member, ch: fixture.text_channel.id})
  end

  defp later(seconds), do: DateTime.add(DateTime.utc_now(), seconds)

  defp schedule(user, channel_id, text) do
    {:ok, entry} =
      ScheduledMessages.schedule(user, text, %{
        "channel_id" => channel_id,
        "key_version" => channel_key(channel_id),
        "send_at" => DateTime.to_iso8601(later(3600))
      })

    entry
  end

  describe "scheduled messages" do
    test "those a slow channel holds back do not keep the others from going", ctx do
      {:ok, _} = AutoModeration.set_slow_mode(ctx.owner, ctx.ch, 3600)
      {:ok, _} = send_text(ctx.member, ctx.ch, "one an hour")
      waiting = schedule(ctx.member, ctx.ch, "held back")

      # As many as the worker takes at a time, and due before the other.
      row = Map.take(waiting, Entry.__schema__(:fields))
      now = DateTime.utc_now()

      rows =
        for _ <- 1..205,
            do: %{row | id: Ecto.UUID.generate(), client_id: nil, send_at: DateTime.add(now, -60)}

      Repo.insert_all(Entry, rows)
      mine = schedule(ctx.owner, ctx.ch, "on time")
      Repo.update_all(from(s in Entry, where: s.id == ^mine.id), set: [send_at: now])

      ScheduledMessages.tick()
      ScheduledMessages.tick()
      refute Repo.get(Entry, mine.id)

      # Not asked again before the channel lets them, and still there.
      assert ScheduledMessages.tick() == 0
      assert Repo.aggregate(Entry, :count) == 206
    end
  end

  describe "files" do
    defp upload(user, bytes) do
      {:ok, id, _url} = Attachments.create_upload(user, bytes)
      Memory.put(Attachments.key(id), bytes)
      id
    end

    defp sent_and_deleted(ctx, bytes) do
      id = upload(ctx.member, bytes)
      file = %{"id" => id}
      {:ok, m} = send_text(ctx.member, ctx.ch, "x", %{"attachments" => [file]})
      :ok = Messaging.delete_message(ctx.member, m.id)
      refute Memory.stored?(Attachments.key(id))
      id
    end

    test "deleting them does not give the day's uploads back, only the room", ctx do
      sent_and_deleted(ctx, 1000)
      assert Attachments.used(ctx.member, :day) == 1000
      assert Attachments.used(ctx.member, :all) == 0
    end

    test "one put back through its upload link after it was deleted goes too", ctx do
      id = sent_and_deleted(ctx, 1000)
      # The link still works for a few minutes, and the store takes the file.
      Memory.put(Attachments.key(id), 1000)
      long_ago()
      Nosilence.Retention.run()
      refute Memory.stored?(Attachments.key(id))
      # Nothing is remembered of it for longer.
      refute Repo.get(Attachment, id)
      assert Repo.aggregate("storage_leftovers", :count) == 0
    end

    defp long_ago do
      then = later(-2 * 86_400)
      Repo.update_all(Attachment, set: [inserted_at: then])
      Repo.update_all("storage_leftovers", set: [inserted_at: then])
    end

    test "nor does any other file, such as a community's picture", _ctx do
      key = "e/#{Ecto.UUID.generate()}"
      Memory.put(key, 10)
      Storage.delete(key)
      Memory.put(key, 10)
      long_ago()
      Storage.delete_leftovers()
      refute Memory.stored?(key)
    end
  end

  test "two-step verification is turned on once: the codes shown are the codes kept" do
    user = confirmed_user_fixture()
    %{secret: text, setup: setup} = AccountSecurity.begin_setup(user)
    code = TOTP.code(Base.decode32!(text, padding: false), TOTP.step())

    # Pressed twice: both requests read the account before either changed it.
    assert {:ok, _, [first | _]} = AccountSecurity.enable(user, setup, code)
    assert {:error, :already_enabled} = AccountSecurity.enable(user, setup, code)
    assert {:ok, _} = AccountSecurity.check_code(Accounts.get_user(user.id), first)
  end

  test "whoever takes a community over can run it, though they were timed out", ctx do
    {:ok, _} = Moderation.timeout(ctx.owner, ctx.community.id, ctx.member.id, 7 * 86_400)
    {:ok, offer} = Succession.offer(ctx.owner, ctx.community.id, [ctx.member.id])
    :ok = Succession.accept(ctx.member, offer.id)

    assert {:ok, %{role: "owner"}} =
             Communities.authorize(ctx.member, ctx.community.id, :manage_roles)
  end

  test "in:# finds a channel by its name in every alphabet", ctx do
    for name <- ["общий", "café", "Ёлка", "ñandú"] do
      {:ok, ch} =
        Communities.create_channel(ctx.owner, ctx.community.id, %{
          "name" => name,
          "kind" => "text"
        })

      {:ok, m} = send_text(ctx.owner, ch.id, "in " <> name)

      # As typed, and with its marks written apart (as some keyboards do).
      for typed <- [name, String.normalize(name, :nfd), String.upcase(name)] do
        assert {:ok, %{messages: [%{id: id}]}} =
                 Search.in_community(ctx.owner, ctx.community.id, "in:#" <> typed, nil)

        assert id == m.id
      end
    end

    assert {:ok, %{messages: []}} =
             Search.in_community(ctx.owner, ctx.community.id, "in:#nowhere", nil)
  end

  test "the download of one's data has what one scheduled, set and chose", ctx do
    {:ok, m} = send_text(ctx.owner, ctx.ch, "remember this")
    schedule(ctx.member, ctx.ch, "later")
    :ok = Reminders.set(ctx.member, "channel", m.id, DateTime.to_iso8601(later(3600)))

    :ok =
      Nosilence.NotificationSettings.put(ctx.member, "channel", ctx.ch, %{"level" => "none"})

    id = m.id
    ch = ctx.ch
    export = Privacy.export(ctx.member)
    assert [%{channel_id: ^ch}] = export.scheduled_messages
    assert [%{kind: "channel", id: ^id}] = export.reminders
    assert [%{type: "channel", id: ^ch, level: "none"}] = export.notification_settings
  end

  test "verifying someone who is not there is refused, not an error", ctx do
    {public, secret} = :crypto.generate_key(:eddsa, :ed25519)
    :ok = Identity.put(ctx.member, public)
    gone = Ecto.UUID.generate()
    message = Identity.verification_message(ctx.member.id, gone, public)
    signature = :crypto.sign(:eddsa, :none, message, [secret, :ed25519])
    assert {:error, {:invalid, _}} = Identity.verify(ctx.member, gone, public, signature)
  end

  test "limits hold for requests that arrive together", ctx do
    {:ok, m} = send_text(ctx.owner, ctx.ch, "popular")
    at = DateTime.utc_now()
    user_id = ctx.member.id

    others =
      for i <- 1..5 do
        {:ok, other} = send_text(ctx.owner, ctx.ch, "m#{i}")
        other.id
      end

    bare = fn fields -> Map.merge(%{id: Ecto.UUID.generate(), user_id: user_id}, fields) end

    fill = fn schema, count, extra ->
      ids =
        for i <- 1..count do
          %{id: id} =
            Repo.insert!(%Messaging.Message{
              channel_id: ctx.ch,
              author_id: ctx.owner.id,
              content: "f",
              key_version: 1,
              seq: 10_000 + i
            })

          id
        end

      Repo.insert_all(schema, Enum.map(ids, &bare.(Map.merge(%{message_id: &1}, extra))))
      Repo.delete_all(from s in schema, where: s.message_id == ^hd(ids))
    end

    together = fn fun ->
      others |> Enum.map(&Task.async(fn -> fun.(&1) end)) |> Task.await_many()
    end

    fill.(Saved.Entry, Saved.max(), %{inserted_at: at})
    assert Enum.count(together.(&Saved.set(ctx.member, "channel", &1, true)), &(&1 == :ok)) == 1

    Repo.delete_all(Saved.Entry)
    Repo.delete_all(from x in Messaging.Message, where: x.content == ^"f")
    soon = later(3600)
    fill.(Reminders.Entry, Reminders.max_pending(), %{inserted_at: at, remind_at: soon})
    text = DateTime.to_iso8601(soon)
    done = together.(&Reminders.set(ctx.member, "channel", &1, text))
    assert Enum.count(done, &(&1 == :ok)) == 1
    assert m.id
  end
end
