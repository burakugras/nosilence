# 0212: It still holds

Date: 2027-01-02

Amends: [ADR 0003](0003-accounts-and-sessions.md) (confirming an email), [ADR 0015](0015-friends-and-conversations.md) (who may remove people from a group)

## Context

A nineteenth round for sturdiness asked three things: does a block really hold, can the rules of a channel be passed another way, and do the ways into an account weaken each other. Each flaw was made to happen first.

1. **Someone else's account behind one's own address.** Anyone can sign up with an address that is not theirs. If the owner of the address clicked the link in the email, the account was confirmed with the password its maker chose. If they then signed in with Google, they were in that same account, and so was its maker, who could open its keys too.
2. **New words past a block.** Writing to someone who blocked you was refused, but editing an old message was not: three times for each message ever sent, and the one who blocked got the new text at once.
3. **New words in an announcement channel.** Members could still edit what they wrote before the channel became one. Their typing showed there as well.
4. **A block during a call.** The call went on, and a call that rang kept ringing. Whoever was blocked could come into it.
5. **A call that began before someone came into the group** was not shown to them, and they could not join it.
6. **A group whose creator left** had nobody who could remove people from it, for good.
7. **A reply, once edited, no longer counted** as a mention of the person it answers: their badge went down by one they had not read.
8. **More than five pins**, with requests sent together.

## Decision

**The link and the password.** The page of a confirmation link says for which address the account is, and asks for the password chosen at sign-up; then it signs in with it, so there is no step more than before. The link shows that the address is theirs, the password that the account is. Whoever did not sign up does not know it: the account stays closed, and Google or "Forgot your password?" makes it theirs without the old password. Burak chose this over a button that only asks "was it you?" (pressed without thinking, it opens the same door) and over dropping the password at the first Google sign-in (people who did choose it would lose the way to their keys).

**An edit is writing.** It is asked the same as a new message: a block, an announcement channel, a timeout, the rules. Where one cannot write, the app does not offer it. Deleting one's own words stays possible everywhere.

**A block ends the call for the one who blocks**, in its room as well, and their app leaves it without a panel to close; the other one sees them gone, as when someone hangs up, and is not told why. Joining asks the same as calling.

**A group always has an owner in it**: when they leave, whoever has been in it longest. Groups without one got theirs with the migration. The mark in the group's list says "owner" now, not "creator".

**The rest**: people added to a group hear of the call going on; an edited reply keeps whom it answers; pins take turns (ADR 0189).

## What follows

Someone who forgot the password between signing up and opening the link sets a new one by email, which confirms the address as before. Links sent before this change work, and ask for the password.

## Tried too, and sound

Against a block: requests, opening a conversation, reactions, votes, pins, typing, mentions and replies, notices, scheduled messages. Against a channel's rules: threads, polls, scheduled messages. Into an account: the state, nonce and PKCE of Google sign-in, the desktop hand-off, reset links used once, a password changed during a sign-in, Google for an address that was never confirmed.

## Checked by

Server tests, one for each flaw, seen failing on the old code. Client tests of the confirmation page and of the edit button. In the browser (scenario 137): a sign-up finished with a wrong and then the right password, an edit in a channel that becomes an announcement one, and a block in the middle of a call; seen failing with each fix taken out.
