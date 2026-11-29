import { useEffect, useRef } from 'react';

/** Visual feedback only: recognition remains independent if audio access fails. */
export function VoiceWaveform({ active }: { active: boolean }) {
 const bars = useRef<HTMLDivElement>(null);
 useEffect(() => {
  if (!active) return;
  let disposed = false; let stream: MediaStream | undefined; let context: AudioContext | undefined;
  let source: MediaStreamAudioSourceNode | undefined; let frame = 0;
  const release = () => {
   cancelAnimationFrame(frame);
   stream?.getTracks().forEach(track => track.stop());
   source?.disconnect();
   if (context && context.state !== 'closed') void context.close().catch(() => {});
   bars.current?.removeAttribute('data-live');
   bars.current?.querySelectorAll<HTMLElement>('span').forEach(bar => bar.style.removeProperty('height'));
  };
  async function connect() {
   if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) return;
   try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (disposed) { stream.getTracks().forEach(track => track.stop()); return; }
    context = new AudioContext();
    if (context.state === 'suspended') await context.resume();
    if (disposed) { release(); return; }
    const analyser = context.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.75;
    source = context.createMediaStreamSource(stream); source.connect(analyser);
    // Deliberately do not connect the microphone to the speakers.
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
     if (disposed) return;
     analyser.getByteFrequencyData(data);
     bars.current?.setAttribute('data-live', 'true');
     bars.current?.querySelectorAll<HTMLElement>('span').forEach((bar, i) => {
      const level = data.slice(i * 8, i * 8 + 8).reduce((sum, n) => sum + n, 0) / (8 * 255);
      bar.style.height = `${4 + Math.round(level * 22)}px`;
     });
     frame = requestAnimationFrame(tick);
    };
    tick();
   } catch { release(); /* CSS animation remains available. */ }
  }
  void connect();
  return () => { disposed = true; release(); };
 }, [active]);
 return <div className={active ? 'recording' : ''} aria-hidden="true"><div ref={bars} className="voice-waveform flex h-7 shrink-0 items-center gap-0.5">{Array.from({ length: 7 }, (_, i) => <span className="voice-tick" key={i} />)}</div></div>;
}
