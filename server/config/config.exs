# This file is responsible for configuring your application
# and its dependencies with the aid of the Config module.
#
# This configuration file is loaded before any dependency and
# is restricted to this project.

# General application configuration
import Config

# Time zones for repeating events (ADR 0066): the IANA data built into `tz`.
config :elixir, :time_zone_database, Tz.TimeZoneDatabase

config :nosilence,
  ecto_repos: [Nosilence.Repo],
  generators: [timestamp_type: :utc_datetime, binary_id: true]

# Configure the endpoint
config :nosilence, NosilenceWeb.Endpoint,
  url: [host: "localhost"],
  adapter: Bandit.PhoenixAdapter,
  render_errors: [
    formats: [json: NosilenceWeb.ErrorJSON],
    layout: false
  ],
  pubsub_server: Nosilence.PubSub,
  live_view: [signing_salt: "IROc+Ek2"]

# Configure the mailer
#
# By default it uses the "Local" adapter which stores the emails
# locally. You can see the emails in your browser, at "/dev/mailbox".
#
# For production it's recommended to configure a different adapter
# at the `config/runtime.exs`.
config :nosilence, Nosilence.Mailer, adapter: Swoosh.Adapters.Local

# Configure Elixir's Logger
config :logger, :default_formatter,
  format: "$time $metadata[$level] $message\n",
  metadata: [:request_id]

# Use Jason for JSON parsing in Phoenix
config :phoenix, :json_library, Jason

# Voice channel limits. Capacity is per channel, between 2 and the maximum.
config :nosilence, Nosilence.Communities,
  default_channel_capacity: 8,
  max_channel_capacity: 8

# Origins of the desktop app's WebView (Tauri on Windows). They get CORS on the API,
# may open the gateway and receive session tokens in JSON instead of a cookie.
config :nosilence, desktop_origins: ["http://tauri.localhost", "https://tauri.localhost"]

# Legally required traffic records (ADR 0009). The key is set per environment.
config :nosilence, Nosilence.TrafficLog, retention_days: 365

# Nightly clean-up of expired data (ADR 0009).
config :nosilence, Nosilence.Retention,
  enabled: true,
  interval_ms: 24 * 60 * 60_000,
  # Invites that expired, were revoked or used up are kept this long, then deleted.
  stale_invite_days: 30

# Handing communities over (ADR 0012): each candidate has this long to answer;
# if the owner's account is gone and nobody accepts, members get this much notice.
config :nosilence, Nosilence.Communities.Succession,
  response_hours: 72,
  final_notice_days: 7,
  cooldown_days: 7

# How much one gateway connection may send (ADR 0191): `burst` at once, then
# `per_second`. Over `messages` it is closed; changes of `presence` (idle, muted,
# sharing...) past it wait, and only the latest is passed on. An app that comes
# back joins a topic for each of its communities at once: room for that.
config :nosilence, NosilenceWeb.Gateway.Pace,
  messages: [burst: 600, per_second: 30],
  presence: [burst: 10, per_second: 1]

# Rate limits per key (ADR 0009): `limit` hits in any `window` ms. Going over a
# limit with a `penalty` blocks for that long, longer if it repeats soon.
config :nosilence, Nosilence.RateLimit,
  # per email address, and per IP address
  sign_in_email: [
    limit: 5,
    window: 60_000,
    penalty: 60_000,
    repeat_penalty: 15 * 60_000,
    repeat_window: 60 * 60_000
  ],
  sign_in_ip: [
    limit: 20,
    window: 60_000,
    penalty: 60_000,
    repeat_penalty: 15 * 60_000,
    repeat_window: 60 * 60_000
  ],
  # authenticator and recovery codes tried, per account (ADR 0058)
  two_factor: [
    limit: 5,
    window: 60_000,
    penalty: 60_000,
    repeat_penalty: 15 * 60_000,
    repeat_window: 60 * 60_000
  ],
  # keys opened from the escrow (ADR 0032), per user
  key_recover: [limit: 10, window: 60_000],
  # Pairing messages between a user's devices (ADR 0050).
  pairing: [limit: 30, window: 60_000],
  # salts asked before signing in (ADR 0029), per IP address
  login_salt: [limit: 30, window: 60_000],
  invite_preview: [limit: 30, window: 60_000],
  # links from emails and sign-in hand-offs tried, per IP address (ADR 0149):
  # their tokens cannot be guessed; this keeps the database from being asked
  token_ip: [limit: 30, window: 60_000],
  # emails sent to one address (confirmation, password reset)
  email_address: [limit: 3, window: 60 * 60_000],
  # requests that send email, per IP address
  email_ip: [limit: 20, window: 60 * 60_000],
  # anonymous call quality reports per user (ADR 0011)
  call_report: [limit: 5, window: 60_000],
  # messages per user: 10 in 10 seconds; over it, 30 s pause, 2 min if it repeats
  message: [
    limit: 10,
    window: 10_000,
    penalty: 30_000,
    repeat_penalty: 2 * 60_000,
    repeat_window: 5 * 60_000
  ],
  # friend requests per user (ADR 0015): 20 an hour, then an hour's pause
  friend_request: [limit: 20, window: 60 * 60_000, penalty: 60 * 60_000],
  # profile picture and status changes per user (ADR 0017)
  profile: [limit: 30, window: 60 * 60_000],
  # patterns and colours tried on, per user (ADR 0160)
  profile_look: [limit: 60, window: 10 * 60_000],
  # reactions added or removed per user (ADR 0017)
  reaction: [limit: 30, window: 10_000, penalty: 30_000],
  # message searches per user (ADR 0025)
  search: [limit: 20, window: 10_000, penalty: 10_000],
  # attachment uploads per user (ADR 0027): ten a minute
  upload: [limit: 10, window: 60_000],
  # reports a member may make (ADR 0053)
  report: [limit: 10, window: 3_600_000],
  # pages and pictures fetched for link previews per user (ADR 0041)
  link_preview: [limit: 20, window: 60_000],
  # posts through one webhook (ADR 0123): 30 a minute
  webhook: [limit: 30, window: 60_000],
  # saying "I'm here" in a community (ADR 0178), per user
  ready: [limit: 10, window: 60_000],
  # calling those who are here to one's room (ADR 0178), per user
  voice_invite: [limit: 3, window: 60_000],
  # things made per user (ADR 0183): more than anyone needs, less than a script
  community_create: [limit: 10, window: 60 * 60_000],
  conversation_create: [limit: 30, window: 60 * 60_000],
  invite_create: [limit: 30, window: 10 * 60_000],
  # Everything a user asks for (ADR 0198): several open tabs starting at once
  # stay far below it, a script that would take the server from others does not
  request: [limit: 600, window: 10_000],
  # changes every member's app hears of, per user: channels, events, roles, bans
  community_change: [limit: 100, window: 60_000],
  # joins through invites, per user
  community_join: [limit: 20, window: 10 * 60_000],
  # downloads of all of one's data
  data_export: [limit: 5, window: 60 * 60_000]

# How many of each there may be at a time (ADR 0183).
config :nosilence, Nosilence.Communities,
  max_owned: 50,
  max_joined: 200,
  max_channels: 200,
  max_invites: 100

# Devices signed in to one account (ADR 0198): the longest unused go first.
config :nosilence, Nosilence.AccountSecurity, max_sessions: 100

# How long "I'm here" lasts before it ends by itself (ADR 0178).
config :nosilence, NosilenceWeb.Gateway.Ready, minutes: 60

# Text messages (limits are configuration, see docs/ROADMAP.md rule 6).
config :nosilence, Nosilence.Messaging, max_message_length: 2000, page_size: 50

# Attachments (ADR 0027): encrypted by the apps, kept in an S3-compatible store.
config :nosilence, Nosilence.Storage,
  adapter: Nosilence.Storage.S3,
  bucket: "nosilence-attachments",
  region: "us-east-1"

# Limits against abuse (Burak's choice 3B; configuration, see docs/ROADMAP.md rule 6).
config :nosilence, Nosilence.Attachments,
  max_bytes: 25 * 1024 * 1024,
  per_message: 5,
  quota_bytes: 2 * 1024 * 1024 * 1024,
  daily_bytes: 500 * 1024 * 1024

# Never write secrets or message content to the logs: these request parameters
# show as [FILTERED].
config :phoenix, :filter_parameters, [
  "password",
  "token",
  "secret",
  "code",
  "state",
  "text",
  "image",
  # searched words (ADR 0025)
  "q",
  # encrypted content and keys (ADR 0029, 0030): long and of no use in a log;
  # "token" above already covers the search tokens
  "ciphertext",
  "vault",
  "envelopes",
  # a link being previewed (ADR 0041)
  "url"
]

# Import environment specific config. This must remain at the bottom
# of this file so it overrides the configuration defined above.
import_config "#{config_env()}.exs"
