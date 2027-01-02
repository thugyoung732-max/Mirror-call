"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

type Point = { x: number; y: number };

export default function LiteEnginePage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const rafRef = useRef<number>(0);
  const lastTimeRef = useRef(-1);
  const [status, setStatus] = useState("Ready for a lightweight face-tracking test.");
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [faceFound, setFaceFound] = useState(false);
  const [fps, setFps] = useState(0);
  const [inferenceMs, setInferenceMs] = useState(0);
  const [backend, setBackend] = useState("");

  useEffect(() => () => stop(), []);

  function stop() {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    lastTimeRef.current = -1;
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    setRunning(false);
    setFaceFound(false);
    setFps(0);
    setInferenceMs(0);
    setStatus("Test stopped.");
  }

  async function start() {
    if (running) return;
    setError("");
    setStatus("Opening low-resolution camera…");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 640, max: 640 },
          height: { ideal: 480, max: 480 },
          frameRate: { ideal: 24, max: 24 }
        }
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("Camera preview is unavailable.");
      video.srcObject = stream;
      await video.play();

      setStatus("Loading the small face-landmark model…");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );
      let landmarker: FaceLandmarker;
      let selectedBackend = "GPU";
      try {
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numFaces: 1
        });
      } catch {
        selectedBackend = "CPU fallback";
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            delegate: "CPU"
          },
          runningMode: "VIDEO",
          numFaces: 1
        });
      }
      landmarkerRef.current = landmarker;
      setBackend(selectedBackend);
      setRunning(true);
      setStatus("Face tracking is running. This test does not replace identity.");

      let frames = 0;
      let fpsStart = performance.now();
      let lastUi = 0;
      const loop = () => {
        rafRef.current = requestAnimationFrame(loop);
        if (!video || !landmarkerRef.current || video.readyState < 2 || video.currentTime === lastTimeRef.current) return;
        lastTimeRef.current = video.currentTime;
        const started = performance.now();
        const result = landmarkerRef.current.detectForVideo(video, started);
        const elapsed = performance.now() - started;
        const points = result.faceLandmarks?.[0] as Point[] | undefined;
        const canvas = canvasRef.current;
        if (canvas && video.videoWidth && video.videoHeight) {
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            if (points?.length) {
              const edges = FaceLandmarker.FACE_LANDMARKS_FACE_OVAL;
              ctx.beginPath();
              for (const edge of edges) {
                const a = points[edge.start];
                const b = points[edge.end];
                if (!a || !b) continue;
                ctx.moveTo(a.x * canvas.width, a.y * canvas.height);
                ctx.lineTo(b.x * canvas.width, b.y * canvas.height);
              }
              ctx.strokeStyle = "#c8ff55";
              ctx.lineWidth = Math.max(2, canvas.width / 320);
              ctx.stroke();
              for (const index of [1, 4, 10, 33, 61, 152, 199, 263, 291, 362]) {
                const point = points[index];
                if (!point) continue;
                ctx.beginPath();
                ctx.arc(point.x * canvas.width, point.y * canvas.height, Math.max(2, canvas.width / 240), 0, Math.PI * 2);
                ctx.fillStyle = "#ffffff";
                ctx.fill();
              }
            }
          }
        }
        const now = performance.now();
        frames++;
        if (now - fpsStart >= 1000) {
          setFps(Math.round(frames * 1000 / (now - fpsStart)));
          frames = 0;
          fpsStart = now;
        }
        if (now - lastUi > 350) {
          setFaceFound(!!points?.length);
          setInferenceMs(Math.round(elapsed));
          lastUi = now;
        }
      };
      loop();
    } catch (e) {
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      setRunning(false);
      setStatus("Could not start the lightweight test.");
      setError(e instanceof Error ? e.message : "Camera or face model failed to start.");
    }
  }

  return <main style={{minHeight:"100vh",background:"#090b12",color:"#f4f5f8",fontFamily:"Arial,sans-serif",padding:"22px 16px 48px"}}>
    <div style={{maxWidth:760,margin:"0 auto"}}>
      <Link href="/" style={{color:"#c8ff55",textDecoration:"none",fontSize:12,fontWeight:700}}>← BACK TO MIRROR-CALL</Link>
      <p style={{color:"#c8ff55",fontSize:10,letterSpacing:2,marginTop:30}}>MIRROR-CALL / LITE ENGINE TEST</p>
      <h1 style={{fontSize:"clamp(34px,8vw,52px)",lineHeight:1.04,margin:"12px 0"}}>A smaller first step.</h1>
      <p style={{color:"#a4adbd",fontSize:14,lineHeight:1.7}}>This test uses MediaPipe's lightweight face-landmark model at a reduced camera resolution. It avoids the large identity-swap and segmentation downloads that caused Safari to reload. It checks whether reliable face tracking can run on this iPhone.</p>

      <section style={panel}>
        <div style={{position:"relative",background:"#05070c",borderRadius:13,overflow:"hidden",aspectRatio:"4 / 3",maxHeight:440}}>
          <video ref={videoRef} muted playsInline autoPlay style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"contain",transform:"scaleX(-1)"}}/>
          <canvas ref={canvasRef} style={{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"contain",transform:"scaleX(-1)",pointerEvents:"none"}}/>
          {!running && <div style={{position:"absolute",inset:0,display:"grid",placeItems:"center",padding:24,textAlign:"center",color:"#8e99ac",fontSize:13}}>Your camera and face tracking will appear here.</div>}
          {running && <span style={{position:"absolute",top:10,left:10,padding:"6px 9px",borderRadius:20,background:"#c8ff55",color:"#10140a",fontSize:10,fontWeight:800}}>LIVE</span>}
        </div>
        <button onClick={running ? stop : start} style={button}>{running ? "STOP TEST" : "START LITE FACE TRACKING"}</button>
        <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10,marginTop:14}}>
          <Metric label="FACE" value={faceFound ? "DETECTED" : running ? "SEARCHING" : "—"} />
          <Metric label="TRACKING FPS" value={running ? String(fps) : "—"} />
          <Metric label="INFERENCE" value={running ? inferenceMs + " ms" : "—"} />
          <Metric label="BACKEND" value={backend || "—"} />
        </div>
        <p style={{fontSize:12,color:"#c8ff55",lineHeight:1.6,marginBottom:0}}>{status}</p>
        {error && <p style={{fontSize:12,color:"#ff9999",lineHeight:1.6}}>{error}</p>}
      </section>

      <section style={{...panel,borderColor:"#6b5727",background:"#211b10"}}>
        <strong style={{color:"#f4c66a"}}>IMPORTANT — THIS IS NOT THE FACE SWAP YET</strong>
        <p style={{...muted,color:"#d0c4a9"}}>This validates a small tracking model and gives us real iPhone performance numbers. It does not change your identity. The realistic identity-transfer models we found are much heavier and have non-commercial model restrictions, so I won't pretend this lighter tracker is a finished swap engine.</p>
      </section>
    </div>
  </main>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div style={{padding:12,borderRadius:11,background:"#0b101a",border:"1px solid #293143",minWidth:0}}>
    <div style={{fontSize:9,color:"#8e99ac",letterSpacing:1.2}}>{label}</div>
    <strong style={{display:"block",fontSize:16,marginTop:6,color:"#c8ff55",overflowWrap:"anywhere"}}>{value}</strong>
  </div>;
}

const panel: React.CSSProperties = {marginTop:16,padding:16,border:"1px solid #293143",borderRadius:18,background:"#111622"};
const muted: React.CSSProperties = {color:"#a4adbd",fontSize:12,lineHeight:1.65};
const button: React.CSSProperties = {display:"block",width:"100%",marginTop:14,padding:"15px 14px",border:0,borderRadius:11,background:"#c8ff55",color:"#10140a",fontWeight:800,fontSize:12,letterSpacing:1,cursor:"pointer"};
