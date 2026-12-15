// Avisos: sonido, vibración y pantalla siempre encendida.
// Los navegadores solo dejan sonar después de que la persona toca la pantalla, y el celular puede "pausar"
// el sonido de la app (pantalla apagada, una llamada, otra app). Por eso el audio se reactiva con cada toque
// y al volver a la app, y antes de cada aviso se intenta reactivar.
import { readJSON, writeJSON } from './storage';

const SOUND_KEY = 'cantina-sound';
let soundOn = readJSON<boolean>(SOUND_KEY, true);
let ctx: AudioContext | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

type ACtor = typeof AudioContext;
const AC: ACtor | undefined =
  typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: ACtor }).webkitAudioContext);

export const isSoundOn = () => soundOn;
/** El celular tiene con qué sonar (todos los navegadores de hoy). */
export const audioSupported = () => !!AC;
/** El sonido está habilitado ahora mismo (si no, hace falta un toque en la pantalla). */
export const audioReady = () => !!ctx && ctx.state === 'running';

/** Para que la pantalla se entere cuando el sonido se habilita, se bloquea o se apaga. */
export function onAudioChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

function getCtx(): AudioContext | null {
  if (ctx || !AC) return ctx;
  try {
    // iPhone: que suene aunque tenga puesta la llave de silencio (Safari 17 o más nuevo)
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    ctx = new AC();
    ctx.onstatechange = changed;
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Reactiva el audio y espera un poco a que arranque (sin un toque, el navegador puede no dejarlo nunca). */
async function resume(c: AudioContext, ms: number): Promise<boolean> {
  if (c.state === 'running') return true;
  try {
    await Promise.race([c.resume(), new Promise((r) => setTimeout(r, ms))]);
  } catch {
    /* no lo dejó */
  }
  return audioReady(); // (vuelve a mirar el estado: cambió mientras esperaba)
}

/** Habilita el sonido. Llamarla desde un toque (botón): ahí el navegador siempre lo permite. */
export function unlockAudio(): Promise<boolean> {
  const c = getCtx();
  return c ? resume(c, 1500) : Promise.resolve(false);
}

/**
 * Se llama una vez al entrar: cada toque en la pantalla reactiva el audio si se había pausado, y al volver
 * a la app se intenta solo. (Antes se habilitaba solo con el primer toque, y en los celulares ese primer
 * toque a veces no alcanzaba: por eso a veces no sonaba.)
 */
export function watchAudio(): () => void {
  const onTouch = () => {
    if (!audioReady()) void unlockAudio();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible' && ctx && !audioReady()) void unlockAudio();
  };
  const events = ['pointerup', 'touchend', 'click', 'keydown'] as const;
  for (const e of events) window.addEventListener(e, onTouch, { capture: true, passive: true });
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    for (const e of events) window.removeEventListener(e, onTouch, { capture: true });
    document.removeEventListener('visibilitychange', onVisible);
  };
}

export function setSound(on: boolean): void {
  soundOn = on;
  writeJSON(SOUND_KEY, on);
  changed();
  if (on) beep();
}

/** Vibra aunque el celular esté en silencio (en iPhone no existe: ahí solo suena). */
function buzz(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* no soportado */
  }
}

/** "Din-don" corto y bien audible (los parlantes de celular casi no se escuchan en tonos graves). */
function play(c: AudioContext, times: number): void {
  for (let k = 0; k < times; k++) {
    const start = c.currentTime + 0.03 + k * 0.32;
    for (const [freq, dt] of [
      [988, 0],
      [1319, 0.12],
    ] as const) {
      const t = start + dt;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(c.destination);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.start(t);
      osc.stop(t + 0.18);
    }
  }
}

/** Suena y vibra. Si el audio estaba pausado, lo reactiva primero. Devuelve si pudo sonar. */
async function ring(times: number): Promise<boolean> {
  buzz();
  if (!soundOn) return false;
  const c = getCtx();
  if (!c || !(await resume(c, 1200))) return false;
  play(c, times);
  return true;
}

export function beep(times = 2): void {
  void ring(times);
}

/** Botón "Probar el sonido": suena aunque esté apagado (lo prende) y dice si pudo. */
export async function testSound(): Promise<boolean> {
  if (!soundOn) {
    soundOn = true;
    writeJSON(SOUND_KEY, true);
    changed();
  }
  await unlockAudio();
  return ring(2);
}

// ---------- pantalla encendida (cocina, coordinación, caja) ----------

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

if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => void acquire());

export function keepAwake(on: boolean): void {
  wantAwake = on;
  if (on) void acquire();
  else {
    void wakeLock?.release();
    wakeLock = null;
  }
}
