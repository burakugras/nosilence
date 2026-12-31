# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.RateLimited do
  @moduledoc "Applies `Nosilence.RateLimit` rules in controllers and answers 429."
  use Gettext, backend: NosilenceWeb.Gettext
  import Plug.Conn
  import Phoenix.Controller, only: [json: 2]

  @doc "The client's IP address as a string (a key for per-IP limits)."
  def ip(conn), do: conn.remote_ip |> :inet.ntoa() |> to_string()

  @doc """
  A function plug: halts with 429 when `rule` is used up for the client's
  address. `plug :per_ip, :token_ip when action in [...]`.
  """
  def per_ip(conn, rule) do
    case check(conn, [{rule, ip(conn)}]) do
      :ok -> conn
      {:halted, conn} -> halt(conn)
    end
  end

  @doc "The same for the signed-in user: `plug :per_user, :data_export when action in [...]`."
  def per_user(conn, rule) do
    case check(conn, [{rule, conn.assigns.current_user.id}]) do
      :ok -> conn
      {:halted, conn} -> halt(conn)
    end
  end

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
    |> json(%{
      error: gettext("%{reason} Try again in %{wait}.", reason: what(rule), wait: wait(seconds)),
      reason: what(rule)
    })
  end

  defp what(:message), do: gettext("You are sending messages too fast.")
  defp what(:reaction), do: gettext("You are reacting too fast.")
  defp what(:profile), do: gettext("You are changing your profile too often.")
  defp what(:search), do: gettext("You are searching too fast.")
  defp what(:upload), do: gettext("You are uploading too fast.")
  defp what(:link_preview), do: gettext("Too many link previews; try again soon.")

  defp what(rule) when rule in [:sign_in_email, :sign_in_ip],
    do: gettext("Too many sign-in attempts.")

  defp what(:two_factor), do: gettext("Too many codes tried.")
  defp what(_rule), do: gettext("Too many requests.")

  defp wait(seconds) when seconds < 60, do: ngettext("1 second", "%{count} seconds", seconds)

  defp wait(seconds) do
    minutes = div(seconds + 59, 60)
    ngettext("1 minute", "%{count} minutes", minutes)
  end
end
