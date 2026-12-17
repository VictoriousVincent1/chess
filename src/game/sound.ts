// Small synthesized sound effects (no audio files needed).
let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function ac() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function knock(freq: number, duration: number, gain: number, delay = 0) {
  const a = ac();
  const t = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.5, t + duration);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

export type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'end' | 'start' | 'illegal';

export function playSound(kind: SoundKind) {
  if (!enabled) return;
  try {
    switch (kind) {
      case 'move': knock(420, 0.08, 0.35); break;
      case 'capture': knock(300, 0.1, 0.45); knock(520, 0.06, 0.25, 0.03); break;
      case 'castle': knock(420, 0.07, 0.3); knock(400, 0.07, 0.3, 0.09); break;
      case 'check': knock(700, 0.12, 0.3); knock(880, 0.12, 0.25, 0.08); break;
      case 'end': knock(520, 0.25, 0.3); knock(390, 0.35, 0.3, 0.2); break;
      case 'start': knock(523, 0.12, 0.25); knock(659, 0.12, 0.25, 0.1); knock(784, 0.2, 0.25, 0.2); break;
      case 'illegal': knock(160, 0.15, 0.3); break;
    }
  } catch {
    /* audio unavailable */
  }
}
