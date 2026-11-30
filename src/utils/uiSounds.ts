/**
 * Optional, subtle Web Audio API synthesized UI cues.
 * Strictly silent unless the user explicitly enables UI Sounds in Settings (default Off).
 */
export function playSoftBootTone(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.055, now + 0.06);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    master.connect(ctx.destination);

    // Warm, soft major-9th harmonic chime (C5 + G5 + D6)
    const freqs = [523.25, 783.99, 1174.66];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      oscGain.gain.setValueAtTime(idx === 0 ? 0.55 : 0.22, now + idx * 0.055);
      osc.connect(oscGain);
      oscGain.connect(master);
      osc.start(now + idx * 0.055);
      osc.stop(now + 0.62);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 750);
  } catch {
    // Never throw if browser blocks audio or lacks Web Audio
  }
}
