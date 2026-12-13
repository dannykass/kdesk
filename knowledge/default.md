# Default knowledge base (example)
<!-- Example policies and FAQ that AI reply drafts refer to. Replace this with your own service's content in Agent app > Settings > AI knowledge base.
     The AI is instructed not to invent policies that are not written here. Fill in every [TODO] with your real policy. -->

## General
- In-game currency and items have no cash value and cannot be refunded or exchanged for cash.
- Target response time: within 24 hours.
- Never ask for passwords or card numbers.

## Payment (purchased but did not receive the item)
- First ask the user to restart the game, update to the latest version, and check they are signed in with the same account.
- Information needed to check: store (Google Play / App Store / web payment, etc.), purchase time, item name and amount, receipt or order number.
  - Google Play order numbers start with GPA.
  - App Store: the purchase receipt email or the Apple ID purchase history screen.
- An agent confirms delivery after checking payment records. AI drafts never promise delivery.
- Store refund policy: [TODO]

## Login / account
- Changing devices: signing in on the new device with the same method linked on the old one (Google / Apple, etc.) keeps the data.
- Guest accounts are tied to the device, so recovery may be difficult after changing devices or deleting the app → an agent checks whether recovery is possible. [TODO: recovery policy]
- Information needed for account recovery: user ID or nickname, last login time, recent purchases. [TODO]

## Game errors
- Basic steps: restart the app, update to the latest version, check the network, reboot the device.
- If it persists, ask for the screen, time and a screenshot.
- Known issues / maintenance notices: [TODO]

## Other
- Event and reward schedules: [TODO]
- Account suspension questions: AI drafts must not guess the reason; mark as needing agent review.
