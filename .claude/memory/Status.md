# Status: storefront-app

The project was renamed on 2026-12-29. The database, its user and the Docker project keep the name `storefront` on purpose: a new name would start an empty database.

Updated 2026-12-29. Evidence: ESTABLISHED for what tests cover and for Gmail delivery.

- Round 1 is merged into `main` . Design and plan: `docs/superpowers/`.
- Tests: 12 unit, 86 integration, 25 browser, all passing. A fresh clone set up from the README can take an order.
- 2026-12-29, merged into `main`: shop front redesigned as a lit shelf, grouped by category (8 per shelf, then "ดูทั้งหมด"). Samples are 16 real products, photos from Open Food Facts (CC BY-SA 3.0, credited), prices made up. The 8 drawn samples are archived in the dev database, not deleted.
- Email works: on 2026-12-29 the new, edited and cancelled alerts for test order 261229-NVPJ all reached the owner's inbox. That order had made-up customer details and is cancelled.
- The owner has a back office account (2026-12-29). Test order 261229-39XH is open for them to practise on.
- 2026-12-29, merged into `main`: accepting an order takes stock from `stock-app`, cancelling gives it back. Matching half is on `main` in `~/Desktop/stock-app` (GitHub: stock-platform, public). Designs: `docs/superpowers/specs/2026-12-29-stock-link-design.md` here and `2026-12-29-shop-link-design.md` there. The 16 samples are linked to the trial business "ร้านชำตัวอย่าง" in stock-app (made-up amounts). stock-app on port 3300 runs a production build: rebuild and restart it after changing its code.
- 2026-12-29: customers cannot order more than stock-app has (asked live, up to 3 seconds; no answer means no limit). Nothing is reserved, so accepting checks again.
- Stock link, known and left: a key can return another shop's order within the same business if it knows the order id; the settings page does not mark a key whose creator lost access.
- Going live was called off by the owner on 2026-12-29. The preparation stays on branch `go-live`.
- GitHub: public repo `storefront-app`, to show the project. Commits must use the personal address set in this repo's git config. `go-live` is not pushed.
- Known small issues, not fixed: an old product or category form overwrites newer edits; phones pasted with long dashes are refused; photos over 50 megapixels get a misleading message; `order_attempts` keeps old IPs; staff must be tied to the site's shop before a second shop exists.
- Before going public: see "ก่อนขึ้นเว็บจริง" in README.
- Install with pnpm 9.15.9. pnpm 9.0.0 linked esbuild wrongly on this machine.
