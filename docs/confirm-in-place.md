# Confirming it's you without leaving the page

Written 27 December 2026. A sensitive change in the console asks for a sign-in from the last 8 hours
(`docs/web-sessions.md`). It used to send the operator to the sign-in page and back. The project owner asked for what
Stripe does: a dialog, answered where they are.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| C1 | The dialog is answered with a **passkey of the console's own**: Face ID, Touch ID, Windows Hello or a security key. | A passkey works only at the address it was made for, and the sign-in service has an address of its own, so its passkeys can't be asked for here. A password field would have the instance handle a password, which it never does. A Google sign-in refuses to be shown inside another page, and a popup is a new tab on a phone. |
| C2 | It **confirms, and never signs anyone in**. It is asked for only inside a session that already stands, and only that person's own passkeys count. | A new way to confirm must not be a new way in. |
| C3 | Someone with no passkey here goes to the sign-in page as before. Once their change is made they are offered to set one up. "Not now" is kept for a week in that browser. | Nobody is stopped at a set-up step while they are trying to do something else. |
| C4 | Setting one up needs the **provider's** sign-in from the last 5 minutes, as adding a phone does. A confirmation with a passkey doesn't count towards that. | Otherwise someone at an unlocked browser could add their own finger, or one passkey could make another. |
| C5 | A confirmation counts for 8 hours on that browser session, in a column of its own (`browser_sessions.confirmed_at`). Joining the team and adding a phone still read only the provider's sign-in. | Same window as before. It can't be mistaken for a sign-in. |
| C6 | The confirmation is **for the change on screen**. The challenge is random, works once, lasts 5 minutes, and names the session and the paused change. If another tab paused a different change since, it is refused. | What is confirmed is what was read. |
| C7 | The device must check the person (`userVerification: required`), not only be present. | An unlocked laptop alone isn't proof. |
| C8 | "Confirm another way" is always there and opens the sign-in page. | A new phone, a lost passkey, a browser without them. |
| C9 | A change that is asked about once more after the sign-in page (a refund, a reset) isn't asked about twice here. Its question is in the dialog. | No time has passed since it was pressed. |
| C10 | Each person sees and removes their own passkeys on Your account, Security, under "Confirming changes" (on System until later the same day). Set up is there too. Adding and removing are in the console's record. Deleting an account deletes them. | A lost device has to be removable. |
| C11 | **Try it** asks for the passkey and says it worked. It confirms nothing: no change, and not that its person was here lately. Its challenge has a purpose of its own, so an answer to one can't be used for the other. | Someone can see it work before a change depends on it. |

Only a public key is kept, so a copy of the database confirms nothing. Passkeys belong to an address: an instance that
moves to its own domain asks its operators to set them up again, and sends them to the sign-in page until then.

## How it works

1. `change()` keeps the refused change, as before. If the person has a passkey for this address it sends the browser to
   the page it is already on, and the console's layout finds the change waiting.
2. `PausedChange` puts the dialog over the page. The page under it starts afresh, so no half-finished form is left behind.
3. The browser answers the challenge. `confirmChangeAction` checks it, notes `confirmed_at` and marks the change confirmed.
4. The change is carried out by the same `finishPausedChange` a return from the sign-in page uses.

Next.js tells the button that was pressed that its action was thrown out. That isn't a failure, so nothing is said of it:
whatever waits on a change waits with `answered` (`packages/ui`), and what outlives the page, as the bell and the chat do, asks `isLeaving`.

`lib/passkeys/` holds the rules. The checking itself is `@simplewebauthn/server` (MIT).
