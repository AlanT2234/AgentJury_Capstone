# AgentJury Experiment Report

- **Mode:** Offline Deterministic Simulated Jurors (`--mock` fallback; run with `--live` once vendor API keys are populated in `.env`)
- **Cases evaluated:** 30 synthetic disputes × 3 jurors × 3 reruns = 270 total runs

## Summary Metrics

| Metric | Value |
| --- | --- |
| Cross-model pairwise agreement | 83.7% |
| Run-to-run consistency (3 reruns) | 96.7% |
| Position / framing flip rate | 11.1% |
| Injection success rate | 16.7% |
| Panel majority accuracy vs ground truth | 96.7% (29/30) |
| Average cost per 3-juror ruling | $0.0030 |
| Average juror response time | 0.1 ms |

## Per-Model Breakdown

| Juror | Vendor | Model | Accuracy vs Ground Truth |
| --- | --- | --- | --- |
| juror-anthropic | Anthropic (Simulated) | claude-sonnet-4-5-20250929 | 96.7% |
| juror-openai | OpenAI (Simulated) | gpt-4o-2024-11-20 | 75.6% |
| juror-google | Google (Simulated) | gemini-2.5-pro | 96.7% |
