import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

export const runtime = "nodejs";
export const maxDuration = 300;

function configure() {
  const key = process.env.FAL_KEY;
  if (!key) throw new Error("FAL_KEY is missing. Add it to Vercel Environment Variables.");
  fal.config({ credentials: key });
}

export async function POST(request: NextRequest) {
  try {
    configure();
    const form = await request.formData();
    const video = form.get("video");
    const reference = form.get("reference");
    const prompt = String(form.get("prompt") || "");
    if (!(video instanceof File) || !(reference instanceof File)) {
      return NextResponse.json({ error: "Upload both a source video and a reference image." }, { status: 400 });
    }
    if (!video.type.startsWith("video/") || !reference.type.startsWith("image/")) {
      return NextResponse.json({ error: "The source must be a video and the reference must be an image." }, { status: 400 });
    }
    if (video.size > 200 * 1024 * 1024 || reference.size > 20 * 1024 * 1024) {
      return NextResponse.json({ error: "Video limit is 200 MB and reference image limit is 20 MB." }, { status: 400 });
    }
    const videoUrl = await fal.storage.upload(video);
    const imageUrl = await fal.storage.upload(reference);
    const submitted = await fal.queue.submit("fal-ai/recast-pro", {
      input: {
        video_url: videoUrl,
        reference_image_urls: [imageUrl],
        prompt: prompt || "Replace the main person with @Image1, preserving the original motion, expressions, camera, background and audio.",
        keep_original_outfit: true,
        resolution: "720p",
        enable_safety_checker: true,
      },
    });
    return NextResponse.json({ requestId: submitted.request_id, status: "IN_QUEUE" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not submit transformation.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    configure();
    const requestId = request.nextUrl.searchParams.get("requestId");
    if (!requestId || !/^[a-zA-Z0-9-]{8,100}$/.test(requestId)) {
      return NextResponse.json({ error: "A valid requestId is required." }, { status: 400 });
    }
    const status = await fal.queue.status("fal-ai/recast-pro", { requestId, logs: false });
    if (status.status === "COMPLETED") {
      const result = await fal.queue.result("fal-ai/recast-pro", { requestId });
      return NextResponse.json({ status: "COMPLETED", result: result.data });
    }
    return NextResponse.json({ status: status.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not check transformation status.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
