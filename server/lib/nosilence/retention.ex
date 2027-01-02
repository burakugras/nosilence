# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Retention do
  @moduledoc """
  Deletes data we no longer need, once at start-up and then every day
  (ADR 0009): expired sessions and email or sign-in codes, invites that ended
  more than `stale_invite_days` ago, traffic records past their retention
  period, and moderation log lines and closed reports older than 90 days (ADR 0034, 0053), and
  when people last wrote in a slow channel (ADR 0213), and reminders the inbox no
  longer shows (ADR 0214). Each step is idempotent, so running it twice or late is harmless.
  """
  use GenServer
  require Logger

  # A step that failed is tried again this soon, not a day later.
  @again_ms 10 * 60_000

  @doc """
  Runs every clean-up step now. Returns how many rows each deleted, `:failed`
  for a step that could not run (ADR 0183): the others still do.
  """
  def run do
    counts = Map.new(steps(), fn {name, step} -> {name, count(name, step)} end)
    Logger.info("retention clean-up: #{inspect(counts)}")
    counts
  end

  defp count(name, step) do
    case Nosilence.Steady.run("Retention of #{name}", step) do
      {:ok, count} -> count
      {:error, _} -> :failed
    end
  end

  defp steps do
    %{
      tokens: fn -> Nosilence.Accounts.delete_expired_tokens() end,
      invites: fn -> Nosilence.Communities.delete_stale_invites(config(:stale_invite_days)) end,
      traffic_logs: fn -> Nosilence.TrafficLog.delete_expired() end,
      metrics: fn -> Nosilence.Metrics.delete_expired() end,
      attachments: fn -> Nosilence.Attachments.delete_unowned() end,
      community_emoji: fn -> Nosilence.CommunityEmoji.delete_unfinished() end,
      storage_leftovers: fn -> Nosilence.Storage.delete_leftovers() end,
      community_sounds: fn -> Nosilence.CommunitySounds.delete_unfinished() end,
      slow_mode_paces: fn -> Nosilence.AutoModeration.delete_old_paces() end,
      reminders: fn -> Nosilence.Reminders.delete_old() end,
      kept_timeouts: fn -> Nosilence.Moderation.delete_old_timeouts() end,
      moderation_log: fn -> Nosilence.Moderation.delete_old_log() end,
      conversations: fn -> Nosilence.Social.delete_deserted() end,
      reports: fn -> Nosilence.Reports.delete_old() end,
      community_stats: fn -> Nosilence.CommunityStats.delete_old() end
    }
  end

  def start_link(_opts), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

  @impl true
  def init(nil) do
    if config(:enabled), do: send(self(), :run)
    {:ok, nil}
  end

  @impl true
  def handle_info(:run, state) do
    failed? = run() |> Map.values() |> Enum.member?(:failed)
    Process.send_after(self(), :run, if(failed?, do: @again_ms, else: config(:interval_ms)))
    {:noreply, state}
  end

  defp config(name), do: Application.fetch_env!(:nosilence, __MODULE__) |> Keyword.fetch!(name)
end
