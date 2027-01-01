# Carepool V2.1 · Malaysian jury demo

Use Node 22.23.5 from the project root. No npm install, credentials, external inference or payment services are required.

```sh
node --test v2/app/*.test.mjs
node v2/app/server.mjs
```

Open [the local simulation](http://127.0.0.1:8787/?lang=en). The header switches among English, Bahasa Malaysia and Simplified Chinese without reloading. A valid `?lang=en|bm|zh` overrides `carepool.lang`. User-entered names, notes and custom purposes remain as written. Use fictional, non-identifying details only. The included M4 and V2 screenshots are historical. Bahasa Malaysia copy awaits native-speaker review.

## Try the four views

- **Care fund** opens with RM 80 verified costs and RM 20 confirmed funds. A simulated RM 20 gift nets RM 20 in the verified-NGO DuitNow QR scenario or RM 18.40 by card. The decorative SVG cannot initiate a payment. Zero MDR is an assumption. [PayNet](https://knowledgebase.paynet.my/hc/en-us/articles/49584785490201-Are-There-Any-Fees) directs merchants to their acquirer for rates. FPX is comparison-only and requires a quote. Pooling gives staff one verified cap and an itemized ledger. The API defaults to card if `rail` is omitted. DuitNow requires at least 100 sen. Card charges round 3% to the nearest sen, add 100 sen and require positive net.
- **Shelter workbench** accepts up to 100 individual fictional records. Import CSV with Name, Type, Age, MaturitySize and Quantity. Split multi-animal rows manually. Only staff lock B and S. The remaining cap is `max(0, B - S)`. Notes and photos stay in this tab. Free KD_pix review allows **Keep original photo** for local matching. The original file is untouched.
- **Judge sandbox** offers local inference, historical replay, callback checks and [monthly costs](http://127.0.0.1:8787/#costs) comparing DuitNow QR, FPX and card. The fixed 1,000-MAU sensitivity uses 0.5%, 1.0% and 2.0% conversion at RM 20 per gift before reserves. **Illustrative assumption, not measured.** [M+R Benchmarks](https://mrbenchmarks.com/website-performance/) covers website visitors, a different population from monthly active users. The RM 22.50 monthly hosting floor assumes US$5 at RM 4.50 per dollar. Historical proxy care-days measure past need, never purchased days or incremental revenue.
- **Ledger** shows one credit per order and full reversals. Original fees remain expenses. SQLite upgrades old databases in a transaction, retaining history as card transactions. The identical D1 schema describes a fresh database. The local server stores its own database in `v2/app/.local/`. The default UTC write limit is 25,000 admitted operations, including retries and declines. Beyond it, POST returns 503 while reads and inference continue. This counter does not measure provider billing.

## Month-end workflow

Use one batch per reporting month. The report covers the complete selected batch. Refresh the ledger before closing the month to include activity from other devices.

- Each receipt and CSV row has the same one-based reference, including after a refund. Use the full batch and order IDs for cross-batch reconciliation. The CSV retains the original gross, fee and net alongside the current status. It uses CRLF, escapes quotes and prefixes spreadsheet formula triggers with an apostrophe.
- The browser opts into gift dates using `?dates=1`. Ordinary API responses keep their original shape. SQLite adds a nullable `ledger_events.date_utc` on startup. Older gifts retain blank dates. Existing V2 D1 databases need the same nullable column before running this code. The checked-in D1 schema is for fresh databases.
- Net available equals opening funds plus all gross gifts less gross refunds and all fees. Fees on refunded gifts are included once. Unspent cash subtracts the three staff-entered categories. Negative amounts remain visible. Spending and unrecovered fees do not change the approved cap.
- The optional LHDN 44(6) reference starts empty. It is a staff entry only and establishes no tax status. Blank references appear as optional on receipts and reports and as empty CSV cells. Reference, spend and counts persist per batch in this browser under `carepool.meta.<batchId>`. No API receives them. Staff can copy the report, download a 1080 × 680 PNG or open a WhatsApp text draft. Review the reference and purpose before sharing.

## Sharing and evidence

The optional story uses 772 visual features within the top 30% by risk, including ties. It never routes funds. The donor WhatsApp previews encode public terms and an anonymous batch link locally. Opening the WhatsApp action sends the text to WhatsApp. Loopback links only resolve on the machine hosting the demo. Donor PNGs are 1080 × 600. A cat illustration is the default. Staff and donors can select a text-only summary or a dog illustration. A donor upload enables and selects their own photo. Language changes preserve the selection. WhatsApp links contain text only. Attach the downloaded PNG manually if desired. Each referring code counts distinct browser payer tokens with settled, unrefunded gifts. Tokens approximate identity. Self-referrals, clicks, uploads and forwards earn nothing.

Startup verifies the pinned SHA-256 manifest and all seven modules against their public mirrors. Core is 32,590 B. KD_pix including base and high_pix adds 102,280 B for 134,870 B combined. Optional dual_pix includes KD_pix and totals 499,985 B, or 532,575 B with core. The sandbox loads M2 separately at 7,421 B. Browser inference costs RM 0 on the server.

M1 missed its 31-day batch MAE gate. TV2_pix improved 3.81% with a 95% interval of [−2.50%, +8.38%]. The secondary 100-day result does not change that outcome. Medical fields describe records only. The adjusted +0.243 sterilization association may reflect reverse confounding.

The consent-based study remains available under `?arm=direct|pool|photo` or `?study=1`. All arms have the same payment options. Keep synthetic tests separate from human observations. The local exporter is `node v2/scripts/export_study_summary.mjs --db v2/app/.local/carepool.sqlite`. No human trial results are reported here.
