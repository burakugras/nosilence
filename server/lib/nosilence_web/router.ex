# SPDX-License-Identifier: AGPL-3.0-only
defmodule NosilenceWeb.Router do
  use NosilenceWeb, :router

  import NosilenceWeb.UserAuth
  import NosilenceWeb.RateLimited, only: [per_user: 2]

  pipeline :api do
    plug :accepts, ["json"]
    plug :require_json
    plug :fetch_current_user
    plug NosilenceWeb.Plugs.Locale
    plug NosilenceWeb.Plugs.NoNul
  end

  pipeline :authenticated do
    plug :require_authenticated
    # All a user asks for, together (ADR 0198).
    plug :per_user, :request
  end

  # Full-page navigations to and from Google: no JSON content negotiation.
  pipeline :oauth_redirect do
    plug :fetch_current_user
  end

  # LiveKit server to server: authenticated by a signed JWT, not by a session.
  pipeline :livekit_webhook do
  end

  # Outside services posting through a webhook (ADR 0123): JSON, no session;
  # the secret in the link is the key.
  pipeline :webhook_post do
    plug :accepts, ["json"]
    plug :require_json
    plug NosilenceWeb.Plugs.NoNul
  end

  scope "/api/hooks", NosilenceWeb do
    pipe_through :webhook_post
    post "/:id/:secret", WebhookController, :execute
  end

  scope "/api/livekit", NosilenceWeb do
    pipe_through :livekit_webhook
    post "/webhook", LiveKitWebhookController, :receive
  end

  scope "/api/auth/google", NosilenceWeb do
    pipe_through :oauth_redirect

    get "/", GoogleAuthController, :start
    get "/callback", GoogleAuthController, :callback
  end

  scope "/api", NosilenceWeb do
    pipe_through :api

    post "/accounts", AccountController, :register
    post "/accounts/confirm", AccountController, :confirm
    post "/accounts/confirm/check", AccountController, :check_confirmation
    post "/accounts/confirm/resend", AccountController, :resend_confirmation
    post "/accounts/password-reset", AccountController, :request_password_reset
    post "/accounts/password-reset/confirm", AccountController, :reset_password
    post "/accounts/password-reset/check", AccountController, :check_password_reset

    # Who invites you, before signing in (ADR 0077): the name, colour and picture only.
    post "/invites/preview", InviteController, :preview

    post "/session/salt", SessionController, :salt
    post "/session", SessionController, :create
    post "/session/two-factor", SessionController, :two_factor
    post "/session/two-factor/recovery", SessionController, :two_factor_recovery
    post "/session/two-factor/recover", SessionController, :two_factor_recover
    post "/two-factor-recovery/confirm", TwoFactorRecoveryController, :confirm
    post "/two-factor-recovery/cancel", TwoFactorRecoveryController, :cancel
    delete "/session", SessionController, :delete

    get "/auth/providers", GoogleAuthController, :providers
    get "/auth/google/signup", GoogleAuthController, :pending
    post "/auth/google/signup", GoogleAuthController, :complete
    post "/auth/desktop/exchange", GoogleAuthController, :exchange
    post "/auth/desktop/complete-signup", GoogleAuthController, :complete_desktop
  end

  scope "/api", NosilenceWeb do
    pipe_through [:api, :authenticated]

    get "/me", SessionController, :show
    get "/me/keys", KeysController, :show
    put "/me/keys", KeysController, :put
    post "/me/keys/recover", KeysController, :recover
    get "/me/identity", IdentityController, :show
    post "/me/identity", IdentityController, :put
    post "/me/pairing", IdentityController, :pairing
    get "/identity_keys", IdentityController, :keys
    get "/me/verifications", IdentityController, :verifications
    put "/me/verifications/:user_id", IdentityController, :verify
    delete "/me/verifications/:user_id", IdentityController, :unverify
    post "/users/:user_id/verify", IdentityController, :relay_verification
    get "/keys/escrow", KeysController, :escrow

    get "/communities", CommunityController, :index
    get "/places", CommunityController, :places
    post "/communities", CommunityController, :create
    get "/communities/:id", CommunityController, :show
    patch "/communities/:id", CommunityController, :update
    delete "/communities/:id", CommunityController, :delete
    put "/communities/:id/picture", CommunityPictureController, :set
    delete "/communities/:id/picture", CommunityPictureController, :remove
    get "/communities/:id/picture", CommunityPictureController, :show
    put "/communities/:id/welcome", CommunityController, :set_welcome
    get "/communities/:id/stats", CommunityController, :stats
    post "/communities/:id/onboarding", CommunityController, :finish_onboarding
    get "/communities/:id/members", CommunityController, :members
    post "/communities/:id/search", SearchController, :community
    get "/communities/:id/keys", GroupKeysController, :show
    post "/communities/:id/keys", GroupKeysController, :create
    post "/communities/:id/keys/share", GroupKeysController, :share
    post "/communities/:id/keys/escrow", GroupKeysController, :escrow
    delete "/communities/:id/members/:user_id", CommunityController, :remove_member
    patch "/communities/:id/members/:user_id", CommunityController, :set_role
    delete "/communities/:id/voice/:user_id", CommunityController, :disconnect_voice
    # Moderation (ADR 0034).
    get "/communities/:id/bans", ModerationController, :bans
    put "/communities/:id/bans/:user_id", ModerationController, :ban
    delete "/communities/:id/bans/:user_id", ModerationController, :unban
    put "/communities/:id/members/:user_id/timeout", ModerationController, :timeout
    get "/communities/:id/moderation-log", ModerationController, :log
    post "/communities/:id/reports", ReportController, :create
    get "/communities/:id/reports", ReportController, :index
    get "/communities/:id/reports/count", ReportController, :count
    post "/communities/:id/reports/:report_id/resolve", ReportController, :resolve

    # A community's own emoji (ADR 0038).
    get "/communities/:id/emoji", CommunityEmojiController, :index
    post "/communities/:id/emoji", CommunityEmojiController, :create_upload
    put "/communities/:id/emoji/:emoji_id", CommunityEmojiController, :finish
    delete "/communities/:id/emoji/:emoji_id", CommunityEmojiController, :delete
    # And its stickers (ADR 0065), kept the same way.
    get "/communities/:id/stickers", CommunityStickerController, :index
    post "/communities/:id/stickers", CommunityStickerController, :create_upload
    put "/communities/:id/stickers/:sticker_id", CommunityStickerController, :finish
    delete "/communities/:id/stickers/:sticker_id", CommunityStickerController, :delete
    # A community's own sound effects (ADR 0052, part 2).
    get "/communities/:id/sounds", CommunitySoundController, :index
    post "/communities/:id/sounds", CommunitySoundController, :create_upload
    put "/communities/:id/sounds/:sound_id", CommunitySoundController, :finish
    delete "/communities/:id/sounds/:sound_id", CommunitySoundController, :delete
    post "/communities/:id/channels/order", CommunityController, :reorder_channels
    # Channel categories and the list's order (ADR 0036).
    post "/communities/:id/categories", CommunityController, :create_category
    put "/communities/:id/layout", CommunityController, :set_layout
    patch "/categories/:category_id", CommunityController, :rename_category
    delete "/categories/:category_id", CommunityController, :delete_category
    get "/communities/:id/ownership", OwnershipController, :show
    post "/communities/:id/ownership", OwnershipController, :offer
    delete "/communities/:id/ownership", OwnershipController, :cancel
    get "/ownership-offers", OwnershipController, :offers
    post "/ownership-offers/:transfer_id/accept", OwnershipController, :accept
    post "/ownership-offers/:transfer_id/decline", OwnershipController, :decline
    patch "/channels/:channel_id", CommunityController, :rename_channel
    delete "/channels/:channel_id", CommunityController, :delete_channel
    put "/channels/:channel_id/slow-mode", CommunityController, :slow_mode
    put "/channels/:channel_id/announcement", CommunityController, :announcement
    put "/communities/:id/word-filter", CommunityController, :word_filter
    delete "/communities/:id/membership", CommunityController, :leave
    post "/communities/:id/channels", CommunityController, :create_channel

    get "/communities/:id/invites", InviteController, :index
    post "/communities/:id/invites", InviteController, :create
    delete "/invites/:invite_id", InviteController, :revoke
    post "/invites/accept", InviteController, :accept

    post "/channels/:channel_id/voice-token", VoiceController, :token

    post "/attachments", AttachmentController, :create
    get "/attachments/usage", AttachmentController, :usage

    get "/channels/:channel_id/messages", MessageController, :index
    post "/channels/:channel_id/messages", MessageController, :create
    post "/channels/:channel_id/read", MessageController, :read
    get "/channels/:channel_id/threads", MessageController, :threads
    post "/link-preview/page", LinkPreviewController, :page
    get "/inbox", InboxController, :index
    get "/inbox/count", InboxController, :count
    post "/inbox/seen", InboxController, :seen
    put "/inbox/settings", InboxController, :settings
    get "/saved", SavedController, :index
    get "/saved/ids", SavedController, :ids
    put "/saved", SavedController, :update
    get "/reminders", ReminderController, :index
    get "/reminders/upcoming", ReminderController, :upcoming
    put "/reminders", ReminderController, :update
    delete "/reminders", ReminderController, :delete
    get "/channels/:channel_id/webhooks", WebhookController, :index
    post "/channels/:channel_id/webhooks", WebhookController, :create
    patch "/webhooks/:id", WebhookController, :update
    post "/webhooks/:id/renew", WebhookController, :renew
    put "/webhooks/:id/avatar", WebhookController, :set_avatar
    delete "/webhooks/:id/avatar", WebhookController, :remove_avatar
    get "/webhooks/:id/avatar", WebhookController, :avatar
    delete "/webhooks/:id", WebhookController, :delete
    get "/scheduled", ScheduledMessageController, :index
    post "/scheduled", ScheduledMessageController, :create
    patch "/scheduled/:id", ScheduledMessageController, :update
    post "/scheduled/:id/send", ScheduledMessageController, :send_now
    delete "/scheduled/:id", ScheduledMessageController, :delete
    get "/communities/:community_id/events", EventController, :index
    post "/communities/:community_id/events", EventController, :create
    get "/events/upcoming", EventController, :upcoming
    patch "/events/:id", EventController, :update
    delete "/events/:id", EventController, :delete
    post "/events/:id/start", EventController, :start
    post "/events/:id/end", EventController, :finish
    post "/events/:id/skip", EventController, :skip
    put "/events/:id/interest", EventController, :interest
    post "/link-preview/image", LinkPreviewController, :image
    post "/channels/:channel_id/threads/:thread_id/read", MessageController, :thread_read
    put "/channels/:channel_id/threads/:thread_id/follow", MessageController, :follow_thread
    delete "/channels/:channel_id/threads/:thread_id/follow", MessageController, :follow_thread
    patch "/messages/:id", MessageController, :update
    get "/messages/:id/history", MessageController, :history
    delete "/messages/:id", MessageController, :delete
    put "/messages/:id/reactions/:emoji", MessageController, :add_reaction
    delete "/messages/:id/reactions/:emoji", MessageController, :remove_reaction
    get "/messages/:id/reactions/:emoji", MessageController, :reactors
    put "/messages/:id/poll", MessageController, :vote
    post "/messages/:id/poll/end", MessageController, :end_poll
    get "/messages/:id/poll/:option", MessageController, :poll_voters
    get "/channels/:channel_id/pins", MessageController, :pinned
    # Messages with files, for the media gallery (ADR 0162).
    get "/channels/:channel_id/files", MessageController, :with_files
    put "/messages/:id/pin", MessageController, :pin
    delete "/messages/:id/pin", MessageController, :unpin

    # Notification levels (ADR 0018).
    get "/notification-settings", NotificationSettingsController, :index
    put "/notification-settings/:type/:id", NotificationSettingsController, :update
    delete "/notification-settings/:type/:id", NotificationSettingsController, :delete

    # Places pinned to the top of the sidebar (ADR 0161).
    get "/sidebar-pins", SidebarPinController, :index
    put "/sidebar-pins", SidebarPinController, :reorder
    put "/sidebar-pins/:type/:id", SidebarPinController, :pin
    delete "/sidebar-pins/:type/:id", SidebarPinController, :unpin

    # Profile picture and status (ADR 0017).
    put "/me/avatar", ProfileController, :set_avatar
    delete "/me/avatar", ProfileController, :remove_avatar
    put "/me/status", ProfileController, :set_status
    put "/me/locale", ProfileController, :set_locale
    put "/me/display_name", ProfileController, :set_display_name
    get "/users/:user_id/avatar", ProfileController, :avatar
    # The card: about me, pattern and colour (ADR 0160).
    put "/me/bio", ProfileController, :set_bio
    put "/me/look", ProfileController, :set_look
    get "/users/:user_id/bio", ProfileController, :bio

    post "/socket-token", SocketController, :create
    post "/metrics/call", MetricsController, :report

    # People outside communities (ADR 0015).
    put "/me/username", SocialController, :set_username
    patch "/me/privacy", SocialController, :update_privacy
    get "/friends", SocialController, :friends
    post "/friends", SocialController, :request
    post "/friends/:user_id/accept", SocialController, :accept
    delete "/friends/:user_id", SocialController, :remove
    post "/blocks/:user_id", SocialController, :block
    delete "/blocks/:user_id", SocialController, :unblock

    get "/conversations", ConversationController, :index
    post "/conversations/search", SearchController, :conversations
    post "/conversations", ConversationController, :create
    patch "/conversations/:id", ConversationController, :rename
    post "/conversations/:id/members", ConversationController, :add_members
    delete "/conversations/:id/members/:user_id", ConversationController, :remove_member
    get "/conversations/:id/messages", ConversationController, :messages
    post "/conversations/:id/messages", ConversationController, :send_message
    post "/conversations/:id/read", ConversationController, :read
    post "/conversations/:id/call", VoiceController, :start_call
    post "/conversations/:id/call/decline", VoiceController, :decline_call
    patch "/conversation-messages/:message_id", ConversationController, :update_message
    get "/conversation-messages/:message_id/history", ConversationController, :history
    delete "/conversation-messages/:message_id", ConversationController, :delete_message

    put "/conversation-messages/:message_id/reactions/:emoji",
        ConversationController,
        :add_reaction

    delete "/conversation-messages/:message_id/reactions/:emoji",
           ConversationController,
           :remove_reaction

    get "/conversation-messages/:message_id/reactions/:emoji",
        ConversationController,
        :reactors

    put "/conversation-messages/:message_id/poll", ConversationController, :vote
    post "/conversation-messages/:message_id/poll/end", ConversationController, :end_poll
    get "/conversation-messages/:message_id/poll/:option", ConversationController, :poll_voters

    get "/conversations/:conversation_id/keys", GroupKeysController, :show
    post "/conversations/:conversation_id/keys", GroupKeysController, :create
    post "/conversations/:conversation_id/keys/share", GroupKeysController, :share
    post "/conversations/:conversation_id/keys/escrow", GroupKeysController, :escrow
    get "/conversations/:id/pins", ConversationController, :pinned
    get "/conversations/:id/files", ConversationController, :with_files
    put "/conversation-messages/:message_id/pin", ConversationController, :pin
    delete "/conversation-messages/:message_id/pin", ConversationController, :unpin

    get "/account/two-factor", AccountSecurityController, :show
    post "/account/two-factor/setup", AccountSecurityController, :setup
    post "/account/two-factor", AccountSecurityController, :enable
    post "/account/two-factor/disable", AccountSecurityController, :disable
    post "/account/two-factor/recovery-codes", AccountSecurityController, :recovery_codes
    post "/account/two-factor/recovery/cancel", AccountSecurityController, :cancel_recovery
    get "/account/sessions", AccountSecurityController, :sessions
    delete "/account/sessions/:id", AccountSecurityController, :revoke
    post "/account/sessions/sign-out-others", AccountSecurityController, :revoke_others
    put "/account/password", AccountSecurityController, :change_password
    get "/account/deletion", PrivacyController, :deletion_preview
    delete "/account", PrivacyController, :delete
    get "/account/export", PrivacyController, :export
  end

  # Enable Swoosh mailbox preview in development
  if Application.compile_env(:nosilence, :dev_routes) do
    scope "/dev" do
      pipe_through [:fetch_session, :protect_from_forgery]

      forward "/mailbox", Plug.Swoosh.MailboxPreview
    end
  end
end
