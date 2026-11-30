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
             Messaging.send_message(ctx.member, ch, "x", %{"attachments" => [meta(other)]})

    {:ok, missing, _} = Attachments.create_upload(ctx.member, 50)

    assert {:error, :upload_missing} =
             Messaging.send_message(ctx.member, ch, "x", %{"attachments" => [meta(missing)]})

    # A message may be only files.
    {:ok, m} =
      Messaging.send_message(ctx.member, ch, "", %{
        "attachments" => [meta(id, %{"width" => 640, "evil" => 1})]
      })

    assert m.content == ""
    [file] = Messaging.to_payload(m).attachments
    assert file["name"] == "foto.webp" and file["width"] == 640 and not Map.has_key?(file, "evil")
    assert file["url"] =~ "memory://download/a/#{id}"
    assert Repo.get!(Attachment, id).message_id == m.id

    # Used once: a second message cannot take it.
    assert {:error, _} =
             Messaging.send_message(ctx.member, ch, "", %{"attachments" => [meta(id)]})

    # Deleting the message deletes the file and its object.
    :ok = Messaging.delete_message(ctx.member, m.id)
    refute Repo.get(Attachment, id)
    refute Memory.stored?(Attachments.key(id))
  end

  test "limits: size, files a message, quota, a day", ctx do
    assert {:error, :too_large} = Attachments.create_upload(ctx.member, 26 * 1024 * 1024)
    assert {:error, {:invalid, "bytes"}} = Attachments.create_upload(ctx.member, "big")

    ids = for _ <- 1..6, do: upload(ctx.member, 10)

    assert {:error, :too_many_files} =
             Messaging.send_message(ctx.member, ctx.text_channel.id, "", %{
               "attachments" => Enum.map(ids, &meta/1)
             })

    # Stored files count against the 2 GB quota.
    {:ok, m} = Messaging.send_message(ctx.owner, ctx.text_channel.id, "filler")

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
    {:ok, m} = Social.send_message(ctx.owner, c.id, "bak", %{"attachments" => [meta(id)]})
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
end
