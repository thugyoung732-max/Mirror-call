"use client";

import { useEffect, useRef, useState } from "react";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { ArrowUpRight, Camera, Copy, Link2, Mic, MicOff, PhoneOff, ShieldCheck, Video, VideoOff, Wifi } from "lucide-react";
import { buildOutgoingStream } from "../lib/outgoing-stream";

type Role = "host" | "guest";
type Signal = { type: "offer" | "answer" | "candidate" | "ready"; data: any };

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
let supabase: SupabaseClient | null = null;
if (supabaseUrl && supabaseKey) supabase = createClient(supabaseUrl, supabaseKey);

function makeRoom() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export default function Home() {
  const [room, setRoom] = useState("");
  const [role, setRole] = useState<Role>("host");
  const [joined, setJoined] = useState(false);
  const [status, setStatus] = useState("Ready when you are");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hasConfig, setHasConfig] = useState(false);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const outgoingStream = useRef<MediaStream | null>(null);
  const channel = useRef<ReturnType<NonNullable<typeof supabase>["channel"]> | null>(null);
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);
  const started = useRef(false);

  useEffect(() => {
    setHasConfig(!!supabase);
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room");
    if (roomParam) {
      setRoom(roomParam.toUpperCase());
      setRole("guest");
    }
  }, []);

  async function startCall(selectedRole: Role, roomCode: string, processedVideoTrack?: MediaStreamTrack) {
    if (!supabase) {
      setError("Connect Supabase first. Add the two public environment variables in Vercel.");
      return;
    }
    if (started.current) return;
    started.current = true;
    setError("");
    setStatus("Requesting camera and microphone…");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true });
      stream.current = media;

      // The call always sends one video track plus the original microphone.
      // A future AI engine can supply its processed track here without
      // changing the signalling or remote-peer code.
      const outgoing = buildOutgoingStream(media, processedVideoTrack);
      outgoingStream.current = outgoing;
      if (localVideo.current) localVideo.current.srcObject = outgoing;

      const peer = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }]
      });
      pc.current = peer;
      outgoing.getTracks().forEach(track => peer.addTrack(track, outgoing));
      peer.ontrack = event => {
        if (remoteVideo.current) remoteVideo.current.srcObject = event.streams[0];
        setStatus("Connected");
      };
      peer.onicecandidate = event => {
        if (event.candidate) channel.current?.send({ type: "broadcast", event: "signal", payload: { type: "candidate", data: event.candidate.toJSON() } });
      };
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "connected") setStatus("Connected");
        if (peer.connectionState === "disconnected" || peer.connectionState === "failed") setStatus("Connection interrupted");
      };

      const roomChannel = supabase.channel("mirror-room-" + roomCode, { config: { broadcast: { self: false } } });
      channel.current = roomChannel;
      roomChannel.on("broadcast", { event: "signal" }, async ({ payload }) => {
        const signal = payload as Signal;
        try {
          if (signal.type === "ready" && selectedRole === "host") {
            const offer = await peer.createOffer();
            await peer.setLocalDescription(offer);
            await roomChannel.send({ type: "broadcast", event: "signal", payload: { type: "offer", data: offer } });
            setStatus("Calling guest…");
          } else if (signal.type === "offer" && selectedRole === "guest") {
            await peer.setRemoteDescription(new RTCSessionDescription(signal.data as RTCSessionDescriptionInit));
            for (const candidate of pendingCandidates.current) await peer.addIceCandidate(new RTCIceCandidate(candidate));
            pendingCandidates.current = [];
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            await roomChannel.send({ type: "broadcast", event: "signal", payload: { type: "answer", data: answer } });
            setStatus("Connecting…");
          } else if (signal.type === "answer" && selectedRole === "host") {
            await peer.setRemoteDescription(new RTCSessionDescription(signal.data as RTCSessionDescriptionInit));
            for (const candidate of pendingCandidates.current) await peer.addIceCandidate(new RTCIceCandidate(candidate));
            pendingCandidates.current = [];
          } else if (signal.type === "candidate") {
            const candidate = signal.data as RTCIceCandidateInit;
            if (peer.remoteDescription) await peer.addIceCandidate(new RTCIceCandidate(candidate));
            else pendingCandidates.current.push(candidate);
          }
        } catch (e) {
          console.error(e);
          setError("A connection signal failed. Try leaving and starting a fresh room.");
        }
      });
      await roomChannel.subscribe(async state => {
        if (state === "SUBSCRIBED") {
          setJoined(true);
          setStatus(selectedRole === "host" ? "Waiting for guest to join…" : "Joined room — waiting for host…");
          if (selectedRole === "guest") {
            await roomChannel.send({ type: "broadcast", event: "signal", payload: { type: "ready", data: {} } });
          }
        }
      });
    } catch (e) {
      started.current = false;
      setError(e instanceof Error ? e.message : "Could not start the camera. Check browser permissions.");
      setStatus("Not connected");
    }
  }

  function leaveCall() {
    channel.current?.unsubscribe();
    pc.current?.close();
    outgoingStream.current?.getTracks().forEach(track => track.stop());
    stream.current?.getTracks().forEach(track => track.stop());
    if (localVideo.current) localVideo.current.srcObject = null;
    if (remoteVideo.current) remoteVideo.current.srcObject = null;
    pc.current = null;
    stream.current = null;
    outgoingStream.current = null;
    channel.current = null;
    started.current = false;
    setJoined(false);
    setStatus("Call ended");
  }

  async function copyInvite() {
    const url = window.location.origin + "/?room=" + room;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { setError("Copy was blocked by the browser. You can copy the room link from the address bar."); }
  }

  function toggleMic() {
    const next = !muted;
    stream.current?.getAudioTracks().forEach(t => t.enabled = !next);
    setMuted(next);
  }
  function toggleCamera() {
    const next = !cameraOff;
    stream.current?.getVideoTracks().forEach(t => t.enabled = !next);
    outgoingStream.current?.getVideoTracks().forEach(t => t.enabled = !next);
    setCameraOff(next);
  }

  return <main className="shell">
    <nav className="nav"><a className="brand" href="/"><span className="brand-mark"><Video size={19}/></span>MIRROR<span className="brand-dash">/</span>CALL</a><span className="secure"><ShieldCheck size={14}/> PRIVATE ROOM</span></nav>
    <section className="hero">
      <div className="eyebrow"><span className="live-dot"/> YOUR SPACE. YOUR CAMERA. YOUR RULES.</div>
      <h1>Face to face.<br/><em>On your terms.</em></h1>
      <p className="intro">A private video room built for live character experiences. Start with an iPhone camera and body-tracking check, then create a room and invite someone.</p><p className="intro" style={{marginTop:14}}><a href="/camera-check" style={{color:"var(--lime)",textDecoration:"none",fontWeight:700}}>Test iPhone camera + automatic framing ↗</a><br/><a href="/studio" style={{color:"var(--lime)",textDecoration:"none",fontWeight:700,display:"inline-block",marginTop:10}}>Open MIRROR-CALL STUDIO ↗</a><br/><a href="/live-lab" style={{color:"var(--lime)",textDecoration:"none",fontWeight:700,display:"inline-block",marginTop:10}}>Test LIVE ENGINE LAB ↗</a><br/><a href="/lite-engine" style={{color:"var(--lime)",textDecoration:"none",fontWeight:700,display:"inline-block",marginTop:10}}>Test LITE FACE ENGINE ↗</a><br/><a href="/face-lab" style={{color:"var(--lime)",textDecoration:"none",fontWeight:700,display:"inline-block",marginTop:10}}>Open PHOTO FACE LAB (EXPERIMENT) ↗</a></p>
    </section>
    {!joined ? <section className="setup panel">
      <div className="panel-head"><div><span className="step">01 / START HERE</span><h2>{role === "host" ? "Create your room" : "Join a room"}</h2></div><span className="status-pill"><span className="status-dot"/> {hasConfig ? "SYSTEM READY" : "SETUP REQUIRED"}</span></div>
      <div className="role-switch"><button className={role === "host" ? "selected" : ""} onClick={() => setRole("host")}>I'm hosting</button><button className={role === "guest" ? "selected" : ""} onClick={() => setRole("guest")}>I'm joining</button></div>
      {role === "host" ? <div className="room-create"><div><label>YOUR ROOM CODE</label><strong>{room || "GENERATE A ROOM"}</strong></div><button className="secondary" onClick={() => setRoom(makeRoom())}>Generate code <ArrowUpRight size={16}/></button></div> : <div className="field"><label>ROOM CODE</label><input value={room} onChange={e => setRoom(e.target.value.toUpperCase().slice(0,12))} placeholder="ENTER ROOM CODE" autoCapitalize="characters"/></div>}
      <button className="primary" disabled={!room || (role === "guest" && room.length < 4)} onClick={() => startCall(role, room)}>{role === "host" ? "Start private room" : "Join private room"} <ArrowUpRight size={18}/></button>
      {role === "host" && room && <button className="copy-link" onClick={copyInvite}><Link2 size={15}/>{copied ? "LINK COPIED" : "COPY INVITE LINK"} <Copy size={14}/></button>}
      {!hasConfig && <p className="hint">Supabase connection is needed for room signalling. Your camera is not accessed until you start or join.</p>}
      {error && <p className="error">{error}</p>}
    </section> : <section className="call-panel">
      <div className="call-top"><div><span className="step">LIVE ROOM / {room}</span><h2>You're in the room.</h2></div><span className="status-pill"><span className="status-dot"/> {status.toUpperCase()}</span></div>
      <div className="video-grid">
        <div className="video-tile remote"><video ref={remoteVideo} autoPlay playsInline/><span className="video-label">GUEST / OTHER PERSON</span>{!remoteVideo.current?.srcObject && <div className="video-empty"><Wifi size={26}/><span>Waiting for the other person…</span></div>}</div>
        <div className="video-tile local"><video ref={localVideo} autoPlay muted playsInline/><span className="video-label">YOU / LOCAL PREVIEW</span></div>
      </div>
      <div className="call-controls"><button onClick={toggleMic} className={muted ? "control active" : "control"} aria-label="Toggle microphone">{muted ? <MicOff/> : <Mic/>}</button><button onClick={toggleCamera} className={cameraOff ? "control active" : "control"} aria-label="Toggle camera">{cameraOff ? <VideoOff/> : <Camera/>}</button><button className="control end" onClick={leaveCall} aria-label="End call"><PhoneOff/></button></div>
      {role === "host" && <button className="copy-link in-call" onClick={copyInvite}><Link2 size={15}/>{copied ? "LINK COPIED" : "COPY GUEST INVITE"}</button>}
      {error && <p className="error">{error}</p>}
      <p className="hint">Video is peer-to-peer when network conditions allow. Keep the room link private.</p>
    </section>}
    <footer><span>© 2026 MIRROR-CALL</span><span>BUILT FOR PRIVATE CONNECTIONS <span className="footer-dot">•</span></span></footer>
  </main>;
}
