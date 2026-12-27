# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.MessageController do
  use NosilenceWeb, :controller

  alias Nosilence.Messaging

  alias NosilenceWeb.SealedParams

  action_fallback NosilenceWeb.FallbackController

  def index(conn, %{"channel_id" => channel_id} = params) do
    with {:ok, page} <-
           Messaging.list_messages(
             conn.assigns.current_user,
             channel_id,
             Map.take(params, ["before", "after", "around", "thread"])
           ) do
      shown =
        &Messaging.to_payload(
          &1,
          Map.get(page.reactions, &1.id, []),
          Map.get(page.poll_votes, &1.id)
        )

      json(conn, %{
        messages: Enum.map(page.messages, shown),
        has_more: page.has_more,
        has_newer: page.has_newer,
        read: page.read,
        threads_unread: page[:threads_unread],
        root: page[:root] && shown.(page.root)
      })
    end
  end

  def threads(conn, %{"channel_id" => channel_id}) do
    with {:ok, roots} <- Messaging.list_threads(conn.assigns.current_user, channel_id),
         do: json(conn, %{threads: Enum.map(roots, &Messaging.to_payload/1)})
  end

  def thread_read(conn, %{"channel_id" => c, "thread_id" => t, "message_id" => m}) do
    with :ok <- Messaging.mark_thread_read(conn.assigns.current_user, c, t, m),
         do: send_resp(conn, :no_content, "")
  end

  def follow_thread(conn, %{"channel_id" => c, "thread_id" => t}) do
    follow? = conn.method == "PUT"

    with :ok <- Messaging.follow_thread(conn.assigns.current_user, c, t, follow?),
         do: send_resp(conn, :no_content, "")
  end

  def create(conn, %{"channel_id" => channel_id} = params) do
    with {:ok, message} <-
           Messaging.send_message(
             conn.assigns.current_user,
             channel_id,
             SealedParams.ciphertext(params),
             SealedParams.params(params)
           ) do
      conn |> put_status(:created) |> json(%{message: Messaging.to_payload(message, [])})
    end
  end

  def history(conn, %{"id" => id}) do
    with {:ok, versions} <- Messaging.edit_history(conn.assigns.current_user, id),
         do: json(conn, %{versions: versions})
  end

  def update(conn, %{"id" => id} = params) do
    with {:ok, message} <-
           Messaging.edit_message(
             conn.assigns.current_user,
             id,
             SealedParams.ciphertext(params),
             SealedParams.params(params)
           ),
         do: json(conn, %{message: Messaging.to_payload(message)})
  end

  def read(conn, %{"channel_id" => channel_id, "message_id" => message_id}) do
    with :ok <- Messaging.mark_read(conn.assigns.current_user, channel_id, message_id),
         do: send_resp(conn, :no_content, "")
  end

  def delete(conn, %{"id" => id}) do
    with :ok <- Messaging.delete_message(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def add_reaction(conn, %{"id" => id, "emoji" => emoji}) do
    with :ok <- Messaging.react(conn.assigns.current_user, id, emoji, true),
         do: send_resp(conn, :no_content, "")
  end

  def remove_reaction(conn, %{"id" => id, "emoji" => emoji}) do
    with :ok <- Messaging.react(conn.assigns.current_user, id, emoji, false),
         do: send_resp(conn, :no_content, "")
  end

  def reactors(conn, %{"id" => id, "emoji" => emoji}) do
    with {:ok, reactors} <- Messaging.reactors(conn.assigns.current_user, id, emoji),
         do: json(conn, reactors)
  end

  def vote(conn, %{"id" => id} = params) do
    with :ok <- Messaging.vote(conn.assigns.current_user, id, params["choices"]),
         do: send_resp(conn, :no_content, "")
  end

  def end_poll(conn, %{"id" => id}) do
    with :ok <- Messaging.end_poll(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def poll_voters(conn, %{"id" => id, "option" => option}) do
    with {:ok, voters} <- Messaging.poll_voters(conn.assigns.current_user, id, option),
         do: json(conn, voters)
  end

  def pinned(conn, %{"channel_id" => channel_id}) do
    with {:ok, messages} <- Messaging.list_pinned(conn.assigns.current_user, channel_id),
         do: json(conn, %{messages: Enum.map(messages, &Messaging.to_payload/1)})
  end

  def with_files(conn, %{"channel_id" => channel_id} = params) do
    with {:ok, page} <-
           Messaging.list_with_files(conn.assigns.current_user, channel_id, params),
         do:
           json(conn, %{
             messages: Enum.map(page.messages, &Messaging.to_payload/1),
             has_more: page.has_more
           })
  end

  def pin(conn, %{"id" => id}) do
    with :ok <- Messaging.pin(conn.assigns.current_user, id, true),
         do: send_resp(conn, :no_content, "")
  end

  def unpin(conn, %{"id" => id}) do
    with :ok <- Messaging.pin(conn.assigns.current_user, id, false),
         do: send_resp(conn, :no_content, "")
  end
end
