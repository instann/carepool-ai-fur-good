# Carepool V2 • decision protocol before new student scores

1. Frozen heads on ConvNeXt-Small 384, SigLIP-B 224 and Swin-B 384. Train-only standardized ridge with λ = 0.1, matching R3 distillation, and a uniform mean. No embedding fine-tuning.
2. Compare matched λ = 0.1, α = 0.45 to nested per-output selection on {0.01, 0.1, 1, 3} × {0.45, 0.65, 0.85, 1}. Pool all four inner validation folds. Use AUC for flags and squared error for popularity. Exclude outer, tuning, and soft-target folds before teacher fitting.
3. Int8 40-hidden ReLU MLP with linear skip, layer norm and dropout. Choose epoch by inner macro on the next fold. Refit from scratch.
4. Int8 spatial CNN trained from scratch for 14 fixed epochs. Same α = 0.65 as MLP.
5. Fixed equal average of quantized MLP and spatial CNN raw outputs. No fitting on validation predictions.
6. Screen quantized student OOF scores against exact R3, with the supplied 0.7794 or 0.8785 floors and the respective flag safeguards. Rank eligible by macro, then flag mean. Time complete RGB inference on Node 22 after warmup, no decoding. Require ≤150000 bytes, p95 <10 ms and parity <1e-6. Only private prototypes before promotion.
7. Only if eligible, lock the top edge-passing design and refit with the 8848 mask, any epoch or ridge selection redone inside that population. Reuse R3 Adoption protocol. Require no loss of full or filtered AUC on either endpoint. Report log loss and batch MAE and veto deterioration of TV2 on either. No historical feedback into training or retries.
8. Report and prune unless all gates pass. No deployment.
