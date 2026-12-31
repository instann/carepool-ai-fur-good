# Carepool · M5 Option B

Run `node app/server.mjs` from the project root with Node 22.23.5. Open [Carepool](http://127.0.0.1:8787/). Set `PORT` to change the loopback port. Stop with Ctrl+C. No installs, credentials or external services. All payments and the fictional shelter are simulated. [M4 preview](preview_M4.png)

- **Care fund** starts with three fictional animals, a verified RM 80 demo cap and RM 20 opening balance. The free story uses cosine similarity only within the highest-ranked 30% of the approved roster, rounded to the nearest slot with at least one and including ties. Missing photos use labeled illustrations. PNG cards draw only the owner’s image or a synthetic illustration.
- **Shelter workbench** starts with eight fictional records. Empty the draft to import just your CSV. Required columns are `Name,Type,Age,MaturitySize,Quantity`. Import adds up to 100 single pets per batch. Multi-pet records go to manual review. Use fictional profiles. JPEG, PNG and WebP are limited to 12 MiB, 24 MP and 8,192 px per side. Scaled short sides below 32 px skip review. Photos and notes stay in tab memory until reload. Keep original photo allows local matching with a scaled copy of at most 256 px per side. The original file is untouched.
- **Judge sandbox** compares live predictions, R3 historical replay, paired intervals, callback outcomes and cost scenarios. [#costs](http://127.0.0.1:8787/#costs) opens the two operating books. The assumed RM 4.50/USD paid floor is illustrative. The callback tester uses an isolated batch on the same API.
- **Ledger** reads immutable batches and receipts. The local SQLite adapter adds missing ledger columns and M5 tables to `.local/carepool.sqlite` on startup. The Worker uses D1-style prepared statements and one atomic SQL decision per callback. All amounts are integer sen. Only shelter terms and net receipts affect `max(0, B - S)`. Refunds reverse net credit and track unrecovered fees separately.

Relay URLs pin a batch before `#fund?ref=<code>`. Distinct payer tokens count once per relay while at least one qualifying settlement remains. Issuers referring themselves and missing payers count zero. Tokens simulate identity within a browser profile. They provide no real payment verification or protection against multiple identities.

## Models and evidence

Local startup checks the pinned manifest, seven SHA-256 digests and the exact public mirrors. Workers Assets serves the seven frozen modules directly. Keep the manifest outside the public directory. The donor route loads 32,590 B of tabular core. Free KD_pix loads 102,280 B including base and high_pix, for 134,870 B combined. Optional dual_pix is 499,985 B including KD_pix. With core resident the total is 532,575 B, plus 7,421 B if M2 was opened in the sandbox. Turning off warnings stops dual inference while modules remain cached.

The original M1 31-day batch-MAE gate failed. TV2_pix reduced MAE 3.81% with a 95% improvement interval of [−2.50%, +8.38%]. Option B uses within-shelter coverage to justify prioritization. The secondary 100-day endpoint does not change the gate. `public/evidence.json` contains numeric aggregates from R3, Twin and audit. R3 reports top-5% review performance without fixed score thresholds. The four cutoffs in `engine.mjs` are rank 454 descending for each signal among 9,078 nonempty R3 development vectors in `pixdev.npy`. They are ranking cues only.

## Anonymous simulation

Ordinary visits to `/` have no study UI. Use `/?study=1` for recruitment. A read-only assignment endpoint picks randomly among arms with the fewest consents. Concurrent arrivals can tie. The browser keeps a UUID, UTC cohort day, arm and consent state in `carepool.study`. Explicit `?arm=direct`, `?arm=pool` and `?arm=photo` links support testing. Switching arms explicitly starts a new session and requires fresh consent. Keep test traffic separate from recruitment.

All three use the same approved roster, RM 60 remaining and 3% + RM 1 fee. Each participant starts with an isolated copy so an earlier gift cannot exhaust the cohort's funds. Direct shows the top waiting animal, pool shows the ranked roster and photo adds a free optional story. A study relay pins the sender’s batch and preserves its settlements. A gift can proceed without opening the story.

**Start simulation** enables logging. The study endpoint accepts only the random token, fixed choices and bounded numbers. The first story choice counts, including an illustration as use or bypassing the drawer as a skip on gift. Timing runs from consent or page re-entry to the simulated receipt. A voluntary two-question quiz appears inside that receipt. A consenting browser can record a return on later UTC days through day 30. The `?return=1` test flag and relay arrivals also record day zero, excluded from days 1–7. A relay return counts a returning session once, independently of settlement-based supporter attribution. These browser sessions can be reset or duplicated. The data support descriptive comparisons only.

From the repository root, print Markdown with either command.

```sh
node scripts/export_study_summary.mjs --db app/.local/carepool.sqlite
node scripts/export_study_summary.mjs --json study_dump.json
```

The JSON input is Wrangler's `--json` output for `SELECT * FROM study_events`. Keep raw dumps out of version control. Wait for seven days of follow-up before interpreting revisit rates.

## Hosting and verification

Run `node --test app/*.test.mjs` before launch. Tests use disposable databases and an ephemeral loopback listener. Node’s experimental SQLite warning is expected. The suite checks the model mirrors, pinned synthetic Python outputs in `parity.json`, numeric evidence, D1 and asset contracts, anonymous study and exporter. In the full research workspace it also compares the original R3 lock, metrics and Twin results.

`schema.sql` and `d1_schema.sql` are identical. Apply the latter to a new D1 database. Only `/api/*` needs Worker-first routing. Static headers live in `public/_headers`. Model URLs are immutable, so use new filenames for any future model version.

`GET /api/health` reports simulation mode, read-only state and daily counters. Set `DAILY_WRITE_LIMIT` locally or in Wrangler (default 25,000, zero disables writes). One unit is a write operation admitted to a transaction, including retries and recorded declines. D1 counters and index updates may consume additional physical writes. The limit does not meter provider billing or read quotas. Use the Free plan and monitor usage. At the threshold, POST requests return 503 until the next UTC day. Batch reads and local inference remain available.
