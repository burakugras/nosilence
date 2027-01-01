# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.AttachmentsTest do
  use Nosilence.DataCase, async: false

  import Nosilence.AccountsFixtures
  import Nosilence.CommunitiesFixtures

  alias Nosilence.{Attachments, Messaging, Social}
  alias Nosilence.Attachments.Attachment
  alias Nosilence.Storage.Memory

  setup do
    owner = confirmed_user_fixture()
    member = confirmed_user_fixture()
    fixture = community_fixture(owner)
    :ok = join_fixture(owner, fixture.community, member)
    Map.merge(fixture, %{owner: owner, member: member})
  end

  # As the app does: ask, then put the encrypted bytes in the store.
  defp upload(user, bytes) do
    {:ok, id, url} = Attachments.create_upload(user, bytes)
    assert url =~ "bytes=#{bytes}"
    Memory.put(Attachments.key(id), bytes)
    id
  end

  defp meta(id, extra \\ %{}),
    do:
      Map.merge(
        %{
          "id" => id,
          "name" => "foto.webp",
          "type" => "image/webp",
          "size" => 900,
          "key" => "k",
          "iv" => "i"
        },
        extra
      )

  test "a message carries its files; only the uploader's unsent ones, present in the store",
       ctx do
    ch = ctx.text_channel.id
    id = upload(ctx.member, 916)

    # Someone else's upload, or one not finished: refused.
    other = upload(ctx.owner, 100)

    assert {:error, _} =
             send_text(ctx.member, ch, "x", %{"attachments" => [meta(other)]})

    {:ok, missing, _} = Attachments.create_upload(ctx.member, 50)

    assert {:error, :upload_missing} =
             send_text(ctx.member, ch, "x", %{"attachments" => [meta(missing)]})

    # Encrypted messages keep only the ids (ADR 0030): names, types and keys
    # travel inside the ciphertext.
    {:ok, m} =
      send_text(ctx.member, ch, "sealed", %{
        "attachments" => [meta(id, %{"width" => 640, "evil" => 1})]
      })

    [file] = Messaging.to_payload(m).attachments
    assert Map.keys(file) |> Enum.sort() == ["id", "url"]
    assert file["url"] =~ "memory://download/a/#{id}"
    assert Repo.get!(Attachment, id).message_id == m.id

    # Used once: a second message cannot take it.
    assert {:error, _} =
             send_text(ctx.member, ch, "", %{"attachments" => [meta(id)]})

    # Deleting the message deletes the file's object; its row only counts for
    # the day (ADR 0208).
    :ok = Messaging.delete_message(ctx.member, m.id)
    assert %{message_id: nil, deleted_at: %DateTime{}} = Repo.get(Attachment, id)
    assert {:error, _} = send_text(ctx.member, ch, "", %{"attachments" => [meta(id)]})
    refute Memory.stored?(Attachments.key(id))
  end

  test "limits: size, files a message, quota, a day", ctx do
    assert {:error, :too_large} = Attachments.create_upload(ctx.member, 26 * 1024 * 1024)
    assert {:error, {:invalid, "bytes"}} = Attachments.create_upload(ctx.member, "big")

    ids = for _ <- 1..6, do: upload(ctx.member, 10)

    assert {:error, :too_many_files} =
             send_text(ctx.member, ctx.text_channel.id, "", %{
               "attachments" => Enum.map(ids, &meta/1)
             })

    # Stored files count against the 2 GB quota.
    {:ok, m} = send_text(ctx.owner, ctx.text_channel.id, "filler")

    Repo.insert!(%Attachment{
      uploader_id: ctx.owner.id,
      bytes: 2 * 1024 * 1024 * 1024 - 5,
      message_id: m.id,
      inserted_at: DateTime.add(DateTime.utc_now(), -2 * 86_400)
    })

    assert {:error, :quota_full} = Attachments.create_upload(ctx.owner, 10)
    assert Attachments.usage(ctx.owner).used >= 2 * 1024 * 1024 * 1024 - 5

    # 500 MB a day.
    Repo.insert!(%Attachment{uploader_id: ctx.member.id, bytes: 500 * 1024 * 1024 - 5})
    assert {:error, :daily_limit} = Attachments.create_upload(ctx.member, 10)
  end

  test "conversations carry files too; unsent uploads and orphans are cleaned up", ctx do
    for {u, name} <- [{ctx.owner, "owner.a"}, {ctx.member, "member.a"}],
        do: {:ok, _} = Social.set_username(u, name)

    {:ok, :requested} = Social.request_friend(ctx.owner, "member.a")
    :ok = Social.accept_friend(ctx.member, ctx.owner.id)
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)

    id = upload(ctx.owner, 30)
    {:ok, m} = send_dm(ctx.owner, c.id, "bak", %{"attachments" => [meta(id)]})
    assert [%{"id" => ^id}] = Social.to_payload(m).attachments

    # An upload never sent, an hour on: removed with its object.
    stale = upload(ctx.owner, 20)

    Repo.update_all(from(a in Attachment, where: a.id == ^stale),
      set: [inserted_at: DateTime.add(DateTime.utc_now(), -2 * 3600)]
    )

    assert Attachments.delete_unowned() == 1
    refute Memory.stored?(Attachments.key(stale))
    assert Repo.get(Attachment, id)
  end

  test "files the store does not delete, for it is away, are deleted later (ADR 0186)", ctx do
    ch = ctx.text_channel.id
    ids = for _ <- 1..3, do: upload(ctx.member, 100)
    keys = Enum.map(ids, &Attachments.key/1)
    {:ok, m} = send_text(ctx.member, ch, "x", %{"attachments" => Enum.map(ids, &meta/1)})
    Enum.each(keys, &Memory.stuck/1)

    assert :ok = Attachments.delete_for(:message, m.id)
    assert Enum.all?(keys, &Memory.stored?/1)
    # Still away: it says so, to be tried again soon.
    assert_raise RuntimeError, ~r/3 files/, &Nosilence.Storage.delete_leftovers/0

    [stuck | free] = keys
    for key <- free, do: Memory.stuck(key, false)
    # The one that stays holds the others up at most for a while.
    for _ <- 1..60 do
      try do
        Nosilence.Storage.delete_leftovers()
      rescue
        RuntimeError -> :ok
      end
    end

    refute Enum.any?(free, &Memory.stored?/1)
    assert Memory.stored?(stuck)
    Memory.stuck(stuck, false)
    # Gone at once, and forgotten when no upload link can put it back.
    assert Nosilence.Storage.delete_leftovers() == 0
    refute Memory.stored?(stuck)
    hour_ago = DateTime.add(DateTime.utc_now(), -3600)
    Repo.update_all("storage_leftovers", set: [inserted_at: hour_ago])
    assert Nosilence.Storage.delete_leftovers() == 3
    assert Nosilence.Storage.delete_leftovers() == 0
  end

  test "the messages with files, the newest first, threads included; members only", ctx do
    ch = ctx.text_channel.id
    stranger = confirmed_user_fixture()

    with_file = fn text, params ->
      files = %{"attachments" => [meta(upload(ctx.member, 100))]}
      {:ok, m} = send_text(ctx.member, ch, text, Map.merge(files, params))
      m
    end

    first = with_file.("one", %{})
    {:ok, _} = send_text(ctx.owner, ch, "only words")
    reply = with_file.("two", %{"thread" => first.id})
    last = with_file.("three", %{})

    assert {:ok, %{messages: found, has_more: false}} =
             Messaging.list_with_files(ctx.owner, ch)

    assert Enum.map(found, & &1.id) == [last.id, reply.id, first.id]
    assert [%{"url" => _}] = Messaging.to_payload(hd(found)).attachments

    # On from a place in the list, also when that message is gone.
    :ok = Messaging.delete_message(ctx.member, reply.id)

    assert {:ok, %{messages: [%{id: id}]}} =
             Messaging.list_with_files(ctx.owner, ch, %{"before" => "#{reply.seq}"})

    assert id == first.id
    assert {:error, :not_found} = Messaging.list_with_files(stranger, ch)

    for wrong <- ["x", "-1", "99999999999999999999", %{}],
        do:
          assert(
            {:error, {:invalid, "before"}} =
              Messaging.list_with_files(ctx.owner, ch, %{"before" => wrong})
          )
  end

  test "a conversation's messages with files, for its people", ctx do
    {:ok, c} = Social.open_direct(ctx.owner, ctx.member.id)

    {:ok, m} =
      send_dm(ctx.owner, c.id, "x", %{"attachments" => [meta(upload(ctx.owner, 100))]})

    {:ok, _} = send_dm(ctx.owner, c.id, "words")

    assert {:ok, %{messages: [%{id: id}], has_more: false}} =
             Social.list_with_files(ctx.member, c.id)

    assert id == m.id
    assert {:error, :not_found} = Social.list_with_files(confirmed_user_fixture(), c.id)
  end
end
