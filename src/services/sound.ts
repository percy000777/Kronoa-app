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
  return audioCtx;
}

export function unlockAudioContext(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

async function ensureRunningAudioContext(): Promise<AudioContext | null> {
  const ctx = getAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // ignore autoplay block
    }
  }
  return ctx;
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
    playTone(ctx, 523.25, 523.25, 0.02, 0.16, 'triangle', 0.16);
    playTone(ctx, 783.99, 783.99, 0.09, 0.24, 'sine', 0.18);
  } else {
    playTone(ctx, 587.33, 587.33, 0.02, 0.16, 'triangle', 0.16);
    playTone(ctx, 880.0, 880.0, 0.1, 0.26, 'sine', 0.18);
  }
}

/**
 * Relámpago / Trueno + Sirena de Alerta Roja: audibles con fuerza en altavoces móviles.
 */
function playStormAlertThunder(ctx: AudioContext, intense: boolean) {
  const t0 = ctx.currentTime;
  const noise = ctx.createBufferSource();
  noise.buffer = getPinkNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(intense ? 1200 : 720, t0);
  filter.frequency.exponentialRampToValueAtTime(110, t0 + 1.1);
  filter.Q.setValueAtTime(0.85, t0);

  const crashGain = ctx.createGain();
  crashGain.gain.setValueAtTime(0.001, t0);
  crashGain.gain.exponentialRampToValueAtTime(intense ? 0.52 : 0.34, t0 + 0.015);
  crashGain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.2);

  noise.connect(filter);
  filter.connect(crashGain);
  crashGain.connect(ctx.destination);
  noise.start(t0);
  noise.stop(t0 + 1.25);

  // Deep storm boom + loud mobile-clear emergency siren bursts
  playTone(ctx, 145, 42, 0.0, 0.9, 'sawtooth', intense ? 0.28 : 0.2);
  if (intense) {
    playTone(ctx, 980, 640, 0.02, 0.22, 'sawtooth', 0.28);
    playTone(ctx, 1180, 720, 0.28, 0.24, 'sawtooth', 0.28);
    playTone(ctx, 980, 580, 0.56, 0.28, 'sawtooth', 0.28);
  } else {
    playTone(ctx, 320, 210, 0.05, 0.28, 'square', 0.18);
  }
}

export function triggerDuplicateFeedback() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([50, 60, 50]);
  }
  void ensureRunningAudioContext().then((ctx) => {
    if (!ctx) return;
    playTone(ctx, 440, 440, 0.0, 0.11, 'triangle', 0.18);
    playTone(ctx, 349.23, 349.23, 0.14, 0.14, 'triangle', 0.18);
  });
}

export function triggerScanFeedback(status: WorkerStatus, _mode: ScanMode) {
  if (status === 'NO_PERTENECE') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([350, 80, 350, 80, 500]);
    }
    void ensureRunningAudioContext().then((ctx) => {
      if (ctx) playStormAlertThunder(ctx, true);
    });
    return;
  }

  if (status === 'CESADO') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([220, 70, 240]);
    }
    void ensureRunningAudioContext().then((ctx) => {
      if (ctx) playStormAlertThunder(ctx, false);
    });
    return;
  }

  if (status === 'NUEVO') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([90, 50, 90]);
    }
    void ensureRunningAudioContext().then((ctx) => {
      if (ctx) playPleasantThunderConfirm(ctx, 'nuevo');
    });
    return;
  }

  // LABORANDO: trueno agradable + vibración sutil
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(75);
  }
  void ensureRunningAudioContext().then((ctx) => {
    if (ctx) playPleasantThunderConfirm(ctx, 'laborando');
  });
}
