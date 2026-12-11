import type {ScanMode, WorkerStatus} from '../types';

let audioCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
let autoUnlockAttached = false;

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

export function attachAudioAutoUnlock(): void {
  if (typeof window === 'undefined' || autoUnlockAttached) return;
  autoUnlockAttached = true;
  const handler = () => {
    unlockAudioContext();
  };
  window.addEventListener('pointerdown', handler, {passive: true});
  window.addEventListener('touchstart', handler, {passive: true});
  window.addEventListener('keydown', handler, {passive: true});
}

export function unlockAudioContext(): void {
  attachAudioAutoUnlock();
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
  const length = Math.round(ctx.sampleRate * 1.8);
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
  gainValue = 0.2,
  destination?: AudioNode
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
  gain.gain.exponentialRampToValueAtTime(gainValue, t0 + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain);
  gain.connect(destination || ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/**
 * Confirmación breve y clara para escaneo rápido continuo.
 */
function playPleasantThunderConfirm(ctx: AudioContext, variant: 'laborando' | 'nuevo') {
  const t0 = ctx.currentTime;
  const noise = ctx.createBufferSource();
  noise.buffer = getPinkNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(340, t0);
  filter.frequency.exponentialRampToValueAtTime(90, t0 + 0.38);
  filter.Q.setValueAtTime(1.1, t0);

  const rumbleGain = ctx.createGain();
  rumbleGain.gain.setValueAtTime(0.001, t0);
  rumbleGain.gain.exponentialRampToValueAtTime(0.28, t0 + 0.03);
  rumbleGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);

  noise.connect(filter);
  filter.connect(rumbleGain);
  rumbleGain.connect(ctx.destination);
  noise.start(t0);
  noise.stop(t0 + 0.45);

  playTone(ctx, 108, 52, 0.0, 0.32, 'sine', 0.22);

  if (variant === 'laborando') {
    playTone(ctx, 587.33, 587.33, 0.01, 0.11, 'triangle', 0.22);
    playTone(ctx, 880.0, 880.0, 0.08, 0.16, 'sine', 0.24);
  } else {
    playTone(ctx, 659.25, 659.25, 0.01, 0.11, 'triangle', 0.22);
    playTone(ctx, 987.77, 987.77, 0.09, 0.18, 'sine', 0.24);
  }
}

/**
 * Sirena + Trueno de Alerta Roja de MÁXIMA potencia para altavoces móviles en bus.
 */
function playStormAlertThunder(ctx: AudioContext, intense: boolean) {
  const t0 = ctx.currentTime;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-10, t0);
  compressor.knee.setValueAtTime(6, t0);
  compressor.ratio.setValueAtTime(8, t0);
  compressor.attack.setValueAtTime(0.003, t0);
  compressor.release.setValueAtTime(0.15, t0);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(intense ? 1.15 : 0.78, t0);
  compressor.connect(masterGain);
  masterGain.connect(ctx.destination);

  const noise = ctx.createBufferSource();
  noise.buffer = getPinkNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(intense ? 1500 : 820, t0);
  filter.frequency.exponentialRampToValueAtTime(120, t0 + 1.5);
  filter.Q.setValueAtTime(0.9, t0);

  const crashGain = ctx.createGain();
  crashGain.gain.setValueAtTime(0.001, t0);
  crashGain.gain.exponentialRampToValueAtTime(intense ? 0.85 : 0.45, t0 + 0.012);
  crashGain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.6);

  noise.connect(filter);
  filter.connect(crashGain);
  crashGain.connect(compressor);
  noise.start(t0);
  noise.stop(t0 + 1.65);

  playTone(ctx, 160, 48, 0.0, 1.35, 'sawtooth', intense ? 0.52 : 0.28, compressor);
  if (intense) {
    // Ráfaga de sirena klaxon de 4 pulsos fuertes (claros en altavoz de celular)
    playTone(ctx, 1380, 780, 0.0, 0.28, 'square', 0.68, compressor);
    playTone(ctx, 1520, 860, 0.02, 0.28, 'sawtooth', 0.55, compressor);
    playTone(ctx, 1380, 740, 0.34, 0.28, 'square', 0.68, compressor);
    playTone(ctx, 1520, 820, 0.36, 0.28, 'sawtooth', 0.55, compressor);
    playTone(ctx, 1480, 760, 0.68, 0.30, 'square', 0.68, compressor);
    playTone(ctx, 1380, 680, 1.04, 0.38, 'square', 0.68, compressor);
  } else {
    playTone(ctx, 420, 220, 0.04, 0.34, 'square', 0.32, compressor);
    playTone(ctx, 360, 190, 0.42, 0.34, 'square', 0.32, compressor);
  }
}

export function triggerDuplicateFeedback() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate([45, 50, 45]);
  }
  void ensureRunningAudioContext().then((ctx) => {
    if (!ctx) return;
    playTone(ctx, 466.16, 466.16, 0.0, 0.09, 'triangle', 0.22);
    playTone(ctx, 349.23, 349.23, 0.11, 0.12, 'triangle', 0.22);
  });
}

export function triggerScanFeedback(status: WorkerStatus, _mode: ScanMode) {
  if (status === 'NO_PERTENECE') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([420, 90, 420, 90, 420, 90, 600]);
    }
    void ensureRunningAudioContext().then((ctx) => {
      if (ctx) playStormAlertThunder(ctx, true);
    });
    return;
  }

  if (status === 'CESADO') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([260, 80, 320]);
    }
    void ensureRunningAudioContext().then((ctx) => {
      if (ctx) playStormAlertThunder(ctx, false);
    });
    return;
  }

  if (status === 'NUEVO') {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([70, 40, 70]);
    }
    void ensureRunningAudioContext().then((ctx) => {
      if (ctx) playPleasantThunderConfirm(ctx, 'nuevo');
    });
    return;
  }

  // LABORANDO: confirmación rápida + vibración sutil
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(55);
  }
  void ensureRunningAudioContext().then((ctx) => {
    if (ctx) playPleasantThunderConfirm(ctx, 'laborando');
  });
}
