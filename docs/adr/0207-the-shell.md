# 0207: The desktop shell trusts only its own

Date: 2027-01-01

## Context

The seventeenth robustness round looked at the desktop shell and where services meet.

1. **Signing in with Google could hang.** The app waits on a local port for the browser, and heard one connection at a time. Browsers open connections ahead and say nothing on them; one of those kept the real answer waiting until the five minutes were over.
2. **Any page could end a sign-in.** A web page can reach local ports. A request for `/callback?error=x` was taken for the answer. A foreign code was useless without the verifier, but the sign-in was over. The listener could also send the browser on to an address in `next`, whose check a name and password in the address got past; our server had not used it for long.
3. **The window could show another site.** Nothing kept the app's window on the app: a page from elsewhere in it would look like ours.
4. **Two lists of private addresses.** ADR 0149 added the tunnels (6to4, Teredo) to the server's link previews; the desktop's own list did not have them.
5. **An old invite came back.** The link that opened the app stays its "current" one. Signing out starts the page anew, and the next person landed on it.

## Decision

**Every connection to the local port is heard on its own**, for at most ten seconds. **Only an answer with the sign-in's own challenge counts** (`state`), which the server sends back; anything else gets a 404 and the wait goes on. `next` is gone.

**The window goes only to the app's own pages** (`on_navigation`). Frames are not affected: the video player keeps its place in the content policy.

**The desktop's list is the server's** again.

**A link is followed once**, until the app closes or the user opens it again.

## What follows

An app from this version on needs a server that sends `state`: the server is updated first. Older apps ignore it.

## Tried too, and sound

Opening a link hands the address to Windows as data, never as part of a command. LiveKit's events need a signature over their exact body and an end time, and one played again changes nothing: both handlers look at who is really there. The empty window for the stage takes no address. Push-to-talk sees only the chosen keys.

One thing is known and left: an upload link stays valid for ten minutes, so someone can put another file of the same size, sealed with the same key, in the place of their own just after sending it.

## Checked by

Tests in the shell (a silent connection beside the real one, foreign callbacks, the pages allowed, the addresses), on the server and in the client. In the real app, as a build of its own: a foreign address does not open, the video's frame, a download and the app's own pages do.
