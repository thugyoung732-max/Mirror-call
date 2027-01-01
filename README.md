# MIRROR-CALL

Mobile-first private video rooms with a planned real-time full-body character experience.

## Current foundation
- Next.js + TypeScript
- Supabase Realtime Broadcast for room signalling
- WebRTC for peer-to-peer audio/video
- Vercel hosting
- MediaPipe Pose Landmarker for the initial in-browser body tracking experiment

## iPhone camera test
Open `/camera-check` after deployment. It requests camera permission, runs body landmark detection in the browser, and adjusts the preview crop between upper-body and wider framing. The camera test does not upload video.

The framing experiment is a first technical milestone, not the finished character replacement. The next rendering milestone is a rigged 3D avatar driven by the pose landmarks, then sending the rendered canvas stream through WebRTC instead of the raw camera track.

## Setup
1. Create a Supabase project.
2. In Vercel, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (recommended) or legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Deploy this repository with the Vercel framework preset set to Next.js.
4. Open the site on two devices/browsers. Host generates a room code and shares the invite link; guest opens it and joins.

Supabase Realtime must be enabled for the project. No database table is required for this initial broadcast-signalling prototype.

## Important limitations
- iPhone performance must be tested on the actual device. Pose inference and 3D rendering can be demanding.
- The first camera test uses a lightweight pose model and automatic crop; it does not yet replace the person with an avatar.
- WebRTC connectivity depends on NAT/firewall conditions; a TURN relay may be needed for some networks and would affect the $0 operating constraint.
- Any AI-transformed video should be clearly disclosed to everyone in the room and only use likenesses with permission.
