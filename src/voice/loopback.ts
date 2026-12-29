/**
 * Sends a sound through a WebRTC connection from this page to itself. Browsers
 * treat a remote stream differently from a local sound, so this shows on the
 * real device whether Web Audio effects work on a voice that arrives over WebRTC.
 */
export async function loopback(ctx: AudioContext, source: AudioNode): Promise<{ voice: AudioNode; live: boolean; close(): void }> {
  const here = new RTCPeerConnection();
  const there = new RTCPeerConnection();
  const sink = ctx.createMediaStreamDestination();
  // Without a media element playing it, Chrome hands Web Audio silence for a remote stream.
  const element = new Audio();
  element.muted = true;
  const close = () => {
    here.close();
    there.close();
    element.srcObject = null;
    source.disconnect();
  };
  try {
    here.onicecandidate = ({ candidate }) => void (candidate && there.addIceCandidate(candidate).catch(() => undefined));
    there.onicecandidate = ({ candidate }) => void (candidate && here.addIceCandidate(candidate).catch(() => undefined));
    const arrived = new Promise<MediaStream>((resolve) => (there.ontrack = ({ streams, track }) => resolve(streams[0] ?? new MediaStream([track]))));
    source.connect(sink);
    here.addTrack(sink.stream.getAudioTracks()[0]!, sink.stream);
    await here.setLocalDescription();
    await there.setRemoteDescription(here.localDescription!);
    await there.setLocalDescription();
    await here.setRemoteDescription(there.localDescription!);
    const stream = await arrived;
    element.srcObject = stream;
    void element.play().catch(() => undefined);
    const voice = ctx.createMediaStreamSource(stream);
    if (await hears(ctx, voice)) return { voice, live: true, close };
  } catch (error) {
    console.warn('WebRTC loopback failed', error);
  }
  close();
  const direct = ctx.createGain();
  source.connect(direct);
  return { voice: direct, live: false, close: () => source.disconnect() };
}

/** True once any sound arrives; false after four seconds of nothing. */
async function hears(ctx: AudioContext, voice: AudioNode): Promise<boolean> {
  const meter = ctx.createAnalyser();
  const samples = new Float32Array(meter.fftSize);
  voice.connect(meter);
  try {
    for (let waited = 0; waited < 4000; waited += 50) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      meter.getFloatTimeDomainData(samples);
      if (samples.some((sample) => Math.abs(sample) > 0.0005)) return true;
    }
    return false;
  } finally {
    voice.disconnect(meter);
  }
}
