"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

type ModelInfo = { name: string; bones: string[]; clips: string[]; skinnedMeshes: number };

export default function AvatarStudio() {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRef = useRef<THREE.Object3D | null>(null);
  const frameRef = useRef<number>(0);
  const objectUrlRef = useRef<string | null>(null);
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [status, setStatus] = useState("Waiting for a character");
  const [error, setError] = useState("");

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#101521");
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 1.35, 3.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    scene.add(new THREE.HemisphereLight(0xdce8ff, 0x303747, 2.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2.5, 4, 3);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x9bb7ff, 0.7);
    fill.position.set(-3, 2, -2);
    scene.add(fill);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.5, 48),
      new THREE.MeshStandardMaterial({ color: "#202a39", roughness: 0.9 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    scene.add(floor);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 1, 0);
    controls.minDistance = 1.2;
    controls.maxDistance = 8;
    controlsRef.current = controls;

    const resize = () => {
      if (!mountRef.current || !cameraRef.current || !rendererRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      cameraRef.current.aspect = w / Math.max(h, 1);
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    const animate = () => {
      frameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frameRef.current);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      scene.clear();
    };
  }, []);

  async function loadCharacter(file?: File) {
    if (!file) return;
    setError("");
    setInfo(null);
    setStatus("Loading character model…");
    if (!file.name.toLowerCase().endsWith(".glb")) {
      setStatus("GLB file needed");
      setError("For this first test, choose a .glb character file. GLB keeps the model and its textures together.");
      return;
    }
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!scene || !camera || !controls) {
      setError("The 3D preview is still starting. Try again in a moment.");
      return;
    }
    try {
      if (modelRef.current) {
        scene.remove(modelRef.current);
        modelRef.current.traverse(object => {
          if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            materials.forEach(material => material.dispose());
          }
        });
        modelRef.current = null;
      }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      const gltf = await new GLTFLoader().loadAsync(url);
      const model = gltf.scene;
      modelRef.current = model;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      if (!Number.isFinite(size.y) || size.y <= 0) throw new Error("This file doesn't contain a visible 3D character.");
      model.position.sub(center);
      model.position.y += size.y / 2;
      const scale = 2.15 / size.y;
      model.scale.setScalar(scale);
      scene.add(model);

      const boneNames: string[] = [];
      let skinnedMeshes = 0;
      model.traverse(object => {
        if (object instanceof THREE.SkinnedMesh) {
          skinnedMeshes += 1;
          object.skeleton.bones.forEach(bone => {
            if (!boneNames.includes(bone.name)) boneNames.push(bone.name);
          });
        }
      });
      const clips = gltf.animations.map(clip => clip.name || "Unnamed animation");
      setInfo({ name: file.name, bones: boneNames, clips, skinnedMeshes });
      setStatus(skinnedMeshes > 0 ? "Character loaded — checking rig" : "Model loaded — no character rig found");
      controls.target.set(0, 1.05, 0);
      camera.position.set(0, 1.25, 3.8);
      controls.update();
      if (skinnedMeshes === 0) {
        setError("This model has no skinned skeleton. It can be viewed, but it cannot follow your body until you use a rigged humanoid character.");
      }
    } catch (e) {
      setStatus("Could not load character");
      setError(e instanceof Error ? e.message : "The GLB file could not be opened.");
    }
  }

  const humanoidHints = ["hips", "spine", "chest", "neck", "head", "leftarm", "rightarm", "leftforearm", "rightforearm", "leftupleg", "rightupleg", "leftleg", "rightleg", "leftfoot", "rightfoot"];
  const matched = info?.bones.filter(name => humanoidHints.some(hint => name.toLowerCase().replace(/[_. -]/g, "").includes(hint))) ?? [];

  return <main style={{minHeight:"100vh",background:"#090b12",color:"#f4f5f8",fontFamily:"Arial,sans-serif",padding:"22px 16px 40px"}}>
    <div style={{maxWidth:760,margin:"0 auto"}}>
      <Link href="/" style={{color:"#c8ff55",textDecoration:"none",fontSize:12}}>← BACK TO MIRROR-CALL</Link>
      <p style={{color:"#c8ff55",fontSize:10,letterSpacing:2,marginTop:30}}>MIRROR-CALL / CHARACTER LAB</p>
      <h1 style={{fontSize:"clamp(34px,8vw,52px)",lineHeight:1.05,margin:"12px 0"}}>Bring your character<br/>into the room.</h1>
      <p style={{color:"#9da6b7",lineHeight:1.65,fontSize:14}}>Upload a 3D humanoid character to preview it and inspect its skeleton. This is the first step before connecting your live body tracking to the character.</p>
      <div style={{marginTop:20,border:"1px solid #252c3b",borderRadius:15,overflow:"hidden",background:"#111520"}}>
        <div ref={mountRef} style={{height:"min(62vh,480px)",minHeight:300,width:"100%",touchAction:"pan-y"}}/>
        <div style={{padding:16,borderTop:"1px solid #252c3b"}}>
          <div style={{fontSize:12,color:"#c8ff55",fontWeight:700}}>{status}</div>
          <label style={{display:"flex",alignItems:"center",justifyContent:"center",marginTop:13,padding:15,borderRadius:9,background:"#c8ff55",color:"#10140a",fontSize:13,fontWeight:800,cursor:"pointer"}}>
            Choose character (.GLB)
            <input type="file" accept=".glb,model/gltf-binary" onChange={event => loadCharacter(event.target.files?.[0])} style={{display:"none"}}/>
          </label>
          {error && <p style={{color:"#ff9999",fontSize:12,lineHeight:1.6,marginTop:12}}>{error}</p>}
        </div>
      </div>
      {info && <section style={{marginTop:16,padding:16,border:"1px solid #252c3b",borderRadius:12,background:"#111520"}}>
        <h2 style={{fontSize:16,margin:"0 0 12px"}}>Character check</h2>
        <p style={{fontSize:12,color:"#aab4c5",margin:"6px 0"}}>File: {info.name}</p>
        <p style={{fontSize:12,color:"#aab4c5",margin:"6px 0"}}>Skinned meshes: {info.skinnedMeshes}</p>
        <p style={{fontSize:12,color:"#aab4c5",margin:"6px 0"}}>Skeleton bones: {info.bones.length}</p>
        <p style={{fontSize:12,color:"#aab4c5",margin:"6px 0"}}>Animation clips: {info.clips.length ? info.clips.join(", ") : "None included"}</p>
        <p style={{fontSize:12,color:matched.length >= 8 ? "#c8ff55" : "#ffcf78",margin:"12px 0 4px"}}>{matched.length >= 8 ? "Humanoid bone names detected — good starting point." : "Rig detected, but humanoid bone names need a closer check."}</p>
        <details style={{marginTop:10,color:"#9da6b7",fontSize:11}}>
          <summary style={{cursor:"pointer"}}>View bone names</summary>
          <p style={{lineHeight:1.7,overflowWrap:"anywhere"}}>{info.bones.length ? info.bones.join(", ") : "No skeleton bones found."}</p>
        </details>
      </section>}
      <p style={{fontSize:11,color:"#778397",lineHeight:1.7,marginTop:15}}>Use a rigged humanoid .GLB file. A normal image, video, or unrigged 3D model cannot be animated from body tracking. Your selected file is previewed locally in this browser and is not uploaded.</p>
    </div>
  </main>;
}
