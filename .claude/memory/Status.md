# Status: storefront-app

The project was renamed on 2026-12-29. The database, its user and the Docker project keep the name `storefront` on purpose: a new name would start an empty database.

Updated 2026-12-26. Evidence: ESTABLISHED for what tests cover, UNKNOWN for real Gmail delivery.

- Round 1 is built on branch `round-1` (local only, never pushed). Design and plan: `docs/superpowers/`.
- Tests: 8 unit, 62 integration, 21 browser, all passing. A fresh clone set up from the README can take an order.
- 2026-12-29, branch `real-products`: shop front redesigned as a lit shelf, grouped by category (8 per shelf, then "ดูทั้งหมด"). Samples are 16 real products, photos from Open Food Facts (CC BY-SA 3.0, credited), prices made up. The 8 drawn samples are archived in the dev database, not deleted.
- Waiting on the owner: Google App Password in `.env`, then one real order to confirm the email arrives (plan Task 10, step 6).
- Known small issues, not fixed: an old product or category form overwrites newer edits; phones pasted with long dashes are refused; photos over 50 megapixels get a misleading message; `order_attempts` keeps old IPs; staff must be tied to the site's shop before a second shop exists.
- Before going public: see "ก่อนขึ้นเว็บจริง" in README.
- Install with pnpm 9.15.9. pnpm 9.0.0 linked esbuild wrongly on this machine.
