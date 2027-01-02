"use client";

import { useRef, useState } from "react";
import Link from "next/link";

type Check = { label: string; value: string; detail?: string; ok?: boolean | null };

export default function LiveLabPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [busy, setBusy] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [error, setError] = useState("");
  const [benchmark, setBenchmark] = useState<{ fps: number; frames: number; status: string } | null>(null);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);

  async function runChecks() {
    setBusy(true);
    setError("");
    const results: Check[] = [];
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    const cameraSupported = typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
    results.push({
      label: "WebGPU",
      value: gpu ? "Available" : "Not available",
      detail: gpu ? "Browser exposes GPU compute. We will test actual model support separately." : "The live AI engine may need a slower fallback or a different browser/device.",
      ok: !!gpu,
    });
    results.push({
      label: "Camera access",
      value: cameraSupported ? "Supported" : "Unavailable",
      detail: "Permission is requested only when you tap Start camera.",
      ok: cameraSupported,
    });
    results.push({
      label: "Canvas video stream",
      value: typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype ? "Supported" : "Unavailable",
      detail: "This lets a processed video frame become a real MediaStreamTrack.",
      ok: typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype,
    });
    results.push({
      label: "WebRTC",
      value: "RTCPeerConnection" in window ? "Supported" : "Unavailable",
      detail: "Required to send the transformed camera track to the other caller.",
      ok: "RTCPeerConnection" in window,
    });
    try {
      if (gpu) {
        const adapter = await gpu.requestAdapter();
        results.push({
          label: "GPU adapter",
          value: adapter ? "Detected" : "No adapter returned",
          detail: adapter ? "The browser found a usable GPU adapter." : "WebGPU is exposed, but the browser did not return a usable adapter.",
          ok: !!adapter,
        });
      }
    } catch (e) {
      results.push({ label: "GPU adapter", value: "Check failed", detail: e instanceof Error ? e.message : "GPU initialisation failed.", ok: false });
    }
    setChecks(results);
    setBusy(false);
  }

  async function startCamera() {
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access is unavailable. Open this page in Safari over HTTPS.");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the camera.");
    }
  }


  async function runFrameBenchmark() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: false });
    if (!video || !canvas || !context || video.readyState < 2) {
      setError("Start the camera and wait for the preview before running the frame test.");
      return;
    }
    setError("");
    setBenchmarkBusy(true);
    const sourceWidth = video.videoWidth || 640;
    const sourceHeight = video.videoHeight || 360;
    const scale = Math.min(640 / sourceWidth, 360 / sourceHeight);
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    let frames = 0;
    let raf = 0;
    const started = performance.now();
    await new Promise<void>(resolve => {
      const draw = () => {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        frames += 1;
        if (performance.now() - started < 5000) raf = requestAnimationFrame(draw);
        else resolve();
      };
      raf = requestAnimationFrame(draw);
    });
    cancelAnimationFrame(raf);
    const elapsed = (performance.now() - started) / 1000;
    const fps = Math.round(frames / elapsed);
    setBenchmark({ fps, frames, status: fps >= 24 ? "Good baseline" : fps >= 15 ? "Usable, but limited" : "Low frame throughput" });
    setBenchmarkBusy(false);
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }

  return <main style={{minHeight:"100vh",background:"#090b12",color:"#f4f5f8",fontFamily:"Arial,sans-serif",padding:"22px 16px 48px"}}>
    <div style={{maxWidth:760,margin:"0 auto"}}>
      <Link href="/" style={{color:"#c8ff55",textDecoration:"none",fontSize:12,fontWeight:700}}>← BACK TO MIRROR-CALL</Link>
      <p style={{color:"#c8ff55",fontSize:10,letterSpacing:2,marginTop:30}}>MIRROR-CALL / LIVE ENGINE LAB</p>
      <h1 style={{fontSize:"clamp(34px,8vw,54px)",lineHeight:1.02,margin:"12px 0"}}>Test the live engine.</h1>
      <p style={{color:"#a4adbd",fontSize:14,lineHeight:1.7}}>Before connecting an AI model, we need to confirm this iPhone can provide the camera, GPU and video track that a real-time transformation needs. This test does not upload video or images.</p>

      <section style={panel}>
        <strong>01 / DEVICE CAPABILITIES</strong>
        <p style={muted}>Check GPU compute and the browser features needed to send a transformed camera stream into a video call.</p>
        <button onClick={runChecks} disabled={busy} style={button}>{busy ? "CHECKING DEVICE…" : "RUN DEVICE CHECK"}</button>
        {checks.map(item => <div key={item.label} style={{padding:"13px 0",borderTop:"1px solid #293143",display:"flex",justifyContent:"space-between",gap:12,alignItems:"flex-start"}}>
          <div><strong style={{fontSize:13}}>{item.label}</strong>{item.detail && <p style={{...muted,margin:"5px 0 0"}}>{item.detail}</p>}</div>
          <span style={{fontSize:12,fontWeight:700,color:item.ok ? "#c8ff55" : item.ok === false ? "#ff9c9c" : "#f4c66a",whiteSpace:"nowrap"}}>{item.value}</span>
        </div>)}
      </section>

      <section style={panel}>
        <strong>02 / CAMERA TRACK TEST</strong>
        <p style={muted}>Start the front camera and confirm the browser can produce a live video track. The next step is to pass a processed track into WebRTC.</p>
        <div style={{marginTop:12,background:"#05070c",borderRadius:13,overflow:"hidden",minHeight:210,display:"grid",placeItems:"center"}}>
          <video ref={videoRef} muted playsInline autoPlay style={{width:"100%",maxHeight:420,objectFit:"contain"}}/>
          {!cameraOn && <span style={{color:"#778196",fontSize:13}}>Camera preview appears here</span>}
        </div>
        <button onClick={cameraOn ? stopCamera : startCamera} style={button}>{cameraOn ? "STOP CAMERA" : "START CAMERA TEST"}</button>
        {error && <p style={{color:"#ff9c9c",fontSize:12,lineHeight:1.5}}>{error}</p>}
        {cameraOn && <p style={{color:"#c8ff55",fontSize:12}}>Camera track is live in this browser.</p>}

        <div style={{marginTop:20,borderTop:"1px solid #293143",paddingTop:16}}>
          <strong>03 / FRAME PIPELINE BENCHMARK</strong>
          <p style={muted}>Measures how quickly this iPhone can copy live camera frames through a browser canvas for five seconds. This is not an AI face-swap test, but it gives us a real baseline before loading a model.</p>
          <canvas ref={canvasRef} width={640} height={360} style={{display:"block",width:"100%",height:"auto",maxHeight:360,objectFit:"contain",marginTop:12,borderRadius:12,background:"#05070c"}} />
          <button onClick={runFrameBenchmark} disabled={!cameraOn || benchmarkBusy} style={{...button,opacity:!cameraOn || benchmarkBusy ? 0.55 : 1}}>{benchmarkBusy ? "MEASURING FRAMES…" : "RUN 5-SECOND FRAME TEST"}</button>
          {benchmark && <div style={{marginTop:12,padding:14,borderRadius:12,background:"#0b101a",border:"1px solid #293143"}}><strong style={{color:"#c8ff55",fontSize:24}}>{benchmark.fps} FPS</strong><p style={{...muted,margin:"4px 0"}}>{benchmark.frames} frames processed in five seconds · {benchmark.status}</p></div>}
        </div>

      </section>

      <section style={{...panel,borderColor:"#6b5727",background:"#211b10"}}>
        <strong style={{color:"#f4c66a"}}>WHAT THIS TEST DOES — AND DOESN'T DO</strong>
        <p style={{...muted,color:"#d0c4a9"}}>The frame test measures the camera-to-canvas pipeline only. It is not an AI face swap and does not predict final model speed. We still need to validate model support, memory use, heat and battery impact before enabling transformations in calls.</p>
      </section>
    </div>
  </main>;
}

const panel: React.CSSProperties = {marginTop:16,padding:16,border:"1px solid #293143",borderRadius:18,background:"#111622"};
const muted: React.CSSProperties = {color:"#a4adbd",fontSize:12,lineHeight:1.65};
const button: React.CSSProperties = {display:"block",width:"100%",marginTop:12,padding:"15px 14px",border:0,borderRadius:11,background:"#c8ff55",color:"#10140a",fontWeight:800,fontSize:12,letterSpacing:1,cursor:"pointer"};
