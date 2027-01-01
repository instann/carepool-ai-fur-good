# Reproduction notes

Run from `v2/vision_exp/` on the local Apple Silicon host. The Python launchers read the existing uv Python 3.12 distribution and cached wheels. All write paths are relative to this directory. The raw data, frozen R3 caches and licenses remain in their original locations. The private scratch directory contains competition imagery, weights and per-record arrays. Keep it local.

## From the frozen inputs

Use the same model snapshots as metrics.json. The download helper checks the timm repository, model-card allowlist and LFS checksum. If a snapshot changes, use the recorded revision and digest. Network and Metal access are needed for the respective stages. No network is needed for student inference.

```sh
umask 077
mkdir -p .private
chmod 700 .private
./py fetch.py conv sig swin
./cpu prepare.py
for k in paw dev exam; do node frames.mjs "$k" > ".private/${k}check.json"; done
./cpu verify_data.py
./cpu baseline.py
./py encode.py conv sig swin
./cpu heads.py conv sig swin ensemble ridge
./py neural.py mlp cnn hybrid
./cpu evaluate_edge.py
node test_rgb.mjs
node paired.mjs
```

Only after applying the predeclared gates in prereg.md, run the clean refit for an eligible winner. Do not reuse an earlier run's selection or transfer files. The timing script expects the model key followed by the fold index. Index 5 denotes a transfer fit. Check the audit before running the one-way transfer test. A reproducer using the existing completed evidence can directly regenerate the aggregate JSON with `./cpu summarize.py` without rescoring any Adoption records. For this completed run, render the Markdown with `python3 -B report.py`. The report renderer includes narrative specific to this experiment. The decoded 224 and 384 arrays were temporary. Run prepare.py again before a fresh extraction.

## Audit map

- prepare.py checks the exact train image key set and reads every JPEG with ZIP CRC validation. The ordered digest hashes the concatenated binary SHA-256 digests of those JPEGs in CSV order. It has no role in prediction.
- frames.mjs reads only frame geometry and RGB, skipping the byte-count field. It compares the R3 JS float32 outputs with every cached value. The spatial branch reuses the same bilinear 64-pixel resize, extracted verbatim. A different browser decoder or resampler can yield different RGB. Tests start from identical RGB frames.
- heads.py indexes teacher predictions by the exclusion bitmask and target fold. For outer k, target fold j uses weights trained outside {k,j}. Inner validation h further excludes h. A target sample never supplies its own teacher label. Non-training rows are NaN in the soft caches. The student grid shares one solve for hard and soft outputs by ridge linearity.
- neural.py selects the MLP epoch on the next inner fold, resets the seed and retrains on the full outer training set. The CNN schedule is fixed. Neural label loss is inverse-square-root variance weighted BCE on the 12 attributes with clipped soft scores, plus 0.16 times MSE on training-standardized popularity. Scores for review are logits. Distillation uses 65% teacher. All neural weights are signed int8 with independent output-channel scales. Convolution and batch norm are folded before rounding. Only the training portion sets scaling or class weights.
- pack.py reconstructs stored float32 parameters and signed int8 weights in NumPy float64 for comparison to JavaScript Number accumulation. Its CNN reference uses sliding windows and matrix products independently of the JS loops. Fold scoring uses quantized weights, with float32 MPS convolution for the spatial branch. The parity test compares deployment arithmetic with the independent Python deployment reference.
- bench.mjs uses the first 600 square 256-pixel RGB records in training order. The first 100 warm up each candidate. The subsequent 500 measure one complete synchronous call each, including descriptor extraction where applicable. Nearest-rank percentiles exclude disk I/O, module import, image decode, initial Canvas resizing and rendering. No phone latency is inferred.
- statistics_auc.py computes paired differences of Mann–Whitney placements with half-credit ties, normalized separately by positives and negatives. The influence values are averaged across labels before summing by frozen cluster. The variance is the sum of squared cluster totals with G/(G−1) correction. Intervals condition on the fitted OOF scores and omit retraining, model selection and multiple-comparison uncertainty.
