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


## Follow-up browser-engine comparison

A second browser-native implementation, NewFace, was checked as a possible shortcut:
- It advertises a browser-only ONNX Runtime Web + WebGPU pipeline.
- Its documented model bundle is about 838 MB across detector, ArcFace identity encoder, InSwapper generator, face parser, and projection data.
- It uses InsightFace identity/swap weights whose stated terms are non-commercial research. It is not a smaller or licensing-clean route for MIRROR-CALL.

The browser-inswapper project is technically the closest match to our WebRTC architecture: it accepts a camera MediaStreamTrack and returns a transformed MediaStreamTrack. However, its own project and model terms are non-commercial/research-only, and the user already experienced repeated Safari reloads during its first model load. It is not a viable route to ship.

## Deeper MobileFaceSwap source inspection

The official repository's video example confirms the actual per-frame pipeline:
- Load a separate ArcFace ResNet-100 identity model.
- Load the MobileFaceSwap 224 checkpoint.
- Load an InsightFace landmark/detection model.
- Align the source image and each target frame.
- Inject the identity embedding/features and swap checkpoint into the FaceSwap network.
- Run inference, then reverse-align and composite the generated face with its mask.

The repository's top-level README still says “Code will be released soon,” despite the source files being present. Its public tree contains Python source but no checkpoint weights. This reinforces that we cannot treat the 0.5M-parameter generator as a complete, downloadable, browser-ready engine.

## Current engineering decision

Do not spend the user's time on another large browser demo or add a fake face overlay. Keep the working MediaPipe tracker as the validated camera/face-tracking foundation. Continue investigating a small, legally usable identity-conditioned generator and a reproducible browser export. The first meaningful user test must show a real swapped identity, not just a tracking overlay.


## Checkpoint mirror check (2027-01-02)

A public Hugging Face repository named `victorisgeek/MobileFaceSwap` was checked as a possible source of ready-to-use weights. Its current file listing contains only the test scripts and demonstration media (about 25.7 MB total); it does not contain `MobileFaceSwap_224.pdparams` or `arcface.pdparams`. Its MIT model-card metadata therefore does not establish a licence for the missing upstream checkpoints. It cannot currently unblock reproduction or browser conversion.

References:
- Hugging Face repository listing: https://huggingface.co/victorisgeek/MobileFaceSwap/tree/main
- Upstream video inference example: https://github.com/Seanseattle/MobileFaceSwap/blob/master/video_test.py


## Additional candidate review — OxiONNX and permissive swap weights

Reviewed on 2027-01-02:
- OxiONNX is a pure-Rust ONNX runtime with a browser/WASM path, but its own current project description says browser WASM inference is CPU-based; its WebGPU path is not yet wired into browser bindings. The public face-swap demo uses three graphs totalling roughly 350 MB and is an image/video demonstration, not a verified live-call track processor.
- The public demo currently reports that its model manifest cannot be read (404), so it is not a reliable test target at present.
- A separate model catalogue documents GHOST swap models as Apache-2.0, but their files are approximately 491–815 MB. That is a more permissive model licence lead, not a suitable lightweight iPhone payload.
- The browser-inswapper implementation remains the closest architecture match for WebRTC because it returns a MediaStreamTrack, but its model weights are explicitly non-commercial research use and its first-load footprint is large. The user has already experienced repeated Safari reloads with that class of payload.

Sources checked:
- OxiONNX runtime and browser status: https://github.com/cool-japan/oxionnx
- OxiONNX face-swap demo: https://swap.cooljapan.tech/
- GHOST model size/licence comparison: https://github.com/eduardoabreu81/visage-forge-neo
- Browser MediaStreamTrack implementation and model terms: https://github.com/robert-schmidt/browser-inswapper

## Updated decision / next gate

There is currently no verified candidate that simultaneously meets all four requirements:
1. real identity replacement,
2. small enough to load reliably on this iPhone in Safari,
3. a browser-ready inference graph and live MediaStreamTrack path,
4. model-weight terms compatible with the intended use.

Do not integrate OxiONNX's 350 MB demo or the 491–815 MB GHOST models just to make visible progress. The next viable path is either (a) obtain and verify a genuinely small MobileFaceSwap checkpoint plus an exportable inference graph, or (b) locate a permissively licensed compact swapper model with a reproducible browser runtime. The existing MediaPipe tracker remains the validated baseline, not the final feature.

## Browser-ready MobileFaceSwap ONNX discovery (2027-01-02)

A newer Timeline Studio implementation was found that already exports the MobileFaceSwap pipeline to browser-compatible ONNX and runs it through ONNX Runtime Web/WebGPU. This removes the earlier export/integration uncertainty, but it does not remove the device or licensing blockers.

Pinned artifact inventory from its public source configuration:

| Artifact | Bytes |
| --- | ---: |
| Identity encoder | 209,144,485 |
| Conditioner | 82,888,707 |
| Generator | 368,108 |
| SCRFD detector + five landmarks | 16,923,827 |
| Total | 309,325,127 bytes (about 295 MiB / 309 MB decimal) |

The implementation uses:
- SCRFD detection and five-point alignment;
- identity extraction once per reference image;
- a conditioner that creates identity-specific generator weights;
- the 224x224 generator for each target frame;
- inverse alignment, colour matching, and mask feathering;
- ONNX Runtime Web in a worker, with WebGPU where available.

This is a real browser implementation, not merely a paper proposal. However:
1. The identity and conditioner files account for almost the entire download. The generator itself is tiny, but that does not make the complete pipeline lightweight.
2. The public implementation explicitly classifies MobileFaceSwap / ArcFace / SCRFD weights as research weights and says the repository MIT licence does not grant commercial rights.
3. The user previously experienced repeated Safari reloads while downloading a model bundle of roughly 300 MB. Asking them to download another bundle of essentially the same size is not an acceptable next test.
4. The published 26 FPS result is on a MediaTek Dimensity 1100 Android phone, not this iPhone Safari environment. It is not a performance guarantee for MIRROR-CALL.

Sources:
- Timeline Studio model configuration and exact file sizes: https://github.com/MartinDelophy/ai-video-editor/blob/main/src/config/faceSwap.js
- Timeline Studio model-weight licence notice: https://github.com/MartinDelophy/ai-video-editor/blob/main/MODEL_LICENSES.md
- Browser pipeline architecture and model bundle size: https://developer.cloud.tencent.com/article/2719054
- Original MobileFaceSwap paper: https://arxiv.org/abs/2201.03808

Decision: keep this as the strongest technical prototype reference, but do not make it the default MIRROR-CALL engine or ask the user to download it until we have a materially smaller model bundle and clarified weight permissions.
