# MIRROR-CALL

Mobile-first private video rooms. The first milestone is a working two-person browser video call; clearly labelled creative camera effects come after the call foundation.

## Stack
- Next.js + TypeScript
- Supabase Realtime Broadcast for room signalling
- WebRTC for peer-to-peer audio/video
- Vercel hosting

## Setup
1. Create a Supabase project.
2. In Vercel, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Deploy this repository with the Vercel framework preset set to Next.js.
4. Open the site on two devices/browsers. Host generates a room code and shares the invite link; guest opens it and joins.

Supabase Realtime must be enabled for the project. No database table is required for this initial broadcast-signalling prototype.

## Important
This is an early prototype. WebRTC connectivity depends on NAT/firewall conditions; a TURN relay may be needed for some networks and would affect the $0 operating constraint. Do not use face effects to impersonate someone without permission. Future transformed video should be clearly disclosed to everyone in the room.
