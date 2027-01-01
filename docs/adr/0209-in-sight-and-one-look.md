# 0209: In sight, and one look

Date: 2027-01-01

## Context

Another round over the whole app, this time in Turkish: about a hundred screens in both themes, among them the small windows, a call in use, every settings page, signing in and narrow windows. Two things were a matter of taste and Burak chose; the rest were plain faults.

1. **Editing the last message happened out of sight.** The box opens where the message is, and at the end of a channel it ended behind the composer: a second line could not be seen, nor what Enter and Escape do.
2. **The message box's frame had the community's colour** (ADR 0093). In a pink community that is a dark red, the same as a field with a mistake in it.
3. **Tick boxes and round choices were the browser's own**, olive grey in the dark theme beside purple panels.
4. **The user's own name was cut off** after eight letters or so in the panel at the foot of the sidebar.
5. **A place on Home without a message was an empty card.** The lobby says "No messages yet".
6. **Turkish had more than one word for a thing:** two for password, three for a direct message, two for a thread and two for a text channel. The switcher's "Recent" was just "last".
7. Smaller ones: "2 h 0 min"; "Mert Sent a file", whatever the number of files; a dot left alone at the end of a line under a poll; the invite window said "share the link" twice; the devices' list was narrower than its page; `:name:` as the example in every language.

## Decision

**The edit box stays in sight**, with the line under it: when it opens and as it grows, the list moves just enough.

**The frame has the accent, like every other field.** Red then means a mistake and nothing else. The community's colour stays on the mark before the channel's name.

**Tick boxes and round choices are the app's own**, of one family with a poll's marks: the theme's ground and a quiet edge; chosen, the accent. It is one rule in `base.css`. Where the system forces its colours, its own boxes are used.

**The three buttons beside the name are a little narrower** (28 px), which gives the name 18 px more: most first and last names fit.

**One word for one thing in Turkish:** parola, özel mesaj, başlık, metin kanalı, in the server's e-mails too.

The smaller ones are fixed in place. The dots under a poll are drawn before each part, and the one that begins a line is cut off.

## What this does not do

Messages from others still do not move the view, even at the end (ADR 0010). Emoji are still found by their English names only.

## Checked by

E2E "in sight and one look": the edit box at the end of a channel, opened and grown; the frame's colour; the tick box in five colours and both themes, with its contrast; the empty card; a first and a last name in the panel. Unit tests for whole hours and for the words on a card.
