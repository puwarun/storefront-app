# Status: storefront

Updated 2026-12-26. Evidence: ESTABLISHED for what tests cover, UNKNOWN for real Gmail delivery.

- Round 1 is built on branch `round-1` (local only, never pushed). Design and plan: `docs/superpowers/`.
- Tests: 8 unit, 62 integration, 21 browser, all passing. A fresh clone set up from the README can take an order.
- Waiting on the owner: Google App Password in `.env`, then one real order to confirm the email arrives (plan Task 10, step 6).
- Known small issues, not fixed: an old product or category form overwrites newer edits; phones pasted with long dashes are refused; photos over 50 megapixels get a misleading message; `order_attempts` keeps old IPs; staff must be tied to the site's shop before a second shop exists.
- Before going public: see "ก่อนขึ้นเว็บจริง" in README.
- Install with pnpm 9.15.9. pnpm 9.0.0 linked esbuild wrongly on this machine.
