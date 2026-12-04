// Avisos: sonido, vibración y pantalla siempre encendida (cocina). Vienen de la app anterior.
// Los navegadores solo dejan sonar después de que la persona tocó la pantalla al menos una vez.
import { readJSON, writeJSON } from './storage';

const SOUND_KEY = 'cantina-sound';
let soundOn = readJSON<boolean>(SOUND_KEY, true);
let ctx: AudioContext | null = null;

export const isSoundOn = () => soundOn;

/** Se llama en el primer toque: el navegador recién ahí permite crear el audio. */
export function unlockAudio(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export const audioReady = () => !!ctx && ctx.state === 'running';

export function setSound(on: boolean): void {
  soundOn = on;
  writeJSON(SOUND_KEY, on);
  if (on) {
    unlockAudio();
    beep();
  }
}

/** Vibra aunque el celular esté en silencio (en iPhone no existe: ahí solo suena). */
function buzz(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* no soportado */
  }
}

export function beep(times = 2): void {
  buzz();
  if (!soundOn || !ctx || ctx.state !== 'running') return;
  for (let k = 0; k < times; k++) {
    const t = ctx.currentTime + k * 0.2;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.start(t);
    osc.stop(t + 0.16);
  }
}

// ---------- pantalla encendida (tablet de cocina) ----------

let wakeLock: WakeLockSentinel | null = null;
let wantAwake = false;

async function acquire(): Promise<void> {
  try {
    if (wantAwake && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    }
  } catch {
    wakeLock = null; // batería baja o no soportado: no es grave
  }
}

document.addEventListener('visibilitychange', () => void acquire());

export function keepAwake(on: boolean): void {
  wantAwake = on;
  if (on) void acquire();
  else {
    void wakeLock?.release();
    wakeLock = null;
  }
}
