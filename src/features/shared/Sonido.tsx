// Estado del sonido de los avisos para la pantalla: el cartel "tocá para que suenen" y el botón de probar.
import { useSyncExternalStore } from 'react';
import { audioReady, audioSupported, isSoundOn, onAudioChange, setSound, testSound, unlockAudio } from '../../lib/alerts';
import { notify } from '../../lib/notify';

const snapshot = () => `${isSoundOn()}|${audioReady()}`;

export function useSoundState(): { on: boolean; ready: boolean } {
  const [on, ready] = useSyncExternalStore(onAudioChange, snapshot).split('|');
  return { on: on === 'true', ready: ready === 'true' };
}

/**
 * Cartel arriba de todo cuando los avisos no van a sonar: el celular todavía no dejó (hace falta tocar la
 * pantalla una vez) o, en cocina, apagaron el sonido. Se va solo con el primer toque.
 */
export function SoundBanner({ nagIfOff }: { nagIfOff: boolean }) {
  const { on, ready } = useSoundState();
  if (!audioSupported() || (on && ready) || (!on && !nagIfOff)) return null;
  return (
    <button
      type="button"
      onClick={() => {
        if (on) void unlockAudio();
        else setSound(true);
      }}
      className="mb-2 w-full rounded-2xl bg-yellow-100 p-3 font-bold"
    >
      {on ? '🔕 Tocá acá para que suenen los avisos' : '🔕 Sonido apagado · tocá para activar el aviso de pedidos nuevos'}
    </button>
  );
}

export async function probarSonido(): Promise<void> {
  if (await testSound()) notify('🔊 ¿Se escuchó? Si no, subí el volumen del celular (el de música / multimedia).', 'ok');
  else notify('No se pudo hacer sonar. Fijate que el volumen no esté en cero y probá de nuevo.', 'warn');
}
