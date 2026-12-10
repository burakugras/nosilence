# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.RateLimited do
  @moduledoc "Applies `Nosilence.RateLimit` rules in controllers and answers 429."
  import Plug.Conn
  import Phoenix.Controller, only: [json: 2]

  @doc "The client's IP address as a string (a key for per-IP limits)."
  def ip(conn), do: conn.remote_ip |> :inet.ntoa() |> to_string()

  @doc "`:ok` if every `{rule, key}` allows one more hit, or the 429 response."
  def check(conn, rules) do
    Enum.reduce_while(rules, :ok, fn {rule, key}, :ok ->
      case Nosilence.RateLimit.hit(rule, key) do
        :ok -> {:cont, :ok}
        {:error, :rate_limited, ms} -> {:halt, {:halted, too_many(conn, ms, rule)}}
      end
    end)
  end

  def too_many(conn, retry_after_ms, rule) do
    seconds = max(div(retry_after_ms + 999, 1000), 1)

    conn
    |> put_resp_header("retry-after", Integer.to_string(seconds))
    |> put_status(:too_many_requests)
    |> json(%{error: "#{what(rule)} Try again in #{wait(seconds)}."})
  end

  defp what(:message), do: "You are sending messages too fast."
  defp what(:reaction), do: "You are reacting too fast."
  defp what(:profile), do: "You are changing your profile too often."
  defp what(:search), do: "You are searching too fast."
  defp what(:upload), do: "You are uploading too fast."
  defp what(:link_preview), do: "Too many link previews; try again soon."
  defp what(rule) when rule in [:sign_in_email, :sign_in_ip], do: "Too many sign-in attempts."
  defp what(:two_factor), do: "Too many codes tried."
  defp what(_rule), do: "Too many requests."

  defp wait(seconds) when seconds < 60, do: plural(seconds, "second")
  defp wait(seconds), do: plural(div(seconds + 59, 60), "minute")

  defp plural(1, unit), do: "1 #{unit}"
  defp plural(n, unit), do: "#{n} #{unit}s"
end
