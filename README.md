# MIRROR-CALL

Mobile-first private video rooms with an experimental, on-device AI face-replacement direction.

## Current foundation

- Next.js + TypeScript
- Supabase Realtime Broadcast for room signalling
- WebRTC for peer-to-peer audio/video
- Vercel hosting
- MediaPipe face and body tracking experiments
- A replaceable outgoing video-track layer: WebRTC can send a processed video track while retaining the original microphone audio

## Current test routes

- `/camera-check` — iPhone camera and body-landmark framing test
- `/lite-engine` — lightweight face-landmark tracking benchmark
- `/live-lab` — camera/canvas/WebRTC capability checks
- `/studio` — local media preparation prototype
- `/face-lab` — older photo-warp experiment; not the intended live swap engine

The face and pose tracking tests detect and follow landmarks. They do **not** replace a person's identity.

## Face replacement status

A genuine identity-swap model has not yet been integrated. The strongest browser-oriented candidate located so far is a MobileFaceSwap ONNX pipeline, but its full model bundle is about 309 MB and its identity-related weights have research/non-commercial restrictions. The earlier iPhone Safari tests already showed repeated reloads with similarly sized model downloads, so this bundle is not being pushed to the phone as another blind test.

The next engine must meet all of these conditions before being connected to a live room:

1. A real identity replacement model, not a landmark overlay or face warp.
2. Model weights with terms compatible with the intended use.
3. A download and memory footprint that has a realistic chance of surviving on the target iPhone.
4. A measured live inference rate on the actual iPhone, not desktop or Android benchmark claims.
5. A generated video track that can be stopped cleanly when the short session ends.

## Setup

1. Create a Supabase project.
2. In Vercel, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (recommended) or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Deploy this repository with the Vercel framework preset set to Next.js.
4. Open the site on two devices/browsers. Host generates a room code and shares the invite link; guest opens it and joins.

Supabase Realtime must be enabled for the project. No database table is required for this initial broadcast-signalling prototype.

## Important limitations

- iPhone performance must be tested on the actual device. Face tracking speed is not the same as face-swap speed.
- WebRTC connectivity depends on NAT/firewall conditions; a TURN relay may be needed for some networks and would affect the $0 operating constraint.
- Any AI-transformed video should be clearly disclosed to everyone in the room and only use likenesses with permission.
