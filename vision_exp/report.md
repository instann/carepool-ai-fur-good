# Carepool V2 · Lever 2
## How much of a stronger vision teacher reaches a 150 KB browser model?

**PRUNED: RETAIN R3 KD_pix (102.3 KB)**

The best student reached **0.778734** macro AUC and **0.871687** mean intake AUC. It missed the two cutoffs by 0.000666 and 0.006813. At the same 495 review slots it retrieved three fewer blurred images than R3. No replacement was promoted. The historical Adoption outcomes were left out of candidate evaluation.

### 1 · Teacher benchmark

| Model | Macro | Four flags | Collage | Info | Occlusion | Blur | P@5% | RMSE | ρ |
|:---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| MobileNetV3-S control | 0.858889 | 0.916648 | 0.984586 | 0.954189 | 0.928739 | 0.799081 | 36.77% | 19.1528 | 0.3182 |
| Swin-B 384 | 0.917096 | 0.952593 | 0.992497 | 0.992299 | 0.963511 | 0.862065 | 49.29% | 18.2531 | 0.4286 |
| ConvNeXt-S 384 | 0.913731 | 0.949655 | 0.992634 | 0.985785 | 0.954885 | 0.865317 | 52.73% | 18.1080 | 0.4241 |
| SigLIP-B 224 | 0.944081 | 0.953662 | 0.994496 | 0.994701 | 0.965693 | 0.859759 | 51.31% | 17.7901 | 0.4609 |
| Three-teacher mean | 0.948829 | 0.965522 | 0.995476 | 0.996067 | 0.972383 | 0.898161 | 58.38% | 17.5519 | 0.4783 |

The ensemble averaged three independent ridge predictions with equal weights. SigLIP led individual teachers on macro AUC. ConvNeXt led on Blur. Combining them with Swin reached **289/495** Blur hits, 100 more than the frozen student. For Pawpularity, the pooled out-of-fold Spearman correlation rose from 0.3182 for MobileNet to 0.4783 for the ensemble. This experiment uses generic pretrained backbones with locally fitted heads. It makes no claim to reproduce a medal-winning competition submission.

### 2–5 · Distillation and capacity

| Model | Macro | Four flags | Collage | Info | Occlusion | Blur | P@5% | RMSE | ρ |
|:---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Hard labels only | 0.757231 | 0.862377 | 0.983460 | 0.890950 | 0.806290 | 0.768806 | 36.57% | 20.6737 | 0.1206 |
| R3 KD_pix | 0.769367 | 0.868471 | 0.984894 | 0.894380 | 0.815913 | 0.778699 | 38.18% | 20.4343 | 0.1338 |
| Matched ridge | 0.769087 | 0.868233 | 0.984398 | 0.894863 | 0.813194 | 0.780478 | 37.98% | 20.4457 | 0.1361 |
| Nested ridge | 0.778734 | 0.871687 | 0.984219 | 0.895533 | 0.814510 | 0.792486 | 37.58% | 20.3442 | 0.1387 |
| Int8 MLP | 0.773233 | 0.866009 | 0.981934 | 0.886083 | 0.812114 | 0.783905 | 38.79% | 20.3910 | 0.1309 |
| Int8 TinyCNN | 0.699993 | 0.777154 | 0.941040 | 0.829308 | 0.723885 | 0.614382 | 13.54% | 20.5509 | 0.0547 |
| Equal hybrid | 0.768994 | 0.855328 | 0.976513 | 0.882488 | 0.800294 | 0.762015 | 34.75% | 20.3911 | 0.1298 |

| Student | Δ macro [95% CI] | Δ flags [95% CI] | Blur hits / 495 |
|:---|---:|---:|---:|
| Matched ridge | -0.000280 [-0.001674, +0.001114] | -0.000238 [-0.001364, +0.000887] | 188 |
| Nested ridge | +0.009366 [+0.003873, +0.014860] | +0.003216 [+0.000866, +0.005565] | 186 |
| Int8 MLP | +0.003866 [-0.000504, +0.008236] | -0.002462 [-0.005887, +0.000963] | 192 |
| Int8 TinyCNN | -0.069374 [-0.078061, -0.060687] | -0.091317 [-0.099612, -0.083023] | 67 |
| Equal hybrid | -0.000373 [-0.005695, +0.004948] | -0.013144 [-0.017451, -0.008836] | 172 |

- **Round 2, teacher replacement.** At fixed λ = 0.1 and α = 0.45, the stronger teachers gained 0.089940 macro AUC over the matched MobileNet control. Switching soft targets alone changed the student's macro AUC by −0.000280. For scale, frozen KD already gains 0.012136 over the hard-label control. The original offline teacher headline used a different head selection protocol. This control uses the λ actually used to create R3 soft targets.
- **Round 2, inner selection.** The nested student improved in all five folds on within-fold macro AUC. Its pooled gain was +0.009366. The 95% interval includes +0.0100, but promotion uses the observed score. All 65 inner selections chose α ≥ 0.65. The label-specific choices and individual fold AUCs are in [metrics.json](metrics.json).
- **Round 3, nonlinear descriptor model.** A 1,372 → 40 → 13 MLP used clipped training-standardized features, layer normalization, ReLU, dropout and a linear skip. Inner validation chose epochs 15, 14, 14, 12 and 8. It retrieved 192 blurred images, three more than R3, while Info dropped 0.00830 and Collage dropped 0.00296. Both exceed the 0.002 guardrail.
- **Round 4, spatial model.** A 64 × 64 RGB stem and three depthwise-separable blocks with 16 → 32 → 64 → 80 channels pooled global, central and maximum responses. After 14 fixed epochs, Blur AUC fell to 0.614382. This is consistent with lost detail at low resolution. Resolution, architecture and optimization changed together, so this result cannot isolate their individual effects.
- **Round 5, equal fusion.** Averaging the quantized MLP and CNN logits and popularity predictions improved on the CNN alone. It fell below R3 on both primary scores. There was no outer-fold tuning of the weights.

### Where the signal was lost

| Attribute | Positives | R3 | Teachers | Nested ridge | Δ vs R3 | Teacher gap |
|:---|---:|---:|---:|---:|---:|---:|
| Subject Focus | 274 | 0.84719 | 0.94074 | 0.87382 | +0.02663 | 0.06692 |
| Eyes | 7658 | 0.65075 | 0.88843 | 0.65458 | +0.00383 | 0.23385 |
| Face | 8960 | 0.65616 | 0.92150 | 0.66944 | +0.01328 | 0.25206 |
| Near | 8540 | 0.84521 | 0.96103 | 0.84660 | +0.00140 | 0.11443 |
| Action | 99 | 0.50010 | 0.86827 | 0.56190 | +0.06180 | 0.30637 |
| Accessory | 672 | 0.69543 | 0.96722 | 0.69260 | -0.00283 | 0.27462 |
| Group | 1282 | 0.75035 | 0.98650 | 0.74593 | -0.00442 | 0.24058 |
| Collage | 492 | 0.98489 | 0.99548 | 0.98422 | -0.00067 | 0.01126 |
| Human | 1648 | 0.81332 | 0.99016 | 0.81318 | -0.00015 | 0.17698 |
| Occlusion | 1705 | 0.81591 | 0.97238 | 0.81451 | -0.00140 | 0.15787 |
| Info | 607 | 0.89438 | 0.99607 | 0.89553 | +0.00115 | 0.10053 |
| Blur | 698 | 0.77870 | 0.89816 | 0.79249 | +0.01379 | 0.10568 |

**The macro improvement is concentrated.** Action has only 99 positives. Its +0.061801 change supplies +0.005150 of the +0.009366 macro gain, about 55%. Excluding it as a descriptive sensitivity check leaves +0.004600 across the other eleven labels. Action's own paired interval spans zero. The official gate includes all twelve labels.

**Intake review tells a different story.** Nested ridge gained 0.013787 on Blur, but top-5% precision fell from 38.18% to 37.58%. Occlusion slipped by 0.001404. Both Collage and Info stayed within tolerance. The review rule requires improvement on both Blur and Occlusion. A higher whole-ranking AUC need not improve precision at a fixed workload.

**The limiting factor in these trials was converting semantic information to edge scores.** The teacher ensemble beat nested ridge by 0.170095 macro AUC. Large gaps remain on Group, Face, Eyes and Accessory. On Collage the gap was only 0.01126. The teacher swap at fixed student settings is the cleanest evidence here. Neither the tested nonlinear descriptor model nor this small spatial model closed the semantic gap. These results do not establish an upper bound for all small architectures.

### 6 · Standalone edge audit

| Bundle | Bytes | p50 ms | p95 ms | Rotating p50 | Rotating p95 | Max abs. error |
|:---|---:|---:|---:|---:|---:|---:|
| R3 KD_pix | 102,280 | 8.417 | 10.870 | 7.344 | 11.440 | 2.06e-13 |
| Matched ridge | 102,280 | 7.219 | 8.585 | 7.376 | 11.589 | 2.7e-13 |
| Nested ridge | 102,280 | 7.419 | 8.768 | 7.206 | 11.526 | 2.27e-13 |
| Int8 MLP | 120,969 | 8.296 | 9.217 | 7.805 | 11.321 | 7.11e-15 |
| Int8 TinyCNN | 22,448 | 3.457 | 3.939 | 3.156 | 4.779 | 1.24e-14 |
| Equal hybrid | 142,141 | 10.557 | 13.908 | 10.783 | 16.216 | 1.42e-14 |

Node v22.23.5 on Apple M5, one synchronous call per predecoded 256 × 256 RGB frame, 100 warmups and 500 measurements per model. The first run timed each model in sequence. A second run rotated the order on each frame to check sensitivity to machine load. CPU load was elevated. The two results are reported separately. **Only the CNN stayed below 10 ms p95 in both runs.** R3 also exceeded 10 ms in both, so retention does not certify current latency. Prior R3 timings used a different workload.

The R3 row uses the frozen transfer weights. Candidate rows are private outer-fold-0 prototypes. Bundle sizes count all required JS and uncompressed embedded weights. Ridge includes both R3 helpers. Neural bundles inline their pixel code. The CNN uses only the original 64-pixel resampling routine. The MLP and hybrid include the high-resolution extractor. No external runtime, JPEG length, file metadata or pretrained teacher is needed at inference. Input geometry follows the R3 Canvas contract.

Parity covers 6,500 scalar predictions per bundle. Python uses stored float32 coefficients or int8 weights with float32 scales and float64 accumulation to match JS Number arithmetic. The timing excludes disk access, module setup, decoding, initial Canvas resizing and rendering. The adapter also passed 100 synthetic comparisons with changing byte metadata. These checks do not measure mobile browser decoder differences.

### 7 · Adoption transfer withheld

The 8,848-image mask matched the frozen digest and preserved cluster membership. The original R3 transfer fit reproduced the frozen coefficient matrix exactly. No new student qualified for a clean refit or Adoption evaluation. Transfer non-regression is **untested**. The following AUCs are frozen R3 references only.

| Endpoint | Dev OOF · 9,258 | Full · 2,307 | Deduplicated · 2,086 |
|:---|---:|---:|---:|
| TV2_pix · 31 days | 0.692979 | 0.731963 | 0.727903 |
| TV3_pix · 100 days | 0.751594 | 0.777619 | 0.785729 |

### 8 · Pruner audit

Promotion required a ≥0.0100 gain with a 0.7794 macro floor or a 0.8785 four-flag floor plus the flag safeguards, followed by the byte, latency, parity and transfer checks. The exact R3 flag mean is 0.868471396 from the four unrounded AUCs. The brief quoted 0.868473. We retained the stated 0.8785 floor. All five candidates failed CV. No additional tuning or historical feedback followed. The frozen 102,280-byte model remains unchanged.

### Data, exclusion rules and uncertainty

The official ZIP supplied all 9,912 JPEGs and train.csv in CSV order. Teachers saw full frames resized directly to their native input sizes with Pillow bicubic sampling and model-specific normalization. Inference used fp16 on Apple MPS. No teacher was fine-tuned. The exact frozen 9,885 clusters occupied folds of 1,983, 1,983, 1,982, 1,982 and 1,982 images. R3 per-label AUCs were reproduced. Dropping zero-based columns 776 and 777 left 1,372 descriptors. Recomputing JS features from the frozen frames yielded zero mismatches on all 21,477 rows, including 180 missing dev and 55 missing historical photos.

All ridge moments came from the current fit subset. Outer test folds were absent from teacher and student training. Soft targets additionally excluded their own fold. Inner model selection also excluded its validation fold. Ridge searched α ∈ {0.45, 0.65, 0.85, 1} and λ ∈ {0.01, 0.1, 1, 3} by inner AUC per attribute and MSE for popularity. Both neural students used α = 0.65, weighted BCE and popularity MSE. Quantized neural weights were used in CV. The spatial CV convolution used float32 on MPS. Deployment parity used an independent NumPy implementation.

Macro and review AUCs average pooled OOF label AUCs. P@5% uses 99 slots per fold with stable ranking. RMSE and Spearman ρ cover the pooled popularity predictions. Intervals use paired AUC placements aggregated by cluster, conditional on these fitted predictions. They omit uncertainty from refitting and comparing multiple candidates. The sensitivity analyses did not change the gate.

### Teacher provenance

| Pinned timm repository | License | Dimensions | model.safetensors SHA-256 |
|:---|---:|---:|---:|
| [timm/convnext_small.fb_in22k_ft_in1k_384](https://huggingface.co/timm/convnext_small.fb_in22k_ft_in1k_384/tree/14a837353b6ffeced1c635dc5c8c799356e316f4) | Apache-2.0 | 768 | `17e4aa3c6ba437a7ba160dc2792c86ec35a22d4a9d51443f0422e97e14f49097` |
| [timm/vit_base_patch16_siglip_224.webli](https://huggingface.co/timm/vit_base_patch16_siglip_224.webli/tree/8db107e594ed7552e44e108f16650d81ac6de9a6) | Apache-2.0 | 768 | `b07f8a4bad267232a87888b2527d054d130b1fba18f75e6e26c17766dc26bdc2` |
| [timm/swin_base_patch4_window12_384.ms_in22k_ft_in1k](https://huggingface.co/timm/swin_base_patch4_window12_384.ms_in22k_ft_in1k/tree/006b1859d333de1eaf2c2c5e332a8d530df6cb8a) | MIT | 1024 | `7ff88869f8609f09e36a48846aba48665c0a4164910391a1d24595d774db85c2` |
| [timm/mobilenetv3_small_100.lamb_in1k](https://huggingface.co/timm/mobilenetv3_small_100.lamb_in1k/tree/76b303ec28c466e9df37f4745dfb7aef20ab87ae) | Apache-2.0 | 576 | `46d2c063b18125884c48937afa4c49e18128869e52e8db96df48bf0a4d7ff697` |

The model links pin exact repository revisions. The selected ConvNeXt-Small checkpoint is labeled Apache-2.0. All new weights matched their published LFS SHA-256 before loading. Swin's serialized positional indices and attention masks matched the regenerated buffers exactly. The MobileNet row records the existing R2 embedding control. Model licenses do not confer rights to redistribute competition images.

[Protocol](prereg.md) · [Reproduction and arithmetic](methods.md) · [Full metrics, source URLs and hashes](metrics.json)
