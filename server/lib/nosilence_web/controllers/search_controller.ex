# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.SearchController do
  @moduledoc "Message search (ADR 0025, 0030). The query (`q`, `tokens`) is never logged."
  use NosilenceWeb, :controller

  alias Nosilence.{Messaging, Search, Social}

  action_fallback NosilenceWeb.FallbackController

  def community(conn, %{"id" => id} = params) do
    with {:ok, page} <-
           Search.in_community(
             conn.assigns.current_user,
             id,
             params["q"],
             params["tokens"],
             params["before"]
           ) do
      json(conn, %{
        results:
          Enum.map(page.messages, fn m ->
            Map.put(Messaging.to_payload(m), :channel, %{
              id: m.channel.id,
              name: m.channel.name,
              kind: m.channel.kind
            })
          end),
        has_more: page.has_more,
        next: page.next
      })
    end
  end

  def conversations(conn, params) do
    with {:ok, page} <-
           Search.in_conversations(
             conn.assigns.current_user,
             params["q"],
             params["tokens"],
             params["before"]
           ) do
      json(conn, %{
        results: Enum.map(page.messages, &Social.to_payload/1),
        has_more: page.has_more,
        next: page.next
      })
    end
  end
end
