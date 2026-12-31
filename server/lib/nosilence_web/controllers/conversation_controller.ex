# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.ConversationController do
  @moduledoc "Direct and group conversations and their messages (ADR 0015)."
  use NosilenceWeb, :controller

  alias Nosilence.Social

  alias NosilenceWeb.SealedParams

  action_fallback NosilenceWeb.FallbackController

  def index(conn, _params),
    do: json(conn, %{conversations: Social.list_conversations(conn.assigns.current_user)})

  @doc "`user_id`: the direct conversation with them. `member_ids` (+ `name`): a new group."
  def create(conn, %{"user_id" => user_id}) do
    with {:ok, c} <- Social.open_direct(conn.assigns.current_user, user_id),
         do: json(conn, %{conversation: %{id: c.id}})
  end

  def create(conn, %{"member_ids" => ids} = params) do
    with {:ok, c} <- Social.create_group(conn.assigns.current_user, ids, params["name"], params),
         do: conn |> put_status(:created) |> json(%{conversation: %{id: c.id}})
  end

  def create(_conn, _params), do: {:error, {:invalid, "members"}}

  def rename(conn, %{"id" => id} = params) do
    with :ok <- Social.rename_group(conn.assigns.current_user, id, params["name"]),
         do: send_resp(conn, :no_content, "")
  end

  def add_members(conn, %{"id" => id} = params) do
    with :ok <- Social.add_members(conn.assigns.current_user, id, params["user_ids"]),
         do: send_resp(conn, :no_content, "")
  end

  def remove_member(conn, %{"id" => id, "user_id" => user_id}) do
    with :ok <- Social.remove_member(conn.assigns.current_user, id, user_id),
         do: send_resp(conn, :no_content, "")
  end

  def messages(conn, %{"id" => id} = params) do
    with {:ok, page} <-
           Social.list_messages(
             conn.assigns.current_user,
             id,
             Map.take(params, ["before", "after", "around"])
           ) do
      json(conn, %{
        messages:
          Enum.map(
            page.messages,
            &Social.to_payload(
              &1,
              Map.get(page.reactions, &1.id, []),
              Map.get(page.poll_votes, &1.id),
              conn.assigns.current_user.id
            )
          ),
        has_more: page.has_more,
        has_newer: page.has_newer,
        read: page.read
      })
    end
  end

  def send_message(conn, %{"id" => id} = params) do
    with {:ok, message} <-
           Social.send_message(
             conn.assigns.current_user,
             id,
             SealedParams.ciphertext(params),
             SealedParams.params(params)
           ),
         do: conn |> put_status(:created) |> json(%{message: Social.to_payload(message, [])})
  end

  def read(conn, %{"id" => id, "message_id" => message_id}) do
    with :ok <- Social.mark_read(conn.assigns.current_user, id, message_id),
         do: send_resp(conn, :no_content, "")
  end

  def update_message(conn, %{"message_id" => id} = params) do
    with {:ok, message} <-
           Social.edit_message(
             conn.assigns.current_user,
             id,
             SealedParams.ciphertext(params),
             SealedParams.params(params)
           ),
         do: json(conn, %{message: Social.to_payload(message)})
  end

  def history(conn, %{"message_id" => id}) do
    with {:ok, versions} <- Social.edit_history(conn.assigns.current_user, id),
         do: json(conn, %{versions: versions})
  end

  def delete_message(conn, %{"message_id" => id}) do
    with :ok <- Social.delete_message(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def add_reaction(conn, %{"message_id" => id, "emoji" => emoji}) do
    with :ok <- Social.react(conn.assigns.current_user, id, emoji, true),
         do: send_resp(conn, :no_content, "")
  end

  def remove_reaction(conn, %{"message_id" => id, "emoji" => emoji}) do
    with :ok <- Social.react(conn.assigns.current_user, id, emoji, false),
         do: send_resp(conn, :no_content, "")
  end

  def reactors(conn, %{"message_id" => id, "emoji" => emoji}) do
    with {:ok, reactors} <- Social.reactors(conn.assigns.current_user, id, emoji),
         do: json(conn, reactors)
  end

  def vote(conn, %{"message_id" => id} = params) do
    with :ok <- Social.vote(conn.assigns.current_user, id, params["choices"]),
         do: send_resp(conn, :no_content, "")
  end

  def end_poll(conn, %{"message_id" => id}) do
    with :ok <- Social.end_poll(conn.assigns.current_user, id),
         do: send_resp(conn, :no_content, "")
  end

  def poll_voters(conn, %{"message_id" => id, "option" => option}) do
    with {:ok, voters} <- Social.poll_voters(conn.assigns.current_user, id, option),
         do: json(conn, voters)
  end

  def pinned(conn, %{"id" => id}) do
    with {:ok, messages} <- Social.list_pinned(conn.assigns.current_user, id),
         do:
           json(conn, %{
             messages:
               Enum.map(messages, &Social.to_payload(&1, nil, nil, conn.assigns.current_user.id))
           })
  end

  def with_files(conn, %{"id" => id} = params) do
    user = conn.assigns.current_user

    with {:ok, page} <- Social.list_with_files(user, id, params),
         do:
           json(conn, %{
             messages: Enum.map(page.messages, &Social.to_payload(&1, nil, nil, user.id)),
             has_more: page.has_more
           })
  end

  def pin(conn, %{"message_id" => id}) do
    with :ok <- Social.pin(conn.assigns.current_user, id, true),
         do: send_resp(conn, :no_content, "")
  end

  def unpin(conn, %{"message_id" => id}) do
    with :ok <- Social.pin(conn.assigns.current_user, id, false),
         do: send_resp(conn, :no_content, "")
  end
end
