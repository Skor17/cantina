// Entrada a la app: crear una cantina (organizadora con Google), unirse con el link personal
// (equipo: elegir nombre + PIN) y el aviso de acceso quitado.
import { signOut, type User } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { norm } from '../../domain/categories';
import type { Cantina, Staff } from '../../domain/types';
import { ActionError, canCreateCantinas, createCantina, existingSession, findOwnedCantinas, joinCantina, signInWithGoogle } from '../../data/actions';
import { toCantina, toStaff } from '../../data/converters';
import { BrandHeader } from '../../ui/Brand';
import { auth, db } from '../../data/firebase';
import { findInviteInText, type Invite, type Session } from '../../data/session';
import { signInAnonymously } from 'firebase/auth';
import { Btn, Field, inputClass } from '../../ui/kit';

function errorText(e: unknown): string {
  if (e instanceof ActionError) return e.message;
  const code = (e as { code?: string } | null)?.code ?? '';
  if (code === 'auth/network-request-failed' || code === 'unavailable') return 'No hay conexión. Para entrar la primera vez hace falta señal.';
  if (code === 'auth/popup-blocked') return 'El navegador bloqueó la ventana de Google. Permitila y probá de nuevo.';
  return 'Algo salió mal. Revisá la conexión y probá de nuevo.';
}
const cancelled = (e: unknown) => ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes((e as { code?: string } | null)?.code ?? '');

/** "Lucía" → "L" */
export const letterFor = (name: string) => norm(name).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1) || 'X';

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="grid w-full max-w-sm gap-4">{children}</div>
    </main>
  );
}

// ---------------------------------------------------------------- bienvenida

export function Welcome({
  onSession,
  onInvite,
  resumeUser,
}: {
  onSession: (s: Session) => void;
  onInvite: (invite: Invite) => void;
  resumeUser?: User;
}) {
  const [step, setStep] = useState<'start' | 'busy' | 'pick' | 'create' | 'blocked'>('start');
  const [allowed, setAllowed] = useState(false);
  const [pasted, setPasted] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [cantinas, setCantinas] = useState<Cantina[]>([]);
  const [error, setError] = useState('');

  async function enter(u: User, c: Cantina) {
    const s = await existingSession(c.id, u.uid);
    if (s) onSession(s);
    else setError('Tu cuenta no figura en esa cantina. Pedile tu link a la organizadora.');
  }

  async function organizer(already?: User) {
    setError('');
    setStep('busy');
    try {
      const u = already ?? (auth.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : await signInWithGoogle({ kind: 'organizer' }));
      setUser(u);
      const [list, canCreate] = await Promise.all([findOwnedCantinas(u.uid), canCreateCantinas(u)]);
      setAllowed(canCreate);
      if (list.length === 1) {
        await enter(u, list[0]!);
        setStep('start');
        return;
      }
      setCantinas(list);
      // sin cantinas propias y sin permiso para crear: la app está cerrada a las cuentas habilitadas
      setStep(list.length ? 'pick' : canCreate ? 'create' : 'blocked');
    } catch (e) {
      if (!cancelled(e)) setError(errorText(e));
      setStep('start');
    }
  }

  // volvió de entrar con Google por redirección (iPhone): se sigue solo
  useEffect(() => {
    if (resumeUser) void organizer(resumeUser);
  }, [resumeUser]);

  if (step === 'create' && user) return <CreateCantina user={user} onSession={onSession} onBack={() => setStep('start')} />;

  return (
    <Screen>
      <div className="text-center">
        <BrandHeader />
        <h1 className="mt-3 text-2xl font-extrabold">App de la cantina</h1>
        <p className="mt-1 text-mut">Pedidos, cocina y cobros. Funciona aunque se corte la señal.</p>
      </div>
      <div className="rounded-2xl bg-white p-4">
        <p className="font-semibold">¿Sos del equipo?</p>
        <p className="mt-1 text-mut">Abrí el link que te mandó la organizadora por WhatsApp (es solo tuyo).</p>
        <p className="mt-3 text-sm text-mut">¿Ya lo abriste y volviste acá? (pasa en iPhone con la app instalada) Copiá el link de WhatsApp y pegalo acá:</p>
        <input
          className={inputClass + ' mt-1'}
          value={pasted}
          onChange={(e) => {
            setPasted(e.target.value);
            const inv = findInviteInText(e.target.value);
            if (inv) onInvite(inv);
          }}
          placeholder="Pegá el link de invitación"
          aria-label="Link de invitación"
        />
        {pasted.trim() && !findInviteInText(pasted) && <p className="mt-1 text-sm font-semibold text-warn">Ese no parece tu link para entrar. Copialo entero del mensaje.</p>}
      </div>
      {step === 'pick' && user ? (
        <div className="grid gap-2">
          <p className="font-semibold">Elegí la cantina:</p>
          {cantinas.map((c) => (
            <Btn key={c.id} variant="ghost" big onClick={() => void enter(user, c)}>
              {c.name}
            </Btn>
          ))}
          {allowed && (
            <Btn variant="gray" onClick={() => setStep('create')}>
              Crear otra cantina
            </Btn>
          )}
        </div>
      ) : step === 'blocked' && user ? (
        <div className="rounded-2xl border-2 border-warn bg-orange-50 p-4">
          <p className="font-semibold">Tu cuenta ({user.email}) no está habilitada para crear una cantina.</p>
          <p className="mt-1 text-sm">
            Si sos del equipo, entrá con el link que te mandó la organizadora. Si vas a organizar una cantina, pedile a quien administra la app que habilite tu email.
          </p>
          <Btn
            variant="ghost"
            className="mt-3 w-full"
            onClick={() => {
              void signOut(auth);
              setUser(null);
              setStep('start');
            }}
          >
            Usar otra cuenta
          </Btn>
        </div>
      ) : (
        <Btn big onClick={() => void organizer()} disabled={step === 'busy'}>
          {step === 'busy' ? 'Entrando…' : 'Soy organizadora · Entrar con Google'}
        </Btn>
      )}
      {error && <p className="font-semibold text-bad">{error}</p>}
    </Screen>
  );
}

function CreateCantina({ user, onSession, onBack }: { user: User; onSession: (s: Session) => void; onBack: () => void }) {
  const firstName = (user.displayName ?? '').split(' ')[0] ?? '';
  const [name, setName] = useState('Cantina Poli');
  const [ownerName, setOwnerName] = useState(firstName);
  const [letter, setLetter] = useState(letterFor(firstName));
  const [withTemplate, setWithTemplate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    if (!name.trim() || !ownerName.trim()) return setError('Completá el nombre de la cantina y el tuyo.');
    setBusy(true);
    setError('');
    try {
      onSession(await createCantina({ name: name.trim(), ownerName: ownerName.trim(), letter, user, withTemplate }));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <h1 className="text-2xl font-extrabold">Crear la cantina</h1>
      <p className="text-mut">Quedás como organizadora. Después sumás al equipo desde Más › Equipo.</p>
      <Field label="Nombre de la cantina">
        <input className={inputClass} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ej: Cantina Grupo 1" />
      </Field>
      <Field label="Tu nombre">
        <input
          className={inputClass}
          value={ownerName}
          maxLength={40}
          onChange={(e) => {
            setOwnerName(e.target.value);
            setLetter(letterFor(e.target.value));
          }}
        />
      </Field>
      <Field label="Letra de tus pedidos">
        <input
          className={inputClass}
          value={letter}
          maxLength={3}
          onChange={(e) => setLetter(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
        />
      </Field>
      <label className="flex items-center gap-3 rounded-2xl bg-white p-3">
        <input type="checkbox" checked={withTemplate} onChange={(e) => setWithTemplate(e.target.checked)} className="h-6 w-6" />
        <span>
          <b>Empezar con la carta de ejemplo</b>
          <span className="block text-sm text-mut">Los productos de la temporada pasada (pizzas, empanadas, bebidas…). Después revisás los precios.</span>
        </span>
      </label>
      <Btn big onClick={() => void create()} disabled={busy || !letter}>
        {busy ? 'Creando…' : 'Crear cantina'}
      </Btn>
      <Btn variant="ghost" onClick={onBack} disabled={busy}>
        Volver
      </Btn>
      {error && <p className="font-semibold text-bad">{error}</p>}
    </Screen>
  );
}

// ---------------------------------------------------------------- unirse con el link

export function Join({ invite, resumeUser, onJoined, onCancel }: { invite: Invite; resumeUser?: User; onJoined: (s: Session) => void; onCancel: () => void }) {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cantinaName, setCantinaName] = useState('');
  const [person, setPerson] = useState<Staff | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
        const already = await existingSession(invite.cid, user.uid);
        if (already && already.staffId === invite.staffId) return onJoined(already);
        // con el link personal se lee solo esta persona (la lista del equipo no es pública)
        const [c, p] = await Promise.all([
          getDocFromServer(doc(db, 'cantinas', invite.cid)),
          getDocFromServer(doc(db, 'cantinas', invite.cid, 'staff', invite.staffId)),
        ]);
        const cantina = toCantina(c.id, c.data());
        const staff = p.exists() ? toStaff(p.id, p.data()) : null;
        if (!alive) return;
        if (!cantina || !staff || !staff.active) {
          setError('Este link ya no sirve. Pedile uno nuevo a la organizadora.');
          return setPhase('error');
        }
        setCantinaName(cantina.name);
        setPerson(staff);
        setPhase('ready');
      } catch (e) {
        if (!alive) return;
        setError(errorText(e));
        setPhase('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [invite.cid, invite.staffId, onJoined]);

  async function submit(p: string) {
    setBusy(true);
    setError('');
    try {
      onJoined(await joinCantina({ cid: invite.cid, staffId: invite.staffId, invite: invite.code, pin: p }));
    } catch (e) {
      setError(errorText(e));
      setPin('');
      setBusy(false);
    }
  }

  // volvió de entrar con Google por redirección (iPhone): termina de unirse solo
  useEffect(() => {
    if (!resumeUser) return;
    setBusy(true);
    joinCantina({ cid: invite.cid, staffId: invite.staffId, invite: invite.code, user: resumeUser })
      .then(onJoined)
      .catch((e) => {
        setError(errorText(e));
        setBusy(false);
      });
  }, [resumeUser, invite.cid, invite.staffId, invite.code, onJoined]);

  async function google() {
    setBusy(true);
    setError('');
    try {
      const user = await signInWithGoogle({ kind: 'join', cid: invite.cid, code: invite.code, staffId: invite.staffId });
      onJoined(await joinCantina({ cid: invite.cid, staffId: invite.staffId, invite: invite.code, user }));
    } catch (e) {
      if (!cancelled(e)) setError(errorText(e));
      setBusy(false);
    }
  }

  function press(d: string) {
    if (busy) return;
    const next = d === '⌫' ? pin.slice(0, -1) : (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4) void submit(next);
  }

  if (phase === 'loading')
    return (
      <Screen>
        <p className="text-center text-mut">Abriendo tu link…</p>
      </Screen>
    );

  if (phase === 'error' || !person)
    return (
      <Screen>
        <p className="text-lg font-semibold text-bad">{error}</p>
        <Btn big onClick={() => location.reload()}>
          Reintentar
        </Btn>
        <Btn variant="ghost" onClick={onCancel}>
          Cancelar
        </Btn>
      </Screen>
    );

  return (
    <Screen>
      <div>
        <p className="text-mut">{cantinaName}</p>
        <h1 className="text-3xl font-extrabold">Hola, {person.name}</h1>
      </div>
      {person.role === 'admin' ? (
        <>
          <p>Las organizadoras entran con su cuenta de Google.</p>
          <Btn big onClick={() => void google()} disabled={busy}>
            {busy ? 'Entrando…' : 'Entrar con Google'}
          </Btn>
        </>
      ) : (
        <>
          <p>Escribí tu PIN de 4 números (te lo da la organizadora).</p>
          <div className="flex justify-center gap-3" aria-label="PIN">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex h-16 w-14 items-center justify-center rounded-2xl border-2 border-line bg-white text-3xl font-bold">
                {pin[i] ? '●' : ''}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) =>
              d ? (
                <button
                  key={i}
                  type="button"
                  disabled={busy}
                  onClick={() => press(d)}
                  className="h-16 rounded-2xl bg-white text-2xl font-bold active:scale-[.95] disabled:opacity-50"
                  aria-label={d === '⌫' ? 'Borrar' : d}
                >
                  {d}
                </button>
              ) : (
                <div key={i} />
              ),
            )}
          </div>
        </>
      )}
      {error && <p className="font-semibold text-bad">{error}</p>}
      <p className="text-center text-sm text-mut">¿No sos {person.name}? Este link es personal: pedile el tuyo a la organizadora.</p>
      <Btn variant="ghost" onClick={onCancel} disabled={busy}>
        Cancelar
      </Btn>
    </Screen>
  );
}

// ---------------------------------------------------------------- acceso quitado

export function Revoked({ onReset }: { onReset: () => void }) {
  return (
    <Screen>
      <div className="text-5xl">🔒</div>
      <h1 className="text-2xl font-extrabold">Este celular ya no tiene acceso</h1>
      <p className="text-mut">Una organizadora te quitó el acceso o te desactivó. Si es un error, pedile un link nuevo.</p>
      <Btn big onClick={onReset}>
        Entendido
      </Btn>
    </Screen>
  );
}
