# MIRROR-CALL face-swap engine assessment

Updated: 2027-01-02

## Current device baseline

The iPhone Safari Lite Engine test passed:
- MediaPipe FaceLandmarker: face detected
- Tracking: 50 FPS
- Inference: 13 ms
- Delegate: GPU

This is landmark tracking only. It is not identity transfer.

## Candidate: MobileFaceSwap (AAAI 2022)

Repository: https://github.com/Seanseattle/MobileFaceSwap
Paper: https://arxiv.org/abs/2201.03808

The paper reports a 0.495M-parameter video face-swap network at 224x224 and 0.333G FLOPs/frame. The authors report 26 FPS on a MediaTek Dimensity 1100 phone. This is encouraging, but it is not a benchmark on iPhone Safari and must not be treated as one.

### Important implementation blockers

1. The public repository is a Python/PaddlePaddle project, not a browser-ready ONNX/WebGPU package.
2. The 0.5M figure describes the lightweight swap network, not the complete system.
3. The sample pipeline also loads an ArcFace ResNet-100 identity encoder (arcface.pdparams) and an InsightFace detector/landmark model. These are additional model assets and compute.
4. The repository does not include the checkpoint files. Its README links to external Google Drive/Baidu downloads.
5. The Apache-2.0 repository licence covers the source repository. The separate checkpoint/model-weight terms have not been verified. Do not redistribute or ship those weights until their terms are confirmed.
6. The sample code uses PaddlePaddle tensors, OpenCV alignment/compositing, and dynamic per-identity weight injection. A browser port requires a tested export/conversion path and numerical parity checks.

## Proposed evaluation path

1. Obtain the authors' checkpoint files and confirm their usage/redistribution terms.
2. Reproduce the authors' sample image swap in a controlled environment first.
3. Export the identity encoder and identity-conditioned swap network to ONNX (or another browser-supported format); validate outputs against PaddlePaddle.
4. Replace the server-side InsightFace detector with the existing in-browser MediaPipe face landmarks only if five-point alignment can be derived accurately and tested.
5. Run the exported graph in ONNX Runtime Web on the target iPhone Safari, measuring model download size, peak memory, inference latency, sustained FPS, and thermal behaviour.
6. Only after a successful local-browser test, connect the generated frames to a canvas-captured video track and preserve the original microphone track in WebRTC.
7. Stop inference, close sessions, stop generated tracks, and release camera/model resources when the short call ends.

## Acceptance criteria for MIRROR-CALL

- Reference image is processed once at session start.
- Target face is tracked continuously.
- Actual identity replacement is visible; no landmark-only overlay or fake swap.
- Original head pose, expression, mouth movement, body, clothes, and background are retained as well as the model permits.
- Audio remains the original microphone track.
- No unbounded frame queue: skip frames when inference is busy.
- 60–120 second session can run without Safari reload, freeze, or runaway memory.
- All required model weights have verified terms suitable for the intended use.

## Decision

MobileFaceSwap is worth investigating because its published generator is unusually small. It is not yet an integratable browser engine. Do not add it to the live call or present it as working until checkpoint licensing, export, and iPhone Safari performance are verified.
