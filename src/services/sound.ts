import type {ScanMode, WorkerStatus} from '../types';

let audioCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = ctx.sampleRate * 1.4;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const out = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

function playTone(
  ctx: AudioContext,
  freqStart: number,
  freqEnd: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainValue = 0.2
) {
  const t0 = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, t0);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
  }
  gain.gain.setValueAtTime(0.001, t0);
  gain.gain.exponentialRampToValueAtTime(gainValue, t0 + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/**
 * Trueno agradable de confirmación: retumbo atmosférico profundo y suave + destello armónico cristalino.
 */
function playPleasantThunderConfirm(ctx: AudioContext, variant: 'laborando' | 'nuevo') {
  const t0 = ctx.currentTime;
  const noise = ctx.createBufferSource();
  noise.buffer = getPinkNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(340, t0);
  filter.frequency.exponentialRampToValueAtTime(85, t0 + 0.72);
  filter.Q.setValueAtTime(1.1, t0);

  const rumbleGain = ctx.createGain();
  rumbleGain.gain.setValueAtTime(0.001, t0);
  rumbleGain.gain.exponentialRampToValueAtTime(0.32, t0 + 0.05);
  rumbleGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.78);

  noise.connect(filter);
  filter.connect(rumbleGain);
  rumbleGain.connect(ctx.destination);
  noise.start(t0);
  noise.stop(t0 + 0.8);

  // Sub-bass warm thunder swell
  playTone(ctx, 98, 46, 0.0, 0.55, 'sine', 0.24);

  // Crystal Kronos harmonic confirmation chime
  if (variant === 'laborando') {
    playTone(ctx, 523.25, 523.25, 0.02, 0.16, 'triangle', 0.14);
    playTone(ctx, 783.99, 783.99, 0.09, 0.24, 'sine', 0.16);
  } else {
    playTone(ctx, 587.33, 587.33, 0.02, 0.16, 'triangle', 0.15);
    playTone(ctx, 880.0, 880.0, 0.1, 0.26, 'sine', 0.16);
  }
}

/**
 * Relámpago / Trueno de Alerta Roja: estallido eléctrico + retumbo de tormenta para pasajero ajeno o cesado.
 */
function playStormAlertThunder(ctx: AudioContext, intense: boolean) {
  const t0 = ctx.currentTime;
  const noise = ctx.createBufferSource();
  noise.buffer = getPinkNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(intense ? 1100 : 720, t0);
  filter.frequency.exponentialRampToValueAtTime(95, t0 + 1.05);
  filter.Q.setValueAtTime(0.85, t0);

  const crashGain = ctx.createGain();
  crashGain.gain.setValueAtTime(0.001, t0);
  crashGain.gain.exponentialRampToValueAtTime(intense ? 0.45 : 0.34, t0 + 0.015);
  crashGain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.15);

  noise.connect(filter);
  filter.connect(crashGain);
  crashGain.connect(ctx.destination);
  noise.start(t0);
  noise.stop(t0 + 1.2);

  // Deep storm boom + urgent electric warning tones
  playTone(ctx, 130, 38, 0.0, 0.85, 'sawtooth', intense ? 0.26 : 0.2);
  if (intense) {
    playTone(ctx, 920, 620, 0.04, 0.18, 'sawtooth', 0.24);
    playTone(ctx, 920, 560, 0.28, 0.24, 'sawtooth', 0.24);
  } else {
    playTone(ctx, 320, 210, 0.05, 0.28, 'square', 0.18);
  }
}

export function triggerScanFeedback(status: WorkerStatus, _mode: ScanMode) {
  const ctx = getAudioContext();

  if (status === 'NO_PERTENECE') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([350, 80, 350, 80, 500]);
    }
    if (ctx) {
      playStormAlertThunder(ctx, true);
    }
    return;
  }

  if (status === 'CESADO') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([220, 70, 240]);
    }
    if (ctx) {
      playStormAlertThunder(ctx, false);
    }
    return;
  }

  if (status === 'NUEVO') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([90, 50, 90]);
    }
    if (ctx) {
      playPleasantThunderConfirm(ctx, 'nuevo');
    }
    return;
  }

  // LABORANDO: trueno agradable + vibración sutil
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(75);
  }
  if (ctx) {
    playPleasantThunderConfirm(ctx, 'laborando');
  }
}
