"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

type Point = { x: number; y: number; visibility?: number };

export default function CameraCheck() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const rafRef = useRef<number>(0);
  const [state, setState] = useState("Camera test ready");
  const [running, setRunning] = useState(false);
  const [mode, setMode] = useState("Waiting for body");
  const [error, setError] = useState("");

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    landmarkerRef.current?.close();
  }, []);

  async function start() {
    if (running) return;
    setError("");
    setState("Opening iPhone camera…");
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 960, max: 1280 },
          height: { ideal: 540, max: 720 },
          frameRate: { ideal: 24, max: 30 }
        }
      });
      streamRef.current = media;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) throw new Error("Camera preview could not be prepared.");
      video.srcObject = media;
      await video.play();
      setState("Loading body tracking…");
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );
      const modelAssetPath = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
      let landmarker: PoseLandmarker;
      try {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate: "GPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5
        });
      } catch {
        landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate: "CPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5
        });
      }
      landmarkerRef.current = landmarker;
      setRunning(true);
      setState("Body tracking active");
      let lastTime = -1;
      let smooth = { x: 0.5, y: 0.5, w: 0.8, h: 0.9 };
      const draw = () => {
        if (!video || !canvas || !landmarkerRef.current) return;
        if (video.readyState >= 2 && video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          const result = landmarkerRef.current.detectForVideo(video, performance.now());
          const points = (result.landmarks?.[0] ?? []) as Point[];
          const visible = points.filter(p => (p.visibility ?? 1) > 0.45);
          if (visible.length > 8) {
            const minX = Math.max(0, Math.min(...visible.map(p => p.x)) - 0.12);
            const maxX = Math.min(1, Math.max(...visible.map(p => p.x)) + 0.12);
            const minY = Math.max(0, Math.min(...visible.map(p => p.y)) - 0.10);
            const maxY = Math.min(1, Math.max(...visible.map(p => p.y)) + 0.10);
            const targetW = Math.max(0.42, Math.min(1, (maxX - minX) * 1.55));
            const targetH = Math.max(0.48, Math.min(1, (maxY - minY) * 1.4));
            const targetX = (minX + maxX) / 2;
            const targetY = (minY + maxY) / 2;
            smooth = {
              x: smooth.x * 0.82 + targetX * 0.18,
              y: smooth.y * 0.82 + targetY * 0.18,
              w: smooth.w * 0.82 + targetW * 0.18,
              h: smooth.h * 0.82 + targetH * 0.18
            };
            setMode((maxY - minY) > 0.72 ? "Full-body framing" : "Upper-body framing");
          } else {
            setMode("Move into the camera view");
          }
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const cw = canvas.width = 720;
            const ch = canvas.height = 900;
            const aspect = cw / ch;
            const cropH = Math.min(1, smooth.h);
            const cropW = Math.min(1, Math.max(cropH * aspect * (video.videoHeight / video.videoWidth), smooth.w));
            const sx = Math.max(0, Math.min(1 - cropW, smooth.x - cropW / 2)) * video.videoWidth;
            const sy = Math.max(0, Math.min(1 - cropH, smooth.y - cropH / 2)) * video.videoHeight;
            ctx.save();
            ctx.translate(cw, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(video, sx, sy, cropW * video.videoWidth, cropH * video.videoHeight, 0, 0, cw, ch);
            ctx.restore();
          }
        }
        rafRef.current = requestAnimationFrame(draw);
      };
      rafRef.current = requestAnimationFrame(draw);
    } catch (e) {
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setRunning(false);
      setState("Camera test couldn't start");
      setError(e instanceof Error ? e.message : "Check camera permission and try again.");
    }
  }

  function stop() {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    setRunning(false);
    setMode("Waiting for body");
    setState("Camera test stopped");
  }

  return <main style={{minHeight:"100vh",background:"#090b12",color:"#f4f5f8",fontFamily:"Arial,sans-serif",padding:"24px 18px 40px"}}>
    <div style={{maxWidth:760,margin:"0 auto"}}>
      <Link href="/" style={{color:"#c8ff55",textDecoration:"none",fontSize:12}}>← BACK TO MIRROR-CALL</Link>
      <p style={{color:"#c8ff55",fontSize:10,letterSpacing:2,marginTop:34}}>IPHONE CAMERA / TRACKING TEST</p>
      <h1 style={{fontSize:"clamp(34px,8vw,56px)",lineHeight:1.05,margin:"12px 0"}}>Let the camera<br/>follow your movement.</h1>
      <p style={{color:"#9da6b7",lineHeight:1.7,maxWidth:520}}>This first test checks camera access and automatic body framing on your phone. It does not send video to anyone.</p>
      <div style={{background:"#111520",border:"1px solid #252c3b",borderRadius:16,padding:14,marginTop:24}}>
        <div style={{position:"relative",maxWidth:420,margin:"0 auto",background:"#05070b",borderRadius:12,overflow:"hidden",aspectRatio:"4 / 5"}}>
          <video ref={videoRef} playsInline muted style={{position:"absolute",width:1,height:1,opacity:0,pointerEvents:"none"}}/>
          <canvas ref={canvasRef} style={{width:"100%",height:"100%",objectFit:"cover",display:"block"}}/>
          {!running && <div style={{position:"absolute",inset:0,display:"grid",placeItems:"center",color:"#8992a4",fontSize:13}}>Camera preview appears here</div>}
          <span style={{position:"absolute",left:12,bottom:12,background:"#090b12dd",padding:"8px 10px",borderRadius:6,fontSize:10,color:"#c8ff55"}}>{mode.toUpperCase()}</span>
        </div>
        <p style={{fontSize:12,color:"#aab4c5",margin:"16px 4px 8px"}}>{state}</p>
        {error && <p style={{fontSize:12,color:"#ff9292",lineHeight:1.5}}>{error}</p>}
        <button onClick={running ? stop : start} style={{width:"100%",border:0,borderRadius:9,padding:15,marginTop:8,background:running?"#30394b":"#c8ff55",color:running?"#fff":"#10140a",fontWeight:800,fontSize:14}}>{running ? "Stop camera test" : "Start camera test"}</button>
      </div>
      <p style={{fontSize:11,color:"#778397",lineHeight:1.7,marginTop:16}}>For the best test, allow camera access and place your phone where it can see your upper body or full body. The tracker runs in your browser; this test does not upload camera footage.</p>
    </div>
  </main>;
}
