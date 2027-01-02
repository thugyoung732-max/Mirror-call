"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export default function StudioPage() {
  const [videoUrl, setVideoUrl] = useState("");
  const [videoName, setVideoName] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageName, setImageName] = useState("");
  const [prompt, setPrompt] = useState("Replace only the person's head, face and hairstyle with the identity in the reference image. Preserve the original body, clothing, gestures, posture, camera angle, background, lighting and movement. Keep natural expressions and accurate speech timing. Maintain the replacement identity consistently throughout the clip.");
  const [status, setStatus] = useState("Add a source video and a reference identity to prepare a project.");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const videoInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (videoUrl.startsWith("blob:")) URL.revokeObjectURL(videoUrl);
    if (imageUrl.startsWith("blob:")) URL.revokeObjectURL(imageUrl);
  }, [videoUrl, imageUrl]);

  function chooseVideo(file?: File) {
    if (!file) return;
    setError("");
    setReady(false);
    if (!file.type.startsWith("video/")) {
      setError("Choose a video file such as MP4 or MOV.");
      return;
    }
    if (file.size > 250 * 1024 * 1024) {
      setError("This prototype accepts videos up to 250 MB.");
      return;
    }
    setVideoUrl(old => { if (old.startsWith("blob:")) URL.revokeObjectURL(old); return URL.createObjectURL(file); });
    setVideoName(file.name);
    setStatus("Source video added. Add a reference identity.");
  }

  function chooseImage(file?: File) {
    if (!file) return;
    setError("");
    setReady(false);
    if (!file.type.startsWith("image/")) {
      setError("Choose a JPG, PNG or WebP reference image.");
      return;
    }
    setImageUrl(old => { if (old.startsWith("blob:")) URL.revokeObjectURL(old); return URL.createObjectURL(file); });
    setImageName(file.name);
    setStatus("Reference identity added. Check the preview and prepare the project.");
  }

  function prepare() {
    setError("");
    if (!videoUrl || !imageUrl) {
      setError("Add both a source video and a reference identity first.");
      return;
    }
    setReady(true);
    setStatus("Project prepared. The AI video transformation engine still needs to be connected.");
  }

  return <main style={{minHeight:"100vh",background:"#090b12",color:"#f4f5f8",fontFamily:"Arial,sans-serif",padding:"22px 16px 48px"}}>
    <div style={{maxWidth:850,margin:"0 auto"}}>
      <Link href="/" style={{color:"#c8ff55",textDecoration:"none",fontSize:12,fontWeight:700}}>← BACK TO MIRROR-CALL</Link>
      <p style={{color:"#c8ff55",fontSize:10,letterSpacing:2,marginTop:30}}>MIRROR-CALL / STUDIO</p>
      <h1 style={{fontSize:"clamp(36px,9vw,58px)",lineHeight:1.02,margin:"12px 0"}}>Become someone<br/>else on video.</h1>
      <p style={{color:"#a4adbd",lineHeight:1.65,fontSize:14,maxWidth:650}}>Build a transformation from your own video and a reference identity. Your original movement and surroundings are the source; the selected identity is the visual target.</p>

      <section style={{marginTop:22,padding:16,border:"1px solid #293143",borderRadius:18,background:"#111622"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
          <strong style={{fontSize:15}}>01 / SOURCE VIDEO</strong>
          <span style={{fontSize:11,color:"#a4adbd"}}>MP4 · MOV · up to 250 MB</span>
        </div>
        <div style={{marginTop:13,background:"#080b12",border:"1px dashed #46516a",borderRadius:13,minHeight:170,display:"grid",placeItems:"center",overflow:"hidden"}}>
          {videoUrl ? <video src={videoUrl} controls playsInline style={{width:"100%",maxHeight:420,objectFit:"contain"}}/> : <div style={{textAlign:"center",padding:24,color:"#a4adbd"}}><div style={{fontSize:34,marginBottom:8}}>▣</div><strong style={{color:"#f4f5f8"}}>Your original footage</strong><p style={{fontSize:12,lineHeight:1.5}}>Choose a short clip where your face and upper body are visible.</p></div>}
        </div>
        <button onClick={() => videoInput.current?.click()} style={buttonStyle}>{videoUrl ? "CHANGE SOURCE VIDEO" : "CHOOSE SOURCE VIDEO"}</button>
        <input ref={videoInput} type="file" accept="video/mp4,video/quicktime,video/webm,video/*" hidden onChange={e => chooseVideo(e.target.files?.[0])}/>
        {videoName && <p style={fileStyle}>✓ {videoName}</p>}
      </section>

      <section style={{marginTop:14,padding:16,border:"1px solid #293143",borderRadius:18,background:"#111622"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
          <strong style={{fontSize:15}}>02 / REFERENCE IDENTITY</strong>
          <span style={{fontSize:11,color:"#a4adbd"}}>JPG · PNG · WebP</span>
        </div>
        <div style={{marginTop:13,background:"#080b12",border:"1px dashed #46516a",borderRadius:13,minHeight:170,display:"grid",placeItems:"center",overflow:"hidden"}}>
          {imageUrl ? <img src={imageUrl} alt="Selected reference identity" style={{width:"100%",maxHeight:340,objectFit:"contain"}}/> : <div style={{textAlign:"center",padding:24,color:"#a4adbd"}}><div style={{fontSize:34,marginBottom:8}}>◎</div><strong style={{color:"#f4f5f8"}}>The identity to transform into</strong><p style={{fontSize:12,lineHeight:1.5}}>Use a clear image with the face visible. Only use images you have permission to use.</p></div>}
        </div>
        <button onClick={() => imageInput.current?.click()} style={buttonStyle}>{imageUrl ? "CHANGE REFERENCE IMAGE" : "CHOOSE REFERENCE IMAGE"}</button>
        <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => chooseImage(e.target.files?.[0])}/>
        {imageName && <p style={fileStyle}>✓ {imageName}</p>}
      </section>

      <section style={{marginTop:14,padding:16,border:"1px solid #293143",borderRadius:18,background:"#111622"}}>
        <strong style={{fontSize:15}}>03 / TRANSFORMATION INSTRUCTIONS</strong>
        <textarea value={prompt} onChange={e => {setPrompt(e.target.value);setReady(false);}} rows={6} style={{display:"block",width:"100%",boxSizing:"border-box",marginTop:13,padding:13,borderRadius:12,border:"1px solid #39445a",background:"#080b12",color:"#f4f5f8",fontSize:13,lineHeight:1.6,resize:"vertical"}}/>
        <button onClick={prepare} style={{...buttonStyle,background:"#c8ff55",color:"#10140a"}}>PREPARE TRANSFORMATION</button>
        {status && <p style={{fontSize:12,color:ready?"#c8ff55":"#a4adbd",lineHeight:1.5,marginBottom:0}}>{status}</p>}
        {error && <p style={{fontSize:12,color:"#ff8e8e",lineHeight:1.5}}>{error}</p>}
      </section>

      <section style={{marginTop:14,padding:16,border:"1px solid #6b5727",borderRadius:18,background:"#211b10"}}>
        <div style={{fontSize:11,color:"#f4c66a",letterSpacing:1.4,fontWeight:700}}>AI PROCESSING ENGINE · NOT CONNECTED YET</div>
        <h2 style={{fontSize:21,margin:"10px 0 8px"}}>{ready ? "Your project is ready for processing" : "Transformation engine is the next build step"}</h2>
        <p style={{fontSize:13,color:"#d0c4a9",lineHeight:1.65,margin:0}}>This studio currently prepares and previews your inputs locally. It does not generate a face-swapped video yet. Realistic video-to-video replacement requires a compatible AI model and compute/API access; we will connect that next rather than show you a fake result.</p>
      </section>

      <p style={{fontSize:11,color:"#778196",lineHeight:1.6,marginTop:20}}>Your selected files are previewed in this browser. This page does not upload them to a server.</p>
    </div>
  </main>;
}

const buttonStyle: React.CSSProperties = {display:"block",width:"100%",marginTop:12,padding:"15px 14px",border:0,borderRadius:11,background:"#293244",color:"#f4f5f8",fontWeight:800,fontSize:12,letterSpacing:1,cursor:"pointer"};
const fileStyle: React.CSSProperties = {fontSize:12,color:"#c8ff55",overflowWrap:"anywhere"};
