# ADR 0022: Typing indicator

- Status: accepted
- Date: 2026-11-29

## Context

Burak asked for a "typing…" indicator. Three choices: where it shows, what privacy it
respects, and how quickly it comes and goes.

## Decision

**Where (1B).** Above the composer of the open channel or conversation: "Ayşe is
typing…", "Ayşe and Cem are typing…", "Ayşe, Cem and Deniz are typing…", then "Several
people are typing…", after three moving dots. It floats over the composer's top left
corner, as the problem pill does on the right (ADR 0021's composer work), so neither the
messages nor the composer move when it comes and goes. In the conversation list, three
dots show next to a conversation where someone is typing.

**Privacy (2B).** Nothing is sent while the user is invisible (the client does not send,
and the server drops it anyway). Settings → Username and privacy has "Show others when
I'm typing", on by default, kept on the device. The people the user blocked never show
as typing to them; the blocked person, who is never told (ADR 0019), still sees the
other typing in a shared channel, as they see their messages there. In a conversation,
only someone who may write there signals, so a block ends it both ways.

**Timing (Burak: shorter than six seconds).** While typing, a signal goes out at most
every 1.5 s; the indicator shows for 3 s after the last signal, and ends at once when
that person's message arrives. The server passes on at most one signal a second per
channel or conversation and connection.

**Transport.** Nothing is stored. A channel signal goes over the community topic
(`typing` in, `typing` broadcast to the others there); a conversation signal goes over
the user's own topic (`typing` in, `dm_typing` to each other member's own topic).

## Consequences

- `CommunityChannel` and `UserChannel` handle `typing`; `Social.typing_targets/2`.
- Client: `typing/typingStore.ts` (who types where, the text, the throttle),
  `typing/typingSetting.ts` (the setting).
- A channel's indicator shows only while its community page is open; conversations'
  dots show everywhere while signed in.
