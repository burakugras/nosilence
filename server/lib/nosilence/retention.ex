# SPDX-License-Identifier: AGPL-3.0-only
defmodule Nosilence.Retention do
  @moduledoc """
  Deletes data we no longer need, once at start-up and then every day
  (ADR 0009): expired sessions and email or sign-in codes, invites that ended
  more than `stale_invite_days` ago, traffic records past their retention
  period, and moderation log lines and closed reports older than 90 days (ADR 0034, 0053). Each step is idempotent, so running it twice or late is harmless.
  """
  use GenServer
  require Logger

  @doc "Runs every clean-up step now. Returns how many rows each deleted."
  def run do
    counts = %{
      tokens: Nosilence.Accounts.delete_expired_tokens(),
      invites: Nosilence.Communities.delete_stale_invites(config(:stale_invite_days)),
      traffic_logs: Nosilence.TrafficLog.delete_expired(),
      metrics: Nosilence.Metrics.delete_expired(),
      attachments: Nosilence.Attachments.delete_unowned(),
      community_emoji: Nosilence.CommunityEmoji.delete_unfinished(),
      community_sounds: Nosilence.CommunitySounds.delete_unfinished(),
      moderation_log: Nosilence.Moderation.delete_old_log(),
      reports: Nosilence.Reports.delete_old(),
      community_stats: Nosilence.CommunityStats.delete_old()
    }

    Logger.info("retention clean-up: #{inspect(counts)}")
    counts
  end

  def start_link(_opts), do: GenServer.start_link(__MODULE__, nil, name: __MODULE__)

  @impl true
  def init(nil) do
    if config(:enabled), do: send(self(), :run)
    {:ok, nil}
  end

  @impl true
  def handle_info(:run, state) do
    run()
    Process.send_after(self(), :run, config(:interval_ms))
    {:noreply, state}
  end

  defp config(name), do: Application.fetch_env!(:nosilence, __MODULE__) |> Keyword.fetch!(name)
end
