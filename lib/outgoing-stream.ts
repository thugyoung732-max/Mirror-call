/**
 * Builds the stream sent to the remote peer.
 *
 * Keep microphone audio from the original camera stream. When a real AI
 * processor is available, pass its generated video track as processedVideoTrack.
 * Without one, the original camera video track is used unchanged.
 */
export function buildOutgoingStream(
  cameraStream: MediaStream,
  processedVideoTrack?: MediaStreamTrack,
): MediaStream {
  const cameraVideoTrack = cameraStream.getVideoTracks()[0];
  const outgoingVideoTrack = processedVideoTrack ?? cameraVideoTrack;

  if (!outgoingVideoTrack) {
    throw new Error("No outgoing video track is available.");
  }

  return new MediaStream([
    outgoingVideoTrack,
    ...cameraStream.getAudioTracks(),
  ]);
}
