# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.SentOnceTest do
  @moduledoc "What asks again after a lost answer, and what answers give away (ADR 0196)."
  use NosilenceWeb.ConnCase, async: false

  import NosilenceWeb.World
  import Nosilence.AccountsFixtures
  import Nosilence.MessagingFixtures
  import Swoosh.TestAssertions

  alias Nosilence.Accounts.User
  alias Nosilence.{Events, Repo}
  alias Nosilence.Messaging.Message
  alias Nosilence.Social.ConversationMessage

  describe "a message sent again with its number" do
    setup do
      without_limits()
      small()
    end

    test "in a channel is there once, told once, and answered the same", ctx do
      %{owner: owner, world: w} = ctx
      Phoenix.PubSub.subscribe(Nosilence.PubSub, Events.community_topic(w.community.id))
      id = Ecto.UUID.generate()

      send = fn ->
        authed(owner)
        |> post(
          "/api/channels/#{w.channel}/messages",
          sealed_body(w.channel, "once", %{client_id: id, reply_to: w.root})
        )
        |> ok!()
      end

      before = Repo.aggregate(Message, :count)
      first = send.()["message"]
      assert send.()["message"] == first
      assert Repo.aggregate(Message, :count) == before + 1
      assert_received %Phoenix.Socket.Broadcast{event: "message_created", payload: payload}
      refute_received %Phoenix.Socket.Broadcast{event: "message_created"}
      # The number is the author's app's own.
      refute inspect(payload) =~ id
      refute inspect(first) =~ id
    end

    test "in a conversation too", %{owner: owner, world: w} do
      id = Ecto.UUID.generate()
      {:ok, m} = send_dm(owner, w.conversation, "once", %{"client_id" => id})
      before = Repo.aggregate(ConversationMessage, :count)
      {:ok, again} = send_dm(owner, w.conversation, "once", %{"client_id" => id})
      assert again.id == m.id
      assert Repo.aggregate(ConversationMessage, :count) == before
    end

    test "the number is one author's, and one place's", %{owner: owner, world: w} do
      id = Ecto.UUID.generate()
      first = Repo.get!(User, w.first)
      {:ok, mine} = send_text(owner, w.channel, "mine", %{"client_id" => id})
      {:ok, theirs} = send_text(first, w.channel, "theirs", %{"client_id" => id})
      assert mine.id != theirs.id

      {:ok, %{id: other}} =
        Nosilence.Communities.create_channel(owner, w.community.id, %{
          "name" => "other",
          "kind" => "text"
        })

      assert {:error, {:invalid, "client_id"}} =
               send_text(owner, other, "elsewhere", %{"client_id" => id})

      assert {:error, {:invalid, "client_id"}} =
               send_text(owner, w.channel, "no number", %{"client_id" => "x"})
    end
  end

  describe "an address that has an account" do
    defp sign_up(email, more \\ %{}) do
      build_conn()
      |> put_req_header("content-type", "application/json")
      |> post("/api/accounts", valid_attrs(Map.put(more, "email", email)))
    end

    setup do
      without_limits()
      :ok
    end

    test "is told to its owner only" do
      user = confirmed_user_fixture()
      flush_emails()
      new = sign_up(unique_email())
      flush_emails()
      known = sign_up(String.upcase(user.email))

      assert {known.status, known.resp_body} == {new.status, new.resp_body}

      assert_email_sent(fn email ->
        assert email.subject == "You already have a Nosilence account"
        assert [{_, to}] = email.to
        assert to == user.email
        assert email.text_body =~ "/reset-password"
      end)

      # Nor with something else wrong in the form.
      young = %{"age_confirmed" => false}

      assert sign_up(user.email, young).resp_body ==
               sign_up(unique_email(), young).resp_body
    end

    test "that was never confirmed becomes its owner's by the link" do
      squatted = user_fixture()
      flush_emails()
      sign_up(squatted.email)

      assert_email_sent(fn email ->
        [_, token] = Regex.run(~r/token=([^\s]+)/, email.text_body)

        {:ok, _} =
          Nosilence.Accounts.reset_password(URI.decode_www_form(token), %{
            "password" => "the owner's own key",
            "key_salt" => key_salt()
          })
      end)

      assert {:error, :invalid_credentials} =
               Nosilence.Accounts.authenticate(squatted.email, valid_password())

      assert {:ok, _} = Nosilence.Accounts.authenticate(squatted.email, "the owner's own key")
    end

    defp flush_emails do
      receive do
        {:email, _} -> flush_emails()
      after
        0 -> :ok
      end
    end
  end

  test "a log never says who a user is" do
    user = confirmed_user_fixture()
    refute inspect(user) =~ user.email
    refute inspect(user) =~ user.display_name
    assert inspect(user) =~ user.id
  end

  test "words with many characters to an emoji are kept" do
    user = confirmed_user_fixture()
    family = "👨‍👩‍👧‍👦"

    authed(user)
    |> put("/api/me/status", %{status: "online", text: String.duplicate(family, 60)})
    |> ok!()

    authed(user) |> put("/api/me/bio", %{bio: String.duplicate(family, 100)}) |> ok!()

    tower = "a" <> String.duplicate("\u0301", 300)

    for name <- [tower, "\u3164"],
        do:
          assert(
            (authed(user) |> put("/api/me/display_name", %{display_name: name})).status == 422
          )
  end
end
