// Arranque: según el link y la sesión guardada, muestra el menú para clientes, unirse con el link,
// la bienvenida o la app. También recibe los pedidos de WhatsApp que se abren en el celular de la caja.
import { useCallback, useEffect, useState } from 'react';
import { parseCuentaHash } from '../domain/cuentaLink';
import { parseMenuHash, parsePedidoHash } from '../domain/pedidoLink';
import type { Puesto } from '../domain/types';
import { resetDevice, finishGoogleRedirect, type GoogleResume } from '../data/actions';
import { auth } from '../data/firebase';
import { clearSession, loadPuesto, loadSession, parseInvite, savePuesto, saveSession, type Session } from '../data/session';
import { CantinaProvider } from '../data/store';
import { Join, Revoked, Welcome } from '../features/onboarding/Onboarding';
import { CuentaPublica } from '../features/publico/CuentaPublica';
import { PublicMenu } from '../features/publico/PublicMenu';
import { stashImport } from '../lib/importPedido';
import { requestPersistentStorage } from '../lib/storage';
import { Logo } from '../ui/Brand';
import { AskDialog, Btn, Toasts } from '../ui/kit';
import { Shell } from './Shell';

const clearHash = () => history.replaceState(null, '', location.pathname + location.search);

export function App() {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(loadSession);
  const [invite, setInvite] = useState(() => parseInvite(location.hash));
  const [menuFor, setMenuFor] = useState(() => parseMenuHash(location.hash));
  const [cuentaFor, setCuentaFor] = useState(() => parseCuentaHash(location.hash));
  const [pedidoAjeno, setPedidoAjeno] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [resume, setResume] = useState<GoogleResume | null>(null);
  // el puesto (mozo/a, cocina o caja) se elige al entrar y queda recordado en el celular
  const [puesto, setPuesto] = useState<Puesto | null>(loadPuesto);

  // la sesión de Firebase se restaura del celular (también sin señal); si se volvió de entrar con
  // Google por redirección (iPhone con la app instalada), se retoma lo que se estaba haciendo
  useEffect(() => {
    void auth
      .authStateReady()
      .then(() => finishGoogleRedirect())
      .then((r) => setResume(r))
      .finally(() => setReady(true));
  }, []);

  // pedido de WhatsApp abierto en el celular: se guarda para que la caja lo cargue en "Vender"
  const takePedido = useCallback(() => {
    const p = parsePedidoHash(location.hash);
    if (!p) return;
    clearHash();
    const s = loadSession();
    if (s && s.cid === p.cid) stashImport(p.cid, p.pedido);
    else setPedidoAjeno(true);
  }, []);

  useEffect(() => {
    takePedido();
    const onHash = () => {
      setInvite(parseInvite(location.hash));
      setMenuFor(parseMenuHash(location.hash));
      setCuentaFor(parseCuentaHash(location.hash));
      takePedido();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [takePedido]);

  // link de invitación de la cantina en la que ya está: no hace falta volver a unirse
  useEffect(() => {
    if (invite && session && invite.cid === session.cid) {
      clearHash();
      setInvite(null);
    }
  }, [invite, session]);

  const enter = useCallback((s: Session) => {
    saveSession(s);
    setSession(s);
    setInvite(null);
    setRevoked(false);
    setResume(null);
    clearHash();
    void requestPersistentStorage();
  }, []);

  // salir (o acceso quitado): se borra todo lo de la app en este dispositivo y se arranca de cero
  const leave = useCallback(() => {
    clearSession();
    void resetDevice().finally(() => location.replace(location.pathname));
  }, []);

  const pickPuesto = useCallback((p: Puesto) => {
    savePuesto(p);
    setPuesto(p);
  }, []);

  // el menú para clientes no necesita sesión ni nada del equipo
  if (menuFor) return <PublicMenu cid={menuFor.cid} />;
  if (cuentaFor) return <CuentaPublica raw={cuentaFor.raw} />;

  let screen;
  if (!ready) screen = <Splash />;
  else if (pedidoAjeno)
    screen = (
      <Notice onOk={() => setPedidoAjeno(false)}>
        Este link carga un pedido de WhatsApp en la caja. Abrilo en el celular de la caja, que tiene la app de la cantina. Si ahí tampoco se carga solo (pasa en iPhone), copiá el mensaje completo y en Vender tocá "📋 Pegar pedido de WhatsApp".
      </Notice>
    );
  else if (revoked) screen = <Revoked onReset={leave} />;
  else if (resume?.pending.kind === 'join' && (!session || session.cid !== resume.pending.cid))
    screen = (
      <Join
        invite={{ cid: resume.pending.cid, staffId: resume.pending.staffId, code: resume.pending.code }}
        resumeUser={resume.user}
        onJoined={enter}
        onCancel={() => setResume(null)}
      />
    );
  else if (invite && (!session || session.cid !== invite.cid))
    screen = (
      <Join
        invite={invite}
        onJoined={enter}
        onCancel={() => {
          clearHash();
          setInvite(null);
        }}
      />
    );
  else if (!session) screen = <Welcome onSession={enter} onInvite={setInvite} resumeUser={resume?.pending.kind === 'organizer' ? resume.user : undefined} />;
  else
    screen = (
      <CantinaProvider key={`${session.cid}/${session.staffId}`} session={session} puesto={puesto ?? 'mesas'} onRevoked={() => setRevoked(true)}>
        <Shell puesto={puesto ?? 'mesas'} chosen={puesto !== null} onPuesto={pickPuesto} onLeave={leave} />
      </CantinaProvider>
    );

  return (
    <>
      {screen}
      <Toasts />
      <AskDialog />
    </>
  );
}

function Splash() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-2">
      <Logo className="w-48" />
      <span className="mt-2 text-mut">Cargando…</span>
    </div>
  );
}

function Notice({ children, onOk }: { children: React.ReactNode; onOk: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="grid w-full max-w-sm gap-4 text-center">
        <div className="text-5xl">📲</div>
        <p className="text-lg">{children}</p>
        <Btn big onClick={onOk}>
          Entendido
        </Btn>
      </div>
    </main>
  );
}
