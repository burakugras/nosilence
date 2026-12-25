defmodule Nosilence.Application do
  # See https://elixir.hexdocs.pm/Application.html
  # for more information on OTP Applications
  @moduledoc false

  use Application

  @impl true
  def start(_type, _args) do
    children = [
      NosilenceWeb.Telemetry,
      Nosilence.Repo,
      {DNSCluster, query: Application.get_env(:nosilence, :dns_cluster_query) || :ignore},
      {Phoenix.PubSub, name: Nosilence.PubSub},
      Nosilence.RateLimit,
      Nosilence.Retention,
      # The attachments bucket, if the store lacks it (ADR 0027).
      {Task, &Nosilence.Storage.ensure_bucket/0},
      Nosilence.Voice.Watchdog,
      Nosilence.Communities.SuccessionWorker,
      Nosilence.ScheduledEvents.Worker,
      Nosilence.Reminders.Worker,
      Nosilence.ScheduledMessages.Worker,
      NosilenceWeb.Gateway.Presence,
      # One process per voice channel in use, ordering its MLS group changes.
      {Registry, keys: :unique, name: Nosilence.Voice.GroupRegistry},
      {DynamicSupervisor, name: Nosilence.Voice.GroupSupervisor, strategy: :one_for_one},
      # Writes done apart from the process that asked for them; on shutdown
      # they are waited for (ADR 0147).
      {Task.Supervisor, name: Nosilence.TaskSupervisor},
      # Calls in conversations, while they go on (ADR 0110).
      Nosilence.Calls,
      # Start a worker by calling: Nosilence.Worker.start_link(arg)
      # {Nosilence.Worker, arg},
      # Start to serve requests, typically the last entry
      NosilenceWeb.Endpoint
    ]

    # See https://elixir.hexdocs.pm/Supervisor.html
    # for other strategies and supported options
    opts = [strategy: :one_for_one, name: Nosilence.Supervisor]
    Supervisor.start_link(children, opts)
  end

  # Tell Phoenix to update the endpoint configuration
  # whenever the application is updated.
  @impl true
  def config_change(changed, _new, removed) do
    NosilenceWeb.Endpoint.config_change(changed, removed)
    :ok
  end
end
