# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Events do
  @moduledoc """
  Real-time events for the members of one community. The gateway
  (`NosilenceWeb.Gateway`) delivers them to connected clients.
  """

  def community_topic(community_id), do: "community:" <> community_id

  def user_topic(user_id), do: "user:" <> user_id

  @doc "An event for one user's own topic (friends, conversations; ADR 0015)."
  def to_user(user_id, event, payload),
    do: send_to(user_topic(user_id), event, payload)

  @doc "The user joined a community: their own topic starts following it."
  def memberships_changed(user_id), do: to_user(user_id, "memberships_changed", %{})

  def broadcast(community_id, event, payload),
    do: send_to(community_topic(community_id), event, payload)

  # Nobody hears of what may still be undone (ADR 0195).
  defp send_to(topic, event, payload) do
    Nosilence.Repo.after_commit(fn ->
      Phoenix.Channel.Server.broadcast(Nosilence.PubSub, topic, event, payload)
    end)
  end
end
