# Carepool · Kaggle AI Fur Good

[Live demo (Cloudflare Workers + D1)](https://carepool-demo.iiinstanguanqi.workers.dev) · [App guide](app/README.md) · [Reproduction notebook](notebooks/petfinder_carepool_m4_reproducible.ipynb) · [168s Demo Video](https://youtu.be/rpiCZ9Xsd9k)

Carepool helps a shelter decide which waiting animals to review first. Staff enter verified costs B and confirmed net receipts S. The public cap stays at `max(0, B - S)`. All payments and shelter profiles in this demo are fictional.

![Carepool showing three illustrated pets and the shelter-approved RM 60 balance](app/preview_M4.png)

## Option B and the evidence

The original M1 31-day batch-MAE gate **failed**. TV2_pix reduced error by 3.81% versus M2 with a 95% improvement interval of [−2.50%, +8.38%]. The target was 5% with a positive lower bound. Option B uses tabular ranking within shelters and keeps funding decisions with people.

| Frozen historical evaluation | Result |
|---|---|
| Single-animal holdout | 2,307 listings in 861 rescuer groups |
| 30% budget replay, 75 eligible groups | core covered 44.16% of 31-day cases and 57.42% of 100-day cases |
| M2 coverage of 100-day cases at the same budget | 46.21% |
| KD_pix photo review, 12-label macro AUC | 0.7694 |
| Optional TV3_pix 100-day warning, AUC | 0.7776 |

Historical proxy care-days measure past need. They cannot establish purchased days, additional care or revenue. Medical fields show record states only. The adjusted +0.243 sterilization association may reflect reverse confounding.

The browser loads `core` (32.6 KB) and optionally `KD_pix` (102.3 KB), or 134.9 KB combined. The optional `dual_pix` bundle is 500.0 KB including the review dependencies. Photo review is free and staff can choose **Keep original photo**. A visual twin offers a story within the approved priority tier. Matching never routes funds. Only owner photos or illustrations appear on share cards.

## Run locally

Use Node 22.23.5. No package installation or keys are required.

```sh
node --test app/*.test.mjs
node app/server.mjs
```

Open [the local demo](http://127.0.0.1:8787/). Try an RM 20 gift, inspect the RM 1.60 fee and replay or refund the order under Ledger. Judge sandbox shows historical intervals and costs. [The optional study](http://127.0.0.1:8787/?study=1) compares direct, pooled and pooled-with-photo framing. Use fictional submissions only.

## Cloudflare Workers and D1

Run the tests before deployment to verify the seven static model copies. From the repository root, use a Free account and the Wrangler CLI.

```sh
cd app
npx wrangler login
npx wrangler d1 create carepool-ledger
# Replace REPLACE_WITH_D1_DATABASE_ID in wrangler.toml with the returned ID.
npx wrangler d1 execute carepool-ledger --remote --file=d1_schema.sql
npx wrangler deploy
```

Check `/api/health`. At 25,000 daily write operations the app switches to read-only mode. Check provider usage separately because counters and indexes also consume writes. Static files ship directly from `app/public`.

## Reproduce on Kaggle

Upload the notebook, attach the unpacked PetFinder.my adoption and Pawpularity training inputs and select **Save & Run All**. For distillation attach the matching offline teacher as `teacher.safetensors`. Without it the notebook labels its hard-label Ridge fallback. Five modules reproduce byte-for-byte. Pillow decoding changes the two vision exports slightly (distilled macro AUC 0.7701). The original gate still fails.

Original code is [MIT licensed](LICENSE). PetFinder.my data remain under the respective competition terms. The optional timm MobileNetV3-Small teacher is Apache-2.0. Obtain data and weights separately.
