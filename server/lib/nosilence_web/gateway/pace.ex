# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Gateway.Pace do
  @moduledoc """
  How much one connection may ask of the server and of the others (ADR 0191).

  `take/3` is a bucket of turns: `burst` at once, then `per_second`. With it a
  connection has a budget of messages (`Gateway.Socket`), and `presence/2`
  passes a user's changes of presence on: each goes to everyone in their
  communities, so past the burst only the latest goes, when its turn comes.

  Limits are configuration (`config :nosilence, NosilenceWeb.Gateway.Pace`).
  """
  import Phoenix.Socket, only: [assign: 2, assign: 3]

  @doc "One turn: `{:ok, bucket}`, or `{:wait, ms, bucket}`. A new bucket is nil."
  def take(bucket, rule, now \\ System.monotonic_time(:millisecond)) do
    burst = Keyword.fetch!(rule, :burst)
    per_second = Keyword.fetch!(rule, :per_second)
    {left, at} = bucket || {burst, now}
    left = min(burst, left + (now - at) * per_second / 1000)

    if left >= 1,
      do: {:ok, {left - 1, now}},
      else: {:wait, ceil((1 - left) * 1000 / per_second), {left, now}}
  end

  def rule(name), do: :nosilence |> Application.fetch_env!(__MODULE__) |> Keyword.fetch!(name)

  @doc """
  Runs `show` on the socket now, or once its turn comes: the channel then gets
  `:presence_turn`, and calls `presence_turn/2`.
  """
  def presence(%{assigns: %{presence_waits: true}} = socket, _show), do: socket

  def presence(socket, show) do
    case take(socket.assigns[:presence_bucket], rule(:presence)) do
      {:ok, bucket} ->
        socket |> assign(:presence_bucket, bucket) |> show.()

      {:wait, ms, bucket} ->
        Process.send_after(self(), :presence_turn, ms)
        assign(socket, presence_bucket: bucket, presence_waits: true)
    end
  end

  def presence_turn(socket, show),
    do: socket |> assign(:presence_waits, false) |> presence(show)
end
