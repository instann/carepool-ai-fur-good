# Carepool V2 · Kaggle AI Fur Good

[Live demo (Cloudflare Workers + D1)](https://carepool-demo.iiinstanguanqi.workers.dev) · [App guide](app/README.md) · [Reproduction notebook](notebooks/petfinder_carepool_m4_reproducible.ipynb) · [Distillation Pruner Audit](vision_exp/report.md) · [Demo Video](https://youtu.be/rpiCZ9Xsd9k)

Under a fixed budget covering only **30%** of waiting animals, Carepool's browser-edge ranking reaches **57.4%** of 100-day chronic stays, compared with **14.6%** under popularity selection (**3.9×**) and **30.4%** under uniform selection. Carepool reads PetFinder.my's existing listing fields as-is without schema changes and can be embedded on a rescuer page; either PetFinder.my or the individual shelter operates the pool. All payments, DuitNow QR frames, and shelter profiles in this demo are fictional simulations.

![Carepool V2.1 trilingual Malaysian Care Fund with 3-channel net comparison](app/preview_V2.png)

## What is new in V2.1

- **Channel-Specific Malaysian Checkout (DuitNow QR / FPX / Card)**: Displays side-by-side net receipts for the same gift—**DuitNow QR** (watermarked non-scannable demo; verified NGO merchants typically zero MDR subject to acquirer confirmation), **FPX** (per acquirer quote), and **Card** (illustrative `3% + RM 1.00`). Pooling's core value is **human-approved spending caps and line-by-line traceable reporting**, not saving card fees.
- **Month-End Bank Statement Reconciliation CSV**: Every simulated receipt carries a deterministic unique reference (`CP-<batch>-<seq>`). One click exports an RFC-4180, formula-safe CSV (`Date_UTC`, `Reference_No`, `Batch_ID`, `Order_ID`, `Rail`, `Gross_RM`, `Fee_RM`, `Net_RM`, `Status`, optional `LHDN_44_6_Ref`) ready for line-by-line bank reconciliation.
- **Trilingual Monthly "Where Donations Went" One-Pager**: Auto-aggregates ledger gross/fees/net with shelter-entered category spend (medical, food, sterilization) and pet outcomes into a shareable WhatsApp text preview + `1080×680` PNG card, plus an optional blank-by-default **LHDN 44(6)** approval reference field (never fabricated or assumed).
- **Trilingual UX & Cultural Sensitivity (`EN` / `Bahasa Malaysia` / `简体中文`)**: Instant header switcher (`?lang=en|bm|zh`), explicit note that Bahasa Malaysia copy awaits native-speaker review, manual species/card-only selector on share cards (cat default, text-only fund summary, manual dog, or donor's own photo — never competition photos), and **0 px horizontal overflow** at 390 px across all 12 view × language states.
- **Per-1,000-MAU Fundraising vs. Cost Sensitivity**: Live sensitivity table at `0% / 0.5% / 1% / 2%` illustrative conversion (`assumption, not measured`) against RM 0 inference and Cloudflare Free hosting (`DAILY_WRITE_LIMIT = 25,000`).
- **Frozen Byte-Identical Browser Models**: `core (32.6 KB) + KD_pix (102.3 KB) = 134.9 KB` + lazy-loaded 100-day alert (`500.0 KB`) remain byte-identical with SHA-256 startup verification. Our offline multi-teacher distillation audit (`vision_exp/report.md`) pruned all sub-150 KB candidates that missed the `+0.010` CV gate without touching Adoption holdout.

## Run locally

Requires Node 22. Zero npm runtime dependencies or API keys needed.

```sh
node --test app/*.test.mjs
node app/server.mjs
```

Open `http://127.0.0.1:8787/` (or `?lang=bm`, `?lang=zh`, `?arm=photo`). Per Competition FAQ #772118 advising against contacting Malaysian shelters for testing, no live rescue pilot or human trial was run; the 35 automated tests (including 1,200 concurrent ledger requests + 400 post-reopen retries), reconciliation CSV, and 3-arm sandbox are ready for supervised evaluation.

## Cloudflare Workers and D1

```sh
cd app
npx wrangler login
npx wrangler d1 create carepool-ledger
# Replace REPLACE_WITH_D1_DATABASE_ID in wrangler.toml with the returned ID.
npx wrangler d1 execute carepool-ledger --remote --file=d1_schema.sql
npx wrangler deploy
```

## License

Original code is [MIT licensed](LICENSE). PetFinder.my datasets remain under Kaggle competition terms. All offline vision teachers are MIT or Apache-2.0 (`vision_exp/report.md`); no CC BY-NC weights were used.
