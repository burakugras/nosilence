# Architecture decision records

One file per significant decision: `NNNN-short-title.md`, numbered in order.
A record is never rewritten after it is accepted; a later record supersedes it.

Template:

```markdown
# ADR NNNN: Title

- Status: proposed | accepted | superseded by NNNN
- Date: YYYY-MM-DD

## Context
What problem or constraint forces a decision.

## Decision
What we chose, and the main alternatives we rejected.

## Consequences
What becomes easier, what becomes harder, what we must do next.
```

| ADR | Title |
|---|---|
| [0001](0001-stack-and-principles.md) | Stack and guiding principles |
| [0002](0002-mls-in-the-browser.md) | MLS in the browser feeds LiveKit E2EE (phase 1.5 spike) |
| [0003](0003-accounts-and-sessions.md) | Accounts and sessions |
| [0004](0004-sign-in-with-google.md) | Sign in with Google |
| [0005](0005-communities-and-permissions.md) | Communities, invites and voice channel capacity |
| [0006](0006-presence-and-text-channels.md) | Real-time gateway, presence and text channels |
| [0007](0007-voice-e2ee.md) | Voice end-to-end encryption with MLS |
| [0008](0008-desktop-app.md) | Windows desktop app with Tauri |
| [0009](0009-limits-retention-and-account-rights.md) | Rate limits, retention and account rights |
| [0010](0010-read-positions.md) | Read positions and unread messages |
| [0011](0011-network-measurement-and-webhooks.md) | Network measurement, LiveKit webhooks and anonymous metrics |
| [0012](0012-community-management.md) | Roles, channel management, message editing and handing over ownership |
| [0013](0013-voice-quality-and-control.md) | Loss protection, faster reconnects, devices and push-to-talk |
| [0014](0014-desktop-maturity.md) | Google sign-up in the desktop app, signed updates, notifications |
| [0015](0015-friends-and-conversations.md) | Usernames, friends, blocking and direct and group conversations |
| [0016](0016-layout.md) | Layout, design tokens and themes |
| [0017](0017-profiles-mentions-reactions.md) | Profile pictures, status, mentions and reactions |
| [0018](0018-notification-levels-and-friends-status.md) | Notification levels, mentions on the rail, friends' status and desktop links |
| [0019](0019-polish-blocks-and-the-bell.md) | Blocks and mentions, the bell's list, the notification settings window |
| [0020](0020-interaction-sounds.md) | Interaction sounds |
| [0021](0021-replies.md) | Replies |
| [0022](0022-typing-indicator.md) | Typing indicator |
| [0023](0023-pinned-messages.md) | Pinned messages |
| [0024](0024-person-volume-and-noise-suppression.md) | Person volume and noise suppression |
| [0025](0025-message-search.md) | Message search |
| [0026](0026-screen-sharing.md) | Screen sharing |
| [0027](0027-attachments.md) | Attachments |
| [0028](0028-end-to-end-checks.md) | End-to-end checks before every pull request |
| [0029](0029-account-keys-and-vault.md) | Account keys and the key vault |
| [0030](0030-encrypted-channel-messages.md) | End-to-end encrypted channel messages |
| [0031](0031-encrypted-conversations.md) | End-to-end encrypted conversations |
| [0032](0032-key-escrow.md) | The server keeps an escrow of keys |
| [0033](0033-history-around-a-message.md) | Opening an old message with its surroundings |
| [0034](0034-bans-timeouts-and-moderation-log.md) | Bans, timeouts and a moderation log |
| [0035](0035-message-formatting-and-links.md) | Message formatting and links |
| [0036](0036-channel-categories.md) | Channel categories |
| [0037](0037-voice-channel-chat.md) | A voice channel's chat |
| [0038](0038-community-emoji-and-skin-tones.md) | Community emoji, skin tones and emoji in the composer |
| [0039](0039-polls.md) | Polls |
| [0040](0040-threads.md) | Threads |
| [0041](0041-link-previews.md) | Link previews |
| [0042](0042-gifs.md) | GIFs |
| [0043](0043-saved-and-forwarded-messages.md) | Saved and forwarded messages |
| [0044](0044-camera.md) | Camera in voice calls |
| [0045](0045-scheduled-events.md) | Scheduled events |
| [0046](0046-voice-messages.md) | Voice messages |
| [0047](0047-home-activity.md) | Home: active friends, upcoming events, friend tabs |
| [0048](0048-illustrations.md) | Illustrations in empty places |
| [0049](0049-inbox.md) | Inbox: mentions and replies in one place |
| [0050](0050-call-identity.md) | Call identity keys: pairing devices, signed calls, verifying people |
| [0051](0051-quick-switcher.md) | Quick switcher: Ctrl+K to any channel or person |
| [0052](0052-sound-effects.md) | Sound effects in calls: built-in and community sounds, played on each device |
| [0053](0053-reports-and-auto-moderation.md) | Reports to moderators (a sealed copy of the message), slow mode and a word filter |
| [0054](0054-keyboard-shortcuts.md) | Keyboard shortcuts: moving around, messages, voice; Ctrl+/ lists them |
| [0055](0055-visual-identity.md) | Visual identity: Violet and Indigo Night (and three more colours), rounded cards, a sidebar instead of the rail, the community lobby, bundled OFL fonts |
| [0056](0056-catch-up.md) | Home is Catch up: a card per place with something new, friends in voice, events soon; Friends on its own page |
| [0057](0057-create-or-join-window.md) | "Create or join" opens a window like the quick switcher's: a name creates, an invite link opens |
| [0058](0058-account-security.md) | Two-step verification (authenticator app, recovery codes, Google too) and the list of signed-in devices |
| [0059](0059-accessibility-checks.md) | Accessibility: axe-core checks WCAG 2.2 AA on the main screens in every look in each E2E run; first findings fixed |
| [0060](0060-unread-counts-in-one-query.md) | Unread and mention counts for all channels and conversations in one query (lateral subqueries), about 8 times faster at 244 channels |
| [0061](0061-message-list-window.md) | Message rows drawn once (memo) and at most 300 messages loaded, the far end let go and loaded again; typing no longer slows with history |
| [0062](0062-two-factor-recovery.md) | Lost authenticator and recovery codes: the password (or Google), an emailed link and a 3-day wait (cancelled from any signed-in device, the email, or a code), then two-step verification goes off and every device is signed out |
| [0063](0063-design-audit-fixes.md) | Fixes from an audit of every screen: popovers stay in the window, channel and member settings line up, appearance cards, button styles, no read text under 11 px |
| [0064](0064-tokens-everywhere.md) | Colours, radii, text sizes, spaces and layers in the stylesheet all come from tokens (new ones for media, scrims, previews per colour, 2 and 6 px spaces, display headings, the leaf shape); plain pixels only for a part's own size; old Home styles removed |
| [0065](0065-community-stickers.md) | Community stickers: added by the owner and moderators (still ones redrawn as PNG, moving ones kept, up to 512 KB, 30 per community), sent from a Stickers tab in the GIF picker as a message of their own, drawn large; the sticker's id sealed inside the message |
| [0066](0066-repeating-events.md) | Repeating events: every day, week, two weeks or month (same weekday of the month), one card that moves to its next time, interest kept, optional last day; the rule follows the wall clock of its time zone (`tz` package) |
| [0067](0067-narrow-channel-fixes.md) | A channel under 560 px wide (a thread beside it): header search folds to its icon, composer text on its own row; no focus ring inside the switcher field or the composer |
| [0068](0068-polish.md) | Generated pictures (flat patterns from the id: colours, six layouts, four turns), mentions shown by display name with the @username on hover, the friends page's @username card, a profile card, ways on from an empty Catch up, and short motions for arriving messages, reactions and people joining voice (none under reduced motion) |
| [0069](0069-person-card.md) | A person's card opens from an author's name or picture and from mentions in channels, threads and conversations, not only the members column; banded head like the profile card; the friend action shows Friends / request sent / Accept instead of always Add friend; popovers open upwards when there is no room below |
| [0070](0070-loading-shapes-and-toasts.md) | Loading shapes (messages, people, cards, lines; sheen only without reduced motion) instead of "Loading…" lines; toasts above the composer for pin, save, forward, mark all read and copy (at most three, 3.5 s, polite/assertive live regions) |
| [0071](0071-voice-room-scene.md) | A voice room's scene on the voice channel's page, above its chat: people seated round a table in the community's colours (the voice cards in a table layout), who speaks rings and waves, the call's controls and a fold in its header, Join in the middle of the table |
| [0072](0072-community-color.md) | A community's colour: the owner picks one of eight named pairs (null: picked by its id); its mark, a stripe under its name, the lobby band and the voice room table take it live for every member; buttons keep the user's accent |
| [0073](0073-small-touches.md) | Small touches, with motion allowed only: buttons sink when pressed, side panels slide in, pages fade in below their header, a grouped message's time fades in and shows by keyboard too |
| [0074](0074-beginnings-and-edges.md) | The start of a channel (welcome, encrypted, Invite people; compact in a room's chat) and of a conversation (the other person large); the room's page shows the members first; the rail's list stops on row edges and fades where it continues |
| [0075](0075-settings-and-forms.md) | Settings and forms: choice cards for voice and video, rows with a line for on/off settings, a friend's Remove and Block in a menu, a new group as friend cards with chips |
| [0076](0076-around-the-messages.md) | Around the messages: previews show names, not usernames; the reply bar quotes what is answered; a new thread takes the cursor and its first message is not new; one message toolbar at a time |
| [0077](0077-the-ways-in.md) | The ways in: an invite shows its community (name, colour) before signing in and opens after signing in, up or with Google; an invite card; a not-found page; an empty events list puts its button under the message |
| [0078](0078-steady-catch-up-and-room-tab.md) | A steady Catch up and a room tab that goes to the room: the account deletion form in one column, a skeleton line where a preview will appear, the call tab opens its room, a long room name ends with an ellipsis |
| [0079](0079-disconnect-by-rank.md) | Disconnect only below your rank: the channel column shows Disconnect only on lines the user outranks; a refusal or failure is a toast, not a line under the channels |
| [0080](0080-memory-cache.md) | Screens kept in memory: Catch up, a community (channels, members, who is online) and a channel's latest messages show at once on return and load again behind; memory only, forgotten on sign out |
| [0081](0081-steady-end-to-end-runs.md) | Steady end-to-end runs: the colour setting sends one change at a time, the last choice last; a fresh account for the recovery email; a fixed starting colour; hover-then-click that hovers again if the row moved |
| [0082](0082-events-form-voice-states-room-way.md) | The event form, who is muted, and the way back to the room: an event form in four parts with choice cards and a time summary; a danger box as wide as the content; microphone and sound off shown to everyone through the presence; "Voice connected" and the connected channel open the room |
| [0083](0083-room-cards.md) | The voice room as plain cards: people side by side with their microphone and sound icons, who speaks framed in green, "Join the room" under them; the drawn table scene is gone |
| [0084](0084-languages.md) | The app in four languages: i18next with typed word files (English the source, a missing key stops the build), Settings > Language kept on the account, dates in the language; the whole app translated, the server's errors and emails through Gettext, devices follow their own language |
| [0085](0085-graphite-tone.md) | Graphite, a fifth colour: a code editor's dark greys and blue, the pattern in its syntax colours, the light version from its light theme; accent and faint text lightened for 4.5:1 |
| [0086](0086-keyboard-navigation.md) | Keyboard paths: one tab stop in the message list with arrows, R to reply, E to edit and Enter for the tools; F6 between the app's areas; a "Skip to content" link |
| [0087](0087-polish-round-4.md) | Fourth polish round: a file field in the app's look, notification settings as setting rows, even gaps under settings titles, a bin on Delete community, friendship with the status on a card, Copy link for a new invite, inline code visible on hover, Catch up cards marked by community or person |
| [0088](0088-polish-round-5.md) | Fifth polish round, voice room and events: side lists fade where they continue, the lobby's room card under the band, events kept and joinable from the lobby, even time fields, event actions as buttons, "you" among the interested, two strings translated |
| [0089](0089-leftover-english.md) | Leftover English translated (member and vote counts, reply previews, "Deleted user", picture and sound errors) with a test that looks for code-built plurals; Catch up shows mentions by display name |
| [0090](0090-list-arrow-keys.md) | Arrow keys in the channel and member lists: each list one Tab stop, ↑/↓ and Home/End between rows, ←/→ between a row's controls (a channel and its bell); F6 lands on the stop |
| [0091](0091-polish-round-6.md) | Sixth polish round, longer languages and narrower windows: colour cards wrap, buttons keep one line, the members table on a subgrid, a gap above the username card, "Sprachkanal" in German, device names translated, even gaps on Bans and Ownership |
| [0092](0092-polish-round-7.md) | Seventh polish round, busy conversations: reactions by others visible as pills, one panel on the right (search, Saved or the inbox hide an open thread until they close), no tools over a message being edited |
| [0093](0093-polish-round-8.md) | Eighth polish round, the message flow and personal colour: a line between days, thin themed scroll bars, a quiet Send with nothing typed, Friends and a direct conversation's start in people's own colours, a strip in the user's colours, the community's colour on the composer and the channel's mark |
| [0094](0094-polish-round-9.md) | Ninth polish round, finding your way: community marks and the open community first in the quick switcher, an empty voice room's seats in its colours, icons and an accent bar in the settings lists, no second "No messages yet" under a channel's start |
| [0095](0095-polish-round-10.md) | Tenth polish round, running a community: empty lists in a dashed frame (no empty "Without a category" box), rename and delete as icon buttons on channel rows, labelled hand-over choices with the outcome in words, a preview of a chosen picture or sound before it is added |
| [0096](0096-burak-findings-1.md) | Burak's findings: a sign-out loads the app afresh (the next account starts at its own home), equal GIF and sticker tabs with a framed empty state, a member search on Members and roles, a community's starting names in the reader's language |
| [0097](0097-in-app-dialogs.md) | The app asks in its own dialogs: channels and categories renamed in their row, one confirm dialog (question, Cancel, the action in words) for all twenty questions; a browser dialog is an e2e error |
| [0098](0098-polish-round-11.md) | Eleventh polish round, the less visited screens: search with no key finds nothing instead of failing, threads in the empty state, a banner and an off switch when the browser blocks notifications, a visible "⋯" on Friends |
| [0099](0099-polish-round-12.md) | Twelfth polish round, in the middle of a conversation: a quick invite dialog with a ready link, calm menu actions that turn red only when pointed at, the status menu lined up with the user panel, an edit field that grows without a grip |
| [0100](0100-no-loading-flash.md) | No loading flash between sections: thirteen sections start from what was last shown (`useKeptState`, the ADR 0080 memory cache), and a skeleton waits a quarter second before it fades in |
| [0101](0101-polish-round-13.md) | Thirteenth polish round, first steps and a lost connection: a calm "offline / reconnecting" notice and a plain send error that clears when back, "Welcome" for a new account, New group's empty state and in-app links that hold their words (`<go>` not `<link>`), the new-messages button only for what is out of sight |
| [0102](0102-stale-presence.md) | Who is online while the connection is lost: status dots go grey and the lists of who is around fade (one `data-connection` mark on the page); back online, a channel asks again for the page that failed offline |
| [0103](0103-polish-round-14.md) | Fourteenth polish round, in a call and settings by keyboard: settings sections are one Tab stop moved with the arrows, settings open where they were left, a watched screen sits under the page header instead of above it |
| [0104](0104-polish-round-15.md) | Fifteenth polish round, making things: a problem shows under its field, which takes the focus (events, categories, every `useSubmit` form), waiting pictures show small and sizes stay on one line, poll time rounds to the nearest hour or day, an empty Stickers tab opens the settings for moderators |
| [0105](0105-polish-round-16.md) | Sixteenth polish round, moderation: a member removed or banned while the community is open is told "You are no longer in {name}" and it leaves their list at once, times near now say "today 11:39" / "tomorrow 09:00", a report without a category is said under the choices which take the focus |
| [0106](0106-polish-round-17.md) | Seventeenth polish round, the social side: the display name can be changed in Settings → Profile and member lists show it live, a long username is set smaller in the share card, the own username is said to be one's own and a sent request turns the tabs to Pending, an empty Blocked tab uses the empty-state look |
| [0107](0107-polish-round-18.md) | Eighteenth polish round, account and security: the password can be changed in Settings → Security (other devices signed out, the keys sealed again with the new password), server messages are full sentences, a reset link that does not work says so when its page opens, the two-step code field keeps a line for its error |
| [0108](0108-polish-round-19.md) | Nineteenth polish round, personal settings: the shortcuts list scrolls only in its own dialog (one scroll in Settings), the microphone test and camera preview are buttons, the empty Saved panel says how to save a message |
| [0109](0109-polish-round-20.md) | Twentieth polish round, group chats: the group panel is a card of people with pictures and button tools (removal turns red only on hover), Create group says why when fewer than two friends are chosen, the group header counts the people instead of naming them |
| [0110](0110-conversation-calls.md) | Calls in direct and group conversations: a call rings the others (a card on every page, a made ring sound, a notification in the background) and anyone can join while it goes on; voice, camera and screen as in voice channels; it leaves a line when it ends |
| [0111](0111-polish-round-21.md) | Twenty-first polish round, calls in use: a call's line is a call in Catch up (no Reply), notifications (only missed) and sounds (none); the conversation list marks a call with its count; a group call's card says so; the cards sit bottom right; calls ringing when the app opens show their card |
| [0112](0112-polish-round-22.md) | Twenty-second polish round, finding calls: the phone icon is centred, the ringing card sits top right under the header and breathes, missed calls (calls the user was not in) are in the inbox with a filter of their own |
| [0113](0113-polish-round-23.md) | Twenty-third polish round, pictures and files: the picture window has a name, Save and Close, keeps focus and closes on Escape (the message list took it), steps through the message's pictures; two to five pictures share one grid; each kind of file has its own coloured mark |
| [0114](0114-polish-round-24.md) | Twenty-fourth polish round, polls and threads: a thread keeps its own last messages (it showed the channel's above its first one), an ended poll checks and names its winner or says Tie, a poll with several answers counts the people who voted |
| [0115](0115-polish-round-25.md) | Twenty-fifth polish round, notification levels in sight: a channel with a level of its own keeps its bell on its row, a conversation's level shows in the list (muted fades and hides its count), a timed level says until when in its tip and name |
| [0116](0116-polish-round-26.md) | Twenty-sixth polish round, search: skeleton results while searching, an empty search field offers its from: and in: filters, the opened result stays marked and the message it opens stays lit longer |
| [0117](0117-playing-now.md) | The game being played: the desktop app finds Steam's game and the user's own games, asks once before sharing, and only the name goes into presence; shown under names, on cards with how long, and in the user panel |
| [0118](0118-group-posts.md) | Group posts: a one-option poll of a game, a size counting the author (2-10) and a start now or within a week, closing two hours on; people join until it is full, in channels and group chats; the author hears of joins in the inbox under Groups |
| [0119](0119-polish-round-27.md) | Twenty-seventh polish round, emoji and reactions: "No emoji found" on one line, search and suggestions ranked by the name itself, then its start, then a later word (no mid-word matches), the pointed emoji named under the picker's grid, the user's recent reactions first in the quick row |
| [0120](0120-message-reminders.md) | Reminders on messages: kept on the server without the text and fired by a worker on every device; ready times (20 minutes to next Monday) or one's own; an amber clock on the message; a Reminders filter in the inbox and a notification even with the window focused |
| [0121](0121-scheduled-messages.md) | Scheduled messages: sealed by the author's app and kept as ciphertext until their time, then sent as the author with every check; held and sealed again by the app when the key changed meanwhile ("sent late" if no app was open); text, replies and mentions only; a split Send button with the reminder times, and the waiting ones in a strip above the composer to edit, move, send now or delete |
| [0122](0122-edit-history.md) | Edit history: each edit keeps the earlier version, sealed, in the same locked step; the author and those who may delete anyone's messages open it from "(edited)" (conversations: the author only); it goes with the message; three edits as before; amends ADR 0012 |
| [0123](0123-webhooks.md) | Webhooks: outside services post into a text channel through a secret link (hash kept, shown once, renewable); a Discord-like subset (text, name, one card); stored as sent and tagged "not end-to-end encrypted" on every post; no mentions; owner and moderators manage them in Community settings, up to 10 per channel and 30 posts a minute; amends ADR 0030 |
| [0124](0124-community-templates.md) | Community templates: four layouts (blank, gaming, study, friends) of categories and channels named in the owner's language; picked in "Create or join" with cards and ↑/↓; blank is the default and the old layout; amends ADR 0036 |
| [0125](0125-welcome-screen.md) | The welcome screen: a community's welcome text and up to 15 rules (plain, owner-set); new members accept the rules before writing or reacting (reading stays open), then pick channels and the others are muted; members already in when the first rules come are not asked; templates draft them |
| [0126](0126-stream-sound.md) | The shared screen's sound: the share asks for it (the picker decides; no voice processing, the app's own sound kept out), sent as stereo music, received only while watching that stream, with its own volume in the stream header; the LIVE menu says whether it goes; amends ADR 0026 |
| [0127](0127-watch-a-video-together.md) | Watching a video together: the host plays their own file (others choose their copy, matched by size or length) or a video sent in a chat; play, pause and position go as encrypted call data messages, only from the host; viewers follow within 1 s; it ends when the host stops, leaves or goes silent; no server change |
| [0128](0128-youtube-together.md) | A YouTube video played together: a link in the play button's menu (start time read); each person agrees before YouTube loads ("do not ask again", undone in Privacy); YouTube's no-cookie player driven by messages, without its script; the host's controls lead, viewers follow; desktop CSP allows only that frame |
| [0129](0129-desktop-ringing.md) | A call that rings on the desktop: the taskbar button flashes without taking the focus, a window in the tray comes back minimised (and goes back if unanswered), the tray's tooltip says who calls; the ring's repeats laid out on the audio clock so a hidden window keeps ringing; amends ADR 0110 |
| [0130](0130-declined-calls.md) | Declined calls are not missed: the server keeps who declined but never sends the list; only the decliner learns it ("You declined Ayşe's call", grey, not in their inbox, no notification); the caller still reads "Nobody answered"; amends ADR 0112 |
| [0131](0131-announcement-channels.md) | Announcement channels: the owner switches a text channel to one (a megaphone on its row); only moderators and the owner write there, threads and scheduled messages included (403 `announcement_only`); members read, react and vote, a note in place of the composer; a megaphone in place of the hash |
| [0132](0132-community-statistics.md) | Community statistics for the owner: the last 30 days in numbers (active members, messages per day and channel, minutes in voice per day and by hour, joins and leaves, invites people came by); voice sessions and anonymous membership changes kept 90 days; days and hours in the owner's time; single-hue columns with hover, focus and a table |
| [0133](0133-call-whiteboard.md) | A whiteboard in calls: opened from the play menu, lines as encrypted call data messages in 50 ms pieces (0-10,000 board units, 16:9); pen, eight theme-drawn colours, two thicknesses, whole-line eraser, undo (Ctrl+Z), clear and end for everyone; the drawer's name at the pen; a later joiner gets the board from the smallest id; no server change |
| [0134](0134-away-in-calls.md) | Away in calls: a personal setting (never, 5, 10 by default or 30 minutes); without speaking, push-to-talk, keys or pointer that long, the microphone goes off and others see an amber moon (`away` in the voice state and presence); the panel says why with "Turn it on"; a sign of the user ends away but the microphone stays off; nobody is moved |
| [0135](0135-whiteboard-save-and-ending.md) | Saving the whiteboard and who may end it: save as a 1920×1080 PNG in the user's theme, or send it as an encrypted picture to the call's chat; clearing and ending for everyone only for the opener and the community's owner and moderators, anyone once the opener has left; every device checks the sender's LiveKit identity, roles from the member list |
| [0136](0136-polish-round-december.md) | A polish round: the quick switcher keeps its last list and answers keys pressed at once; link previews read pages to the end of their head (2 MB), send non-ASCII links encoded, make cards for picture links and drop cards that only name the site; event sections Event/Location/Time; 4 px between community rows; channel rows in columns; no "Add friend" for friends; statistics in frames |
| [0137](0137-help.md) | The help: a ? button by the app's name and F1 open a searchable list of 36 features in four groups, each said in a line with a way there (a settings section, a page) where it has one; community settings only for their owner or moderators |
| [0138](0138-call-clips.md) | Clips: the last 30 seconds of what the user hears and says in a call, kept in memory on the device; the scissors button or Ctrl+Shift+S saves a 24 kHz mono WAV and tells the others in the call by an encrypted data message |
| [0139](0139-settings-in-one-shape.md) | Settings in one shape: words run the section's width, fields 420 px, one-piece blocks 560 px; every empty list in community settings is the empty box; one line at the slow mode box's foot; field labels in one style; the home page's ways on in the pattern's colours, the activity panel framed |
| [0140](0140-polish-inbox-and-call-list.md) | A polish round: mentions by display name in the inbox and search results; the inbox filters one sideways-scrolling row with fading ends; joining a call scrolls the channel list to its people; the friends page wide and in the middle |
| [0141](0141-turkish-polish.md) | The app in Turkish, read through: whole strings for the channel kind and for thread and direct composers (German and Russian fixed too); Turkish wording; no "−0" in statistics; the add category button at the usual size; the username button beside its field |
| [0142](0142-help-size-and-row-gaps.md) | The help dialog one size while searching, found or not; a 4px gap between stacked rows in the channel list, Home's list and the members column |
| [0143](0143-polish-gathering.md) | A polish round: the new group page in the middle with its count in line; a call's latecomer kept in sight in the channel list; the saved messages hint one sentence; the empty events dialog balanced |
| [0144](0144-polish-edges.md) | A polish round: the lobby card's margins back (a regression from 0143); settings and shortcuts fade at the foot while more is below; the sign-in card's links close under the button; the day's first message tools clear of its line |
| [0145](0145-polish-repeats.md) | A polish round on things said twice: no "0% · 0" before a poll's first vote; Catch up says "caught up" once; "New" on the day's line, in the reader's language; no Friends heading repeating its tab |
| [0146](0146-polish-words.md) | A polish round on words: the spoiler box in the reader's language; help names only the formatting there is; no empty charts before anything is written; an invite says how often it was used |
| [0147](0147-test-stability.md) | Tests that pass in any order, on a busy machine: no shared metrics row or usernames between tests side by side, times checked against a span, calls and client state cleaned up, e2e accounts swept before a run, animations waited for instead of fixed pauses |
| [0148](0148-authorization-probe.md) | Every route probed for who may use it: routes from the router, filled with a real world's ids, asked as a stranger, a member, a moderator and a blocked person, with the owner as the control |
| [0149](0149-attack-surface.md) | A smaller attack surface: the client's address read through trusted proxies only, a per-IP limit on links from emails and sign-in hand-offs, JSON bodies only, security headers on every answer, more IPv6 ranges refused for previews, webhook links opened safely, a CSP for the web build |
| [0150](0150-static-security-analysis.md) | Static security analysis: Sobelow in CI, failing on any finding; the first run's four findings reviewed (none a hole) and skipped in the code with their reasons |
| [0151](0151-call-panel-bubble-and-away-note.md) | The call panel: a pinned connection bubble closes on any other click or Escape; the away note is the panel's first row, above "Voice connected" |
| [0152](0152-polish-newest-screens.md) | A polish round on the newest screens: reminders still to come in the inbox under "Coming up"; toasts keep clear of the scheduled messages; a picture icon for a webhook's picture; "Colour" named like the overview's other parts; "Current" in edit history |
| [0153](0153-inbox-filters-in-two-rows.md) | The inbox filters in two rows of three, every one whole; the sideways-scrolling row with faded ends (ADR 0140) is gone |
| [0154](0154-narrow-window-fixes.md) | Fixes for a narrow window: Catch up's ideas wrap inside the page; Members and roles puts the tools under the name; a channel row's tools wrap under its name |
| [0155](0155-call-screens-keep-their-room.md) | The call's screens keep their room: voice panel buttons inside the panel, one row of small cards while something is on the stage, one-line room header in a narrow window, readable time on mentions; channel orders saved together no longer deadlock; end-to-end scenarios in shards |
| [0156](0156-faster-end-to-end-runs.md) | End-to-end runs in about 3.5 minutes: workers sharing one list, a bundled client, development checks at most once a second; and the faults this brought out (lost channel moves, counts after a lost connection, a growing link card, paused videos, labels of unread rows) |
| [0157](0157-long-words-and-small-windows.md) | Longer languages and small windows: panels follow the window's size, names follow the language at once, settings' sections in one row, threads by the column's width, no second Monday in the ready times, names shown as written |
| [0158](0158-a-comfortable-fit.md) | A comfortable fit: drafts kept per channel in memory only, four text sizes, roomy or compact messages, a channel list and threads that can be widened |
| [0159](0159-community-picture.md) | A community's picture: a square with round corners in place of its mark, chosen by the owner, seen by members and on invites; picture versions are never used twice |
| [0160](0160-profile-card.md) | A richer profile card: a pattern and colour to choose for the card's band and the generated picture, and a few words "about me", seen by whoever sees one's picture |
| [0161](0161-sidebar-pins.md) | Channels and people pinned to the top of the sidebar: one list under Home, seen from every community, in the user's own order, kept with the account |
| [0162](0162-media-gallery.md) | Media and files of a channel or conversation in a panel on the right: paged by the server, which knows only that a message has files, opened and sorted on the device |
| [0163](0163-small-stage.md) | A small stage: away from the call's own page, the watched screen, camera, video or whiteboard goes on in a window in a corner, the same player from page to page |
| [0164](0164-phone-layout.md) | A phone layout: four tabs at the bottom, one page at a time, a message's actions from a held finger, a one-line message box; only on narrow touched screens |
| [0165](0165-tints-and-edges.md) | Words on tints, and edges in line: inks that stay readable on a tint of their own colour in every look, a message box that grows with its lines, and aligned edges |
| [0166](0166-stage-outside.md) | The small stage outside the app: a window over other programs that the page fills itself, the picture alone with its controls on hover |
| [0167](0167-russian-headings.md) | Russian headings in Golos Text: Bricolage Grotesque has no Cyrillic letters |
| [0168](0168-people-first.md) | Home and Friends, people first: voice rooms with their faces on top, then what waits for the user or where they left off; friends as cards in their own pattern, with search and no tabs |
| [0169](0169-lost-board-messages.md) | A whiteboard that survives lost messages: who has it says so every few seconds, and who missed the opening, a line or the end is told again |
| [0170](0170-clip-notice.md) | The notice of a clip reaches everyone: each device answers it, and who has not is told again |
| [0171](0171-background-blur.md) | A blurred camera background, made on the sender's device by a model the app brings itself; the call only ever gets the finished picture |
| [0172](0172-friend-side.md) | A friend in full beside the friends: what they do, the last message, communities in common; a request is a card, those away are small |
| [0173](0173-home-cards.md) | Home as cards on one grid, as on Friends: rooms, then six places and "Show all"; events and friends around in a side at the edge |
| [0174](0174-home-mosaic.md) | A mosaic behind the greeting on Home, from edge to edge, in the theme's colours |
| [0175](0175-counted-once.md) | A message is counted once: a count from the server says how far it goes, and a live event the count has already adds nothing |
| [0176](0176-one-shape-again.md) | One shape again: one kind of heading in settings, labels equally near their fields, edges in line, a band that fills its width |
| [0177](0177-living-lobby.md) | The lobby's band seats who is in voice in its circles; rooms and channels are cards, a channel's with its newest message |
| [0178](0178-im-here.md) | "I'm here": a member says they would talk before entering a room, kept in the presence for an hour at most; others are invited to a room, never moved |
| [0179](0179-laptop-trial.md) | What a trial on a laptop found: closer spacing on a small screen, the stage's controls under the pointer, full screen closed without closing what is on, room for the chat, and links that still work |
| [0180](0180-german-russian.md) | The app in German and Russian read through: whole phrases, one name for each thing, Russian ordinals that follow the weekday, and words that fit on a laptop |
| [0181](0181-stage-by-itself.md) | A setting of the desktop app: minimised, what you watch goes to its window over other programs without taking the keyboard, and comes back with the app |
| [0182](0182-draw-on-stream.md) | Viewers draw on a shared screen with a pencil: lines and a "look here" ring that fade after five seconds, allowed or not by the one who shares, who can now see their own stream |
| [0183](0183-sturdy.md) | A failure stays where it happens: error boundaries round each part of the page and the call, workers that outlive a database that is away, limits on what one person may make, and the missing indexes |
| [0184](0184-wide-screens.md) | Wide windows: blocks side by side on Home, Friends and in the lobby, message lines of about a hundred letters, and a long community name clear of the right edge |
| [0185](0185-sturdy-again.md) | One bad device no longer ends a call for everyone; not having heard is never shown as "none", "not found" or "signed out"; reading asks again; every route is tried with nonsense |
| [0186](0186-outages-and-broken-keys.md) | The voice server away: the call says it is reconnecting and tries for five minutes; the file store away: pictures come by themselves and deleted files do not stay; a broken change of keys is taken back and whoever sent it starts over |
| [0187](0187-lighter-start.md) | The start fetches only what it shows: other pages, settings and panels come in a quiet moment, and the words, the page and who is signed in are asked for at once |
| [0188](0188-start-frame.md) | While it starts, the app shows its own frame to someone signed in, not the sign-in page; the theme is set before anything is drawn |
| [0189](0189-in-turn.md) | Requests that arrive together take turns; every live connection ends with its session, and a session with the password it was opened with; the app works in a browser that keeps nothing |
| [0190](0190-files-by-part.md) | The two largest files in parts: the styles, a file for each part of the app and the same CSS to the byte, and a channel's history, reading place, rows and composer |
| [0191](0191-members-with-changed-apps.md) | What is inside a sealed message is checked field by field when it is opened; new keys reach members only from the escrow; a live connection has a pace |
| [0192](0192-ready-channels.md) | Channels likely to be opened next are loaded ahead, into memory only; a session ended elsewhere, a removal and a deleted account leave nothing kept in the app |
| [0193](0193-after-the-fact.md) | Nothing goes on after its end: reminders ask again who may read, a tab notices another account, deleted messages leave memory everywhere, times follow the server's clock, and opened files have a limit |
| [0194](0194-more-older-unplugged.md) | Lists ask a fixed number of queries however long they are; a microphone pulled out in a call is said, and opened again when it is back; an older server signs nobody out |
| [0195](0195-midnight-two-devices-nothing-left.md) | A deletion leaves no conversation without people, and tells and deletes files only once saved; what was read or changed on one device shows on the others; an open app notices midnight |
| [0196](0196-lost-answers-other-alphabets.md) | A message whose answer was lost is not there twice; signing up tells only the owner that an address is registered; one set of rules for names in every alphabet, and search ignores marks |
| [0197](0197-the-name-stays-in-view.md) | A polish round: in a narrow header the tools used less go behind "More", so the name shows; lines with dashes or numbers in order are drawn as lists; ready times and forwarding say what is needed to tell them apart |
| [0198](0198-a-fair-share-and-made-once.md) | One account cannot take the server from the others: a limit on all it asks for, and on exports, joins and changes everyone hears of; what is made is made once though its answer is lost; a picture that is huge once drawn is not drawn |
| [0199](0199-invite-a-friend.md) | "Invite people" lists the friends who are not in the community: one press sends one of them a link of one use as a sealed direct message; invite links to this server open in the app |
| [0200](0200-calls-end-whole.md) | A call that ended leaves nothing running: its room, its encryption worker and its keys go with it; tried too: another community's things named through one's own, windows opened again and again, and answers that come in the wrong order |
| [0201](0201-what-breaks-underneath.md) | A call starts over with fresh keys, or is taken up again, when the server process behind it dies; a key store that fails, hangs or holds broken keys no longer locks the user out; long lists of people are drawn a hundred at a time |
| [0202](0202-whose-words.md) | A message carries its author sealed with its text: under another name, or never sealed, it is not shown; a busy channel left open lets the newest messages go instead of gathering them all; tried too: every server process killed in turn |
| [0203](0203-the-chosen-one.md) | The chosen one of a few is filled with the accent in every selector; every row of a person's card has an icon; a form keeps its buttons, and what went wrong, in sight at the foot of its dialog |
| [0204](0204-not-taken-over.md) | A whiteboard or video in use is not replaced by one that says it is older, and carries its opener's own name; one person's messages in a call have a pace and a board a limit; two who end the same time of a repeating event move it on once |
| [0205](0205-what-holds.md) | Nobody sees or closes a report about themselves; a timeout outlasts leaving and leaves a moderator only looking; the links of a webhook stop with a holder who is removed or banned; a request with a NUL character is refused |
| [0206](0206-half-way.md) | A voice message waits in its channel until it is sent or deleted, also when sending fails; a microphone outside a call is always let go; an upload on which nothing moves is given up; the page asks before closing over a message on its way |
| [0207](0207-the-shell.md) | Signing in with Google on the desktop hears every connection and only its own answer; the app's window shows only the app; the link that opened the app is followed once; the desktop's list of private addresses is the server's again |
| [0208](0208-nothing-in-the-way.md) | Confirming a device or a person takes one answer, and a request left open makes way; messages that must wait do not hold up others'; a deleted file cannot be put back, nor its share of the day; `in:#` finds channels in every alphabet |
| [0209](0209-in-sight-and-one-look.md) | A polish round: the box a message is edited in stays in sight; the message box's frame has the accent, so red only means a mistake; tick boxes of the app's own; room for the own name; an empty place on Home says so; one word for one thing in Turkish |
| [0210](0210-one-way-to-wait.md) | A polish round over what is seldom seen: a list on its way shows its shape, one that did not come says so the same way everywhere and is asked for again; not heard is not none; a poll marks its wrong field; sliders of the app's own; room for a whole username |
| [0211](0211-full-lists-and-large-text.md) | A polish round over long names, full lists and large text: folds measured by the text size; a crown or a shield for a role in the members' column; a header's name gives way, never its tools; slow mode's durations in every language |
| [0212](0212-it-still-holds.md) | A confirmation link asks for the password chosen at sign-up, so a click does not open an account someone else made with the address; an edit is asked the same as a new message (blocks, announcement channels); a block ends the call for the one who blocks; a group always has an owner in it |
| [0213](0213-no-way-round.md) | Slow mode keeps its own note of who wrote when, so neither sending many at once nor deleting gives a turn back; limits are asked in turn; who left first can still be banned; the invites of someone banned or removed end |
| [0214](0214-only-what-is-there.md) | Who joins a community starts caught up with it; pages are asked for by a place in time and not by a row that may be gone; after a reconnect all that is shown is read again; reminders that went off are deleted after 30 days |
| [0215](0215-an-open-app-stays-true.md) | An app left open shows what one just opened would: new names, edited and deleted messages with their quotes and previews, threads, counts, offers and the lists of moderators; whoever may see something is told that it changed, and never more than that |
| [0216](0216-a-failed-action-says-so.md) | An action that fails says so, the screen goes back to what was last saved, and what was typed stays; reactions, votes, saved messages and reminders are asked for again when no answer comes; keys and the encryption module are asked for until they are here |
