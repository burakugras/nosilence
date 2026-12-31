# 0203: The chosen one, and what was cut off

Date: 2027-01-01

## Context

Another round over the whole app: 41 screens in both themes, at 1280 by 800. Two things were a matter of taste and Burak chose; the rest were plain faults.

1. **The chosen one of a few looked different from place to place.** The GIF window's tabs were filled with the accent, while the inbox's filters, the media gallery's tabs, the notification durations and the reports' two lists had a raised white box, which on a white panel hardly shows.
2. **In a member's card some rows had an icon and some had none**, so the words did not start at one line.
3. **On a window 800 px high, "Create event" was cut off.** The whole dialog scrolled, its buttons with it. What went wrong was said below the buttons, further out of sight still.
4. Smaller ones: a tick box's explanation wrapped early although there was room; the drag handle touched the channel's icon; the members' table stood tight under its title; the three choices of who takes a community over had three widths.

## Decision

**One look for the chosen one:** filled with the accent, softly, in every selector. It is one rule in `call.css`; the others no longer have their own.

**Every row of a person's card has an icon.** Blocking gets its own, a person with a cross, so it does not look like a ban (which takes someone out of a community).

**A form's buttons stay at the foot of its dialog** while the fields scroll by above them. This holds for every dialog that is a form with such a row: events, group posts, polls, forwarding and reports. What went wrong is said in that row, over the buttons, where it is seen wherever the form has been scrolled to.

The smaller ones are fixed in place.

## What this does not do

The question dialogs ("are you sure?") and the welcome steps keep their buttons after their text: they are read to the end first.

## Checked by

E2E "chosen and cut off": the filled look and its contrast in five colours and both themes, an icon on every row of the card, the buttons, the line being written and the message in sight at 800 and 560 px, and the three choices in one line at one width.
