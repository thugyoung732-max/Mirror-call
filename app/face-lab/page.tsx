"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FilesetResolver, FaceLandmarker } from "@mediapipe/tasks-vision";

type FaceShape = { categoryName: string; score: number };

export default function FaceLab() {
  const mountRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const camera3dRef = useRef<THREE.PerspectiveCamera | null>(null);
  const modelRef = useRef<THREE.Object3D | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const renderRafRef = useRef<number>(0);
  const trackingRafRef = useRef<number>(0);
  const lastVideoTimeRef = useRef(-1);
  const morphTargetsRef = useRef<Array<{ mesh: THREE.Mesh; dictionary: Record<string, number>; influences: number[] }>>([]);
  const headBoneRef = useRef<THREE.Bone | null>(null);
  const headRestRef = useRef<THREE.Quaternion | null>(null);
  const headSmoothRef = useRef(new THREE.Quaternion());
  const [status, setStatus] = useState("Upload a face-rigged GLB to begin");
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [modelName, setModelName] = useState("");
  const [shapeCount, setShapeCount] = useState(0);
  const [faceDetected, setFaceDetected] = useState(false);
  const [fps, setFps] = useState(0);
  const permissionNote = "Use only a person's likeness when you have permission.";

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#101521");
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(0, 1.35, 3.7);
    camera3dRef.current = camera;
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;
    scene.add(new THREE.HemisphereLight(0xe8efff, 0x34313b, 2));
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(2, 4, 3);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xb6caff, 0.75);
    fill.position.set(-3, 2, -2);
    scene.add(fill);
    const resize = () => {
      if (!mountRef.current || !camera3dRef.current || !rendererRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      camera3dRef.current.aspect = w / Math.max(1, h);
      camera3dRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const render = () => {
      renderRafRef.current = requestAnimationFrame(render);
      renderer.render(scene, camera);
    };
    render();
    return () => {
      cancelAnimationFrame(renderRafRef.current);
      cancelAnimationFrame(trackingRafRef.current);
      observer.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      scene.clear();
    };
  }, []);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    landmarkerRef.current?.close();
  }, []);

  async function loadModel(file?: File) {
    if (!file) return;
    setError("");
    if (!file.name.toLowerCase().endsWith(".glb")) {
      setError("Please choose a .glb file. The model needs facial morph targets (blendshapes) to copy expressions.");
      return;
    }
    const scene = sceneRef.current;
    if (!scene) return;
    setStatus("Loading 3D character…");
    try {
      if (modelRef.current) {
        scene.remove(modelRef.current);
        modelRef.current.traverse(obj => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach(mat => mat.dispose());
          }
        });
      }
      const url = URL.createObjectURL(file);
      const gltf = await new GLTFLoader().loadAsync(url);
      URL.revokeObjectURL(url);
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      if (!Number.isFinite(size.y) || size.y <= 0) throw new Error("The file does not contain a visible 3D model.");
      model.position.sub(center);
      model.position.y += size.y / 2;
      model.scale.setScalar(2.1 / size.y);
      scene.add(model);
      modelRef.current = model;
      const targets: Array<{ mesh: THREE.Mesh; dictionary: Record<string, number>; influences: number[] }> = [];
      const headCandidates: THREE.Bone[] = [];
      model.traverse(obj => {
        const candidate = obj as THREE.Mesh;
        if (candidate.isMesh && candidate.morphTargetDictionary && candidate.morphTargetInfluences) {
          targets.push({ mesh: candidate, dictionary: candidate.morphTargetDictionary as Record<string, number>, influences: candidate.morphTargetInfluences });
        }
        if (obj instanceof THREE.Bone && /(^|[:_. -])head($|[:_. -])/i.test(obj.name)) headCandidates.push(obj);
        else if (obj instanceof THREE.Bone && /head/i.test(obj.name)) headCandidates.push(obj);
      });
      const head = headCandidates[0] ?? null;
      morphTargetsRef.current = targets;
      headBoneRef.current = head;
      headRestRef.current = head ? head.quaternion.clone() : null;
      headSmoothRef.current.identity();
      const names = new Set<string>();
      targets.forEach(target => Object.keys(target.dictionary).forEach(name => names.add(name.toLowerCase().replace(/[^a-z0-9]/g, ""))));
      setShapeCount(names.size);
      setModelName(file.name);
      const fit = new THREE.Box3().setFromObject(model);
      const fitCenter = fit.getCenter(new THREE.Vector3());
      const fitSize = fit.getSize(new THREE.Vector3());
      const modelCamera = camera3dRef.current;
      if (modelCamera) {
        // Tight portrait framing to match the live camera preview:
        // head, shoulders and upper chest rather than the full T-pose.
        const portraitTarget = new THREE.Vector3(
          fitCenter.x,
          fit.min.y + fitSize.y * 0.80,
          fitCenter.z
        );
        modelCamera.position.set(portraitTarget.x, portraitTarget.y, portraitTarget.z + 1.65);
        modelCamera.lookAt(portraitTarget);
      }
      setStatus(targets.length ? "Character loaded — ready for facial tracking" : "Model loaded — no facial blendshapes found");
      if (!targets.length) setError("This GLB has no facial morph targets. It can be displayed, but it cannot copy your expressions yet. We need a face-rigged model with ARKit-style blendshapes.");
    } catch (e) {
      setStatus("Could not load model");
      setError(e instanceof Error ? e.message : "The GLB file could not be opened.");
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
      setStatus("Loading face tracking model…");
      const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      let landmarker: FaceLandmarker;
      try {
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate: "GPU" },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        });
      } catch {
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate: "CPU" },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        });
      }
      landmarkerRef.current = landmarker;
      setRunning(true);
      setStatus("Face tracking active");
      let frames = 0;
      let fpsStart = performance.now();
      let lastUi = 0;
      const loop = () => {
        trackingRafRef.current = requestAnimationFrame(loop);
        if (!video || !landmarkerRef.current || video.readyState < 2 || video.currentTime === lastVideoTimeRef.current) return;
        lastVideoTimeRef.current = video.currentTime;
        const result = landmarkerRef.current.detectForVideo(video, performance.now());
        const categories = (result.faceBlendshapes?.[0]?.categories ?? []) as FaceShape[];
        const found = !!result.faceLandmarks?.[0]?.length;
        if (found) {
          const scores = new Map(categories.map(item => [item.categoryName.toLowerCase().replace(/[^a-z0-9]/g, ""), item.score]));
          for (const target of morphTargetsRef.current) {
            for (const [name, index] of Object.entries(target.dictionary)) {
              const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
              const score = scores.get(key);
              if (score !== undefined) target.influences[index] = target.influences[index] * 0.55 + score * 0.45;
            }
          }
          const points = result.faceLandmarks?.[0] ?? [];
          const leftEye = points[33];
          const rightEye = points[263];
          const nose = points[1];
          const forehead = points[10];
          const chin = points[152];
          if (leftEye && rightEye && nose && forehead && chin && headBoneRef.current && headRestRef.current) {
            const eyeMidX = (leftEye.x + rightEye.x) / 2;
            const eyeMidY = (leftEye.y + rightEye.y) / 2;
            const eyeWidth = Math.max(0.001, Math.abs(rightEye.x - leftEye.x));
            const yaw = THREE.MathUtils.clamp((nose.x - eyeMidX) / eyeWidth * 1.25, -0.65, 0.65);
            const pitch = THREE.MathUtils.clamp(((nose.y - eyeMidY) / Math.max(0.001, chin.y - forehead.y) - 0.38) * 1.2, -0.4, 0.4);
            const roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x);
            const target = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, -yaw, -roll, "YXZ"));
            headSmoothRef.current.slerp(target, 0.28);
            headBoneRef.current.quaternion.copy(headRestRef.current).multiply(headSmoothRef.current);
          }
        } else {
          for (const target of morphTargetsRef.current) target.influences.fill(0);
        }
        const now = performance.now();
        frames++;
        if (now - fpsStart >= 1000) {
          setFps(Math.round(frames * 1000 / (now - fpsStart)));
          frames = 0;
          fpsStart = now;
        }
        if (now - lastUi > 500) {
          setFaceDetected(found);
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
      setCameraReady(false);
      setStatus("Face tracking could not start");
      setError(e instanceof Error ? e.message : "Camera permission or face tracking failed. Try Safari and allow camera access.");
    }
  }

  function stopTracking() {
    cancelAnimationFrame(trackingRafRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraReady(false);
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    lastVideoTimeRef.current = -1;
    setRunning(false);
    setFaceDetected(false);
    setFps(0);
    setStatus(modelRef.current ? "Tracking stopped" : "Upload a face-rigged GLB to begin");
  }

  return <main style={{minHeight:"100vh",background:"#090b12",color:"#f4f5f8",fontFamily:"Arial,sans-serif",padding:"22px 16px 40px"}}>
    <div style={{maxWidth:780,margin:"0 auto"}}>
      <Link href="/" style={{color:"#c8ff55",textDecoration:"none",fontSize:12}}>← BACK TO MIRROR-CALL</Link>
      <p style={{color:"#c8ff55",fontSize:10,letterSpacing:2,marginTop:30}}>MIRROR-CALL / FACE LAB</p>
      <h1 style={{fontSize:"clamp(34px,8vw,52px)",lineHeight:1.05,margin:"12px 0"}}>Make a character<br/>move like you.</h1>
      <p style={{color:"#9da6b7",lineHeight:1.65,fontSize:14}}>A local iPhone test for driving a 3D person's expressions and head movement from your camera. Your camera video stays in this browser and is not uploaded by this page.</p>
      <div style={{marginTop:18,border:"1px solid #252c3b",borderRadius:15,overflow:"hidden",background:"#111520"}}>
        <div style={{padding:15,borderBottom:"1px solid #252c3b"}}>
          <div style={{fontSize:12,fontWeight:700,marginBottom:9}}>YOUR LIVE CAMERA</div>
          <div style={{position:"relative",width:"100%",aspectRatio:"4 / 3",maxHeight:360,overflow:"hidden",borderRadius:11,background:"#05070c"}}>
            <video ref={videoRef} playsInline muted autoPlay style={{display:"block",width:"100%",height:"100%",objectFit:"cover",transform:"scaleX(-1)"}}/>
            {!cameraReady && <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",padding:20,textAlign:"center",color:"#aab4c5",fontSize:13}}>Tap “Start iPhone face tracking” to see yourself here.</div>}
            {cameraReady && <div style={{position:"absolute",left:10,top:10,background:"#c8ff55",color:"#10140a",borderRadius:20,padding:"5px 9px",fontSize:10,fontWeight:800}}>LIVE</div>}
          </div>
          <p style={{fontSize:11,color:"#aab4c5",lineHeight:1.5,margin:"9px 0 0"}}>This is your camera preview. It stays on your device and is not sent anywhere by Face Lab.</p>
        </div>
        <div style={{padding:"13px 15px 0",fontSize:12,fontWeight:700}}>3D CHARACTER PREVIEW</div>
        <div ref={mountRef} style={{height:"min(42vh,340px)",minHeight:240,width:"100%"}}/>
        <div style={{padding:15,borderTop:"1px solid #252c3b"}}>
          <div style={{fontSize:12,color:"#c8ff55",fontWeight:700}}>{status}</div>
          {modelName && <p style={{fontSize:11,color:"#aab4c5",margin:"7px 0"}}>{modelName} · {shapeCount} facial morph targets detected</p>}
          <label style={{display:"flex",alignItems:"center",justifyContent:"center",padding:14,marginTop:12,borderRadius:9,background:"#252e40",color:"#f4f5f8",fontSize:13,fontWeight:700}}>
            Upload face-rigged character (.GLB)
            <input type="file" accept=".glb,model/gltf-binary" onChange={e => loadModel(e.target.files?.[0])} style={{display:"none"}}/>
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
        <p style={{fontSize:12,fontWeight:700,margin:"0 0 7px"}}>What the character needs</p>
        <p style={{fontSize:11,color:"#aab4c5",lineHeight:1.7,margin:0}}>For expressions, the GLB needs facial morph targets such as eyeBlinkLeft, mouthSmileLeft and jawOpen. A head bone is recommended for head turns. A normal rigged mannequin without facial morph targets cannot reproduce facial expressions.</p>
        <p style={{fontSize:11,color:"#aab4c5",lineHeight:1.7,margin:"9px 0 0"}}>{permissionNote}</p>
      </div>
      <p style={{fontSize:10,color:"#778397",lineHeight:1.7,marginTop:14}}>Prototype only: this page tests face tracking and avatar animation. It is not connected to the live call yet, and a successful result still needs iPhone performance testing.</p>
    </div>

  </main>;
}
