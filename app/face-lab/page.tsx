"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";

type Point = { x: number; y: number; z?: number };

export default function FaceLab() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const imageLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
  const photoLandmarksRef = useRef<Point[] | null>(null);
  const trianglesRef = useRef<number[][]>([]);
  const rafRef = useRef<number>(0);
  const lastVideoTimeRef = useRef(-1);
  const [status, setStatus] = useState("Upload a reference face photo to begin");
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [photoName, setPhotoName] = useState("");
  const [photoReady, setPhotoReady] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [fps, setFps] = useState(0);

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    landmarkerRef.current?.close();
    imageLandmarkerRef.current?.close();
  }, []);

  function buildTriangles() {
    const connections = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
    const adjacency = new Map<number, Set<number>>();
    for (const edge of connections) {
      if (!adjacency.has(edge.start)) adjacency.set(edge.start, new Set());
      if (!adjacency.has(edge.end)) adjacency.set(edge.end, new Set());
      adjacency.get(edge.start)!.add(edge.end);
      adjacency.get(edge.end)!.add(edge.start);
    }
    const triangles: number[][] = [];
    for (const [a, neighbours] of adjacency) {
      for (const b of neighbours) {
        if (b <= a) continue;
        const common = adjacency.get(b);
        if (!common) continue;
        for (const c of common) {
          if (c <= b || !neighbours.has(c)) continue;
          triangles.push([a, b, c]);
        }
      }
    }
    return triangles;
  }

  async function loadPhoto(file?: File) {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) {
      setError("Choose a JPG, PNG or HEIC image.");
      return;
    }
    setStatus("Preparing your reference photo…");
    try {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = async () => {
        try {
          const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
          if (!imageLandmarkerRef.current) {
            imageLandmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate: "GPU" },
              runningMode: "IMAGE",
              numFaces: 1
            }).catch(async () => FaceLandmarker.createFromOptions(vision, {
              baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate: "CPU" },
              runningMode: "IMAGE",
              numFaces: 1
            }));
          }
          const result = imageLandmarkerRef.current.detect(image);
          const landmarks = result.faceLandmarks?.[0] as Point[] | undefined;
          if (!landmarks || landmarks.length < 400) {
            URL.revokeObjectURL(url);
            setStatus("No clear face found in that photo");
            setError("Try a clear, front-facing photo with one person, eyes open, good lighting and the whole face visible.");
            return;
          }
          if (photoRef.current?.src.startsWith("blob:")) URL.revokeObjectURL(photoRef.current.src);
          photoRef.current = image;
          photoLandmarksRef.current = landmarks;
          trianglesRef.current = buildTriangles();
          setPhotoName(file.name);
          setPhotoReady(true);
          setStatus("Reference photo ready — start camera tracking");
          URL.revokeObjectURL(url);
        } catch (e) {
          URL.revokeObjectURL(url);
          setStatus("Could not prepare photo");
          setError(e instanceof Error ? e.message : "The photo could not be processed.");
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        setStatus("Could not open photo");
        setError("Try saving the image as JPG or PNG and upload it again.");
      };
      image.src = url;
    } catch (e) {
      setStatus("Could not prepare photo");
      setError(e instanceof Error ? e.message : "The photo could not be processed.");
    }
  }

  function drawPhotoFace(live: Point[]) {
    const canvas = canvasRef.current;
    const image = photoRef.current;
    const source = photoLandmarksRef.current;
    if (!canvas || !image || !source || live.length < 400) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const video = videoRef.current;
    if (video && video.videoWidth > 0 && (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight)) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    const triangles = trianglesRef.current;
    for (const [ia, ib, ic] of triangles) {
      const s0 = source[ia], s1 = source[ib], s2 = source[ic];
      const d0 = live[ia], d1 = live[ib], d2 = live[ic];
      if (!s0 || !s1 || !s2 || !d0 || !d1 || !d2) continue;
      const x0 = s0.x * image.naturalWidth, y0 = s0.y * image.naturalHeight;
      const x1 = s1.x * image.naturalWidth, y1 = s1.y * image.naturalHeight;
      const x2 = s2.x * image.naturalWidth, y2 = s2.y * image.naturalHeight;
      const u0 = d0.x * width, v0 = d0.y * height;
      const u1 = d1.x * width, v1 = d1.y * height;
      const u2 = d2.x * width, v2 = d2.y * height;
      const dx1 = x1 - x0, dy1 = y1 - y0, dx2 = x2 - x0, dy2 = y2 - y0;
      const det = dx1 * dy2 - dx2 * dy1;
      if (Math.abs(det) < 0.0001) continue;
      const a = ((u1 - u0) * dy2 - (u2 - u0) * dy1) / det;
      const c = (dx1 * (u2 - u0) - dx2 * (u1 - u0)) / det;
      const b = ((v1 - v0) * dy2 - (v2 - v0) * dy1) / det;
      const d = (dx1 * (v2 - v0) - dx2 * (v1 - v0)) / det;
      const e = u0 - a * x0 - c * y0;
      const f = v0 - b * x0 - d * y0;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(u0, v0);
      ctx.lineTo(u1, v1);
      ctx.lineTo(u2, v2);
      ctx.closePath();
      ctx.clip();
      ctx.setTransform(a, b, c, d, e, f);
      ctx.drawImage(image, 0, 0);
      ctx.restore();
    }
  }

  async function startTracking() {
    if (running) return;
    setError("");
    const video = videoRef.current;
    if (!video) return;
    try {
      setStatus("Requesting iPhone camera…");
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: "user", width: { ideal: 640, max: 960 }, height: { ideal: 480, max: 720 }, frameRate: { ideal: 24, max: 30 } }
      });
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      setCameraReady(true);
      setStatus("Loading face tracking…");
      const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      let landmarker: FaceLandmarker;
      try {
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate: "GPU" },
          runningMode: "VIDEO", numFaces: 1
        });
      } catch {
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate: "CPU" },
          runningMode: "VIDEO", numFaces: 1
        });
      }
      landmarkerRef.current = landmarker;
      setRunning(true);
      setStatus(photoReady ? "Photo face replacement active" : "Face tracking active — upload a reference photo to see replacement");
      let frames = 0;
      let fpsStart = performance.now();
      let lastUi = 0;
      const loop = () => {
        rafRef.current = requestAnimationFrame(loop);
        if (!video || !landmarkerRef.current || video.readyState < 2 || video.currentTime === lastVideoTimeRef.current) return;
        lastVideoTimeRef.current = video.currentTime;
        const result = landmarkerRef.current.detectForVideo(video, performance.now());
        const landmarks = result.faceLandmarks?.[0] as Point[] | undefined;
        const found = !!landmarks?.length;
        if (found && photoRef.current && photoLandmarksRef.current && landmarks) drawPhotoFace(landmarks);
        else {
          const ctx = canvasRef.current?.getContext("2d");
          if (ctx && canvasRef.current) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
        const now = performance.now();
        frames++;
        if (now - fpsStart >= 1000) {
          setFps(Math.round(frames * 1000 / (now - fpsStart)));
          frames = 0;
          fpsStart = now;
        }
        if (now - lastUi > 400) {
          setFaceDetected(found);
          lastUi = now;
        }
      };
      loop();
    } catch (e) {
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      setRunning(false);
      setCameraReady(false);
      setStatus("Face tracking could not start");
      setError(e instanceof Error ? e.message : "Camera permission or face tracking failed. Try Safari and allow camera access.");
    }
  }

  function stopTracking() {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    lastVideoTimeRef.current = -1;
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    setCameraReady(false);
    setRunning(false);
    setFaceDetected(false);
    setFps(0);
    setStatus(photoReady ? "Reference photo ready" : "Upload a reference face photo to begin");
  }

  return <main style={{minHeight:"100vh",background:"#090b12",color:"#f4f5f8",fontFamily:"Arial,sans-serif",padding:"22px 16px 40px"}}>
    <div style={{maxWidth:780,margin:"0 auto"}}>
      <Link href="/" style={{color:"#c8ff55",textDecoration:"none",fontSize:12}}>← BACK TO MIRROR-CALL</Link>
      <p style={{color:"#c8ff55",fontSize:10,letterSpacing:2,marginTop:30}}>MIRROR-CALL / PHOTO FACE LAB</p>
      <h1 style={{fontSize:"clamp(34px,8vw,52px)",lineHeight:1.05,margin:"12px 0"}}>Use a real photo.<br/>Drive it with your face.</h1>
      <p style={{color:"#9da6b7",lineHeight:1.65,fontSize:14}}>Upload one clear, front-facing portrait. Face Lab maps that photo onto your live facial movements. This is an experimental 2D photo warp, not yet a seamless AI face swap. Your photo and camera stay in this browser.</p>
      <div style={{marginTop:18,border:"1px solid #252c3b",borderRadius:15,overflow:"hidden",background:"#111520"}}>
        <div style={{padding:15}}>
          <div style={{fontSize:12,fontWeight:700,marginBottom:9}}>LIVE CAMERA + PHOTO FACE</div>
          <div style={{position:"relative",width:"100%",aspectRatio:"4 / 3",maxHeight:390,overflow:"hidden",borderRadius:11,background:"#05070c"}}>
            <video ref={videoRef} playsInline muted autoPlay style={{position:"absolute",inset:0,display:"block",width:"100%",height:"100%",objectFit:"cover",transform:"scaleX(-1)"}}/>
            <canvas ref={canvasRef} style={{position:"absolute",inset:0,width:"100%",height:"100%",transform:"scaleX(-1)",pointerEvents:"none"}}/>
            {!cameraReady && <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",padding:20,textAlign:"center",color:"#aab4c5",fontSize:13}}>Start face tracking to see your camera here.</div>}
            {cameraReady && <div style={{position:"absolute",left:10,top:10,background:"#c8ff55",color:"#10140a",borderRadius:20,padding:"5px 9px",fontSize:10,fontWeight:800}}>LIVE</div>}
          </div>
          <p style={{fontSize:11,color:"#aab4c5",lineHeight:1.5,margin:"9px 0 0"}}>The uploaded photo is warped over your face as you move. Try to keep both faces facing forward.</p>
        </div>
        <div style={{padding:15,borderTop:"1px solid #252c3b"}}>
          <div style={{fontSize:12,color:"#c8ff55",fontWeight:700}}>{status}</div>
          {photoName && <p style={{fontSize:11,color:"#aab4c5",margin:"7px 0"}}>{photoName} · {photoReady ? "face landmarks found" : "processing"}</p>}
          <label style={{display:"flex",alignItems:"center",justifyContent:"center",padding:14,marginTop:12,borderRadius:9,background:"#252e40",color:"#f4f5f8",fontSize:13,fontWeight:700}}>
            Upload reference face photo (JPG / PNG)
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" onChange={e => loadPhoto(e.target.files?.[0])} style={{display:"none"}}/>
          </label>
          <button onClick={running ? stopTracking : startTracking} style={{width:"100%",border:0,borderRadius:9,padding:15,marginTop:10,background:running?"#30394b":"#c8ff55",color:running?"#fff":"#10140a",fontWeight:800,fontSize:14}}>{running ? "Stop face tracking" : "Start iPhone face tracking"}</button>
          <div style={{display:"flex",justifyContent:"space-between",gap:10,marginTop:12,fontSize:11,color:"#aab4c5"}}>
            <span>{faceDetected ? "Face detected" : running ? "Looking for face…" : "Camera is off"}</span>
            <span>{running ? fps + " tracking FPS" : "Not tracking"}</span>
          </div>
          {error && <p style={{color:"#ff9999",fontSize:12,lineHeight:1.6,marginTop:12}}>{error}</p>}
        </div>
      </div>
      <div style={{marginTop:14,padding:14,border:"1px solid #252c3b",borderRadius:12,background:"#111520"}}>
        <p style={{fontSize:12,fontWeight:700,margin:"0 0 7px"}}>Best photo for the test</p>
        <p style={{fontSize:11,color:"#aab4c5",lineHeight:1.7,margin:0}}>Use one adult face, looking straight at the camera, evenly lit, with eyes, nose, mouth and jaw clearly visible. A single photo cannot reveal the far side of a face, so large head turns may stretch the image. Use a photo you own or have permission to use.</p>
      </div>
      <p style={{fontSize:10,color:"#778397",lineHeight:1.7,marginTop:14}}>Prototype only: this first photo-based test deforms a still image using live face landmarks. It does not generate unseen angles, reconstruct a full head, or connect to the live call yet.</p>
    </div>
  </main>;
}
