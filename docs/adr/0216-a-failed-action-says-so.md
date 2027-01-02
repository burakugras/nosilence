# 0216: A failed action says so

Date: 2027-01-02

Amends: [ADR 0185](0185-sturdy-again.md) (more places where not having heard was taken for "there is none"), [ADR 0191](0191-members-with-changed-apps.md) (when keys are asked for again), [ADR 0196](0196-lost-answers-other-alphabets.md) (which changes are asked for again)

## Context

A twenty-third round for sturdiness asked one thing: when an action fails, does the app say so, does the screen go back to what is true, and is what was typed still there? Every request that changes something was followed to the places that send it, and those which looked wrong were tried in the running app, with the request refused, its answer lost or no connection.

**Messages that could not be read**

1. The encryption module, the largest file of the app, was asked for once. If it did not come, the failure was kept: no message opened and none could be sent until the app was loaded anew.
2. Keys of a community or conversation that could not be had (the server busy, the module missing) were not asked for again. The messages said they waited for a key, which nobody would bring.

**Silent**

3. Withdrawing an offer of ownership, cancelling a reminder from the inbox, opening a conversation from the quick switcher and sending the confirmation email again: when it failed, nothing was said.
4. So with every button that copies: the link of an invite or a webhook, which is shown only once, the recovery codes, the username, a message. Whoever pressed it would paste something older.

**A screen that was not true**

5. Of two votes, reactions or choices made quickly, both refused, the first stayed on the screen. What it went back to was what had been shown before the second press, not what had been saved.
6. A saved message or a reminder that was refused took back the others saved in the meantime.
7. A reaction or vote that arrived, with its answer lost, was taken off the screen while everyone else saw it.
8. A place taken off the sidebar with no connection stayed away, since the list could not be loaded again either.

**What was typed**

9. The new name of a channel, category or webhook was gone once it could not be saved: the box had closed already.
10. The friend chosen for a group was no longer chosen after adding them failed.

**Not heard, taken for no**

11. An invite opened while signed out was forgotten if the server could not be asked about it, and did not open after signing in.
12. A first sign-in with Google was called expired, and the inbox said there was nothing under Reminders.
13. The offer of ownership went from the screen of who was to answer it.
14. The list of emoji, like the encryption module, was not asked for again once it had failed: the picker went on loading.

## Decision

**A choice shown at once goes back to what was last saved** (`data/atOnce.ts`), not to what the screen showed before. Choices about one thing are sent one after the other, so the last one chosen is the last one saved, and one still on its way stays on the screen. Only that one thing goes back: what others did meanwhile stays.

**Setting something to a value is asked for again when no answer comes.** Reactions, votes, saved messages and reminders are the same however often they are set, so they are asked for like reading is (ADR 0196). A short restart of the server is not noticed.

**A box that is edited in place stays open until what it holds is saved.**

**Copying goes through one function** (`ui/copyText.ts`) which says when the browser refuses.

**Keys that could not be had are asked for again until they are here,** after 3, 8 and then every 20 seconds, each app at a moment of its own, and the messages open by themselves. Where the server refuses (no longer a member) nothing is asked again. Nothing else changes about who gets which key.

**Code that is fetched when needed never keeps a failure.** The next to need it asks anew.

## Tried too, and sound

- In the code: creating and renaming communities, groups, emoji, stickers and sounds; events; the word filter; bans, timeouts and reports; the profile, status, username and password; two-step verification; forwarding to several places, of which some fail; editing a message: each says why, and keeps what was typed.
- The choices in settings that are saved as they are made (ADR 0081) go back and say so.
- Declining a call goes unsaid when it fails: the card is gone, and the ringing ends by itself.

## Consequences

- With no connection, a reaction takes about two seconds to go back, since it is asked for three times.
- A new name closes its box only once the server has it, a moment later than before.
