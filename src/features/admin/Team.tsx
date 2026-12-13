// Equipo: personas (permiso, letra de pedidos, PIN), el link personal de cada una y los dispositivos con acceso.
// Cada persona entra con SU link (se lo manda la organizadora por privado) + su PIN: así nadie del grupo puede
// probar PINs de otro, porque para eso necesitaría el link personal del otro.
import { useCallback, useEffect, useState } from 'react';
import type { Role, Staff } from '../../domain/types';
import { createInvite, fetchInvites, fetchMembers, fetchSecrets, randomPin, removeMember, renewInvite, saveStaff, type Member } from '../../data/actions';
import { inviteUrl } from '../../data/session';
import { useCantina } from '../../data/store';
import { notify } from '../../lib/notify';
import { Btn, Field, SectionTitle, Sheet, inputClass } from '../../ui/kit';
import { letterFor } from '../onboarding/Onboarding';
import { askConfirm } from '../../lib/ask';

const EQUIPO_HELP = 'Toma pedidos en las mesas, o está en la cocina y la cantina (elige el puesto al entrar). ';
const equipoHelp = (cobraCaja: boolean) =>
  EQUIPO_HELP + (cobraCaja ? 'No cobra: pide la cuenta y la cobra la caja.' : 'Cobra sus mesas y después le rinde el efectivo a la caja, que lo confirma en Hoy.');

const ROLES: Array<{ id: Role; label: string; help: string }> = [
  { id: 'equipo', label: '🍽️ Mozo/a · Cocina / Cantina', help: equipoHelp(true) },
  { id: 'coordinacion', label: '📋 Coordinación', help: 'Recibe los pedidos de comida y los manda a preparar; ve lo que está listo, las cuentas pedidas y los encargues. También puede tomar pedidos.' },
  { id: 'caja', label: '💰 Caja', help: 'Una sola persona: la responsable de la plata. Confirma lo que entra (transferencias y el efectivo que rinden los mozos), ve las estadísticas y cierra la caja.' },
  { id: 'admin', label: '⭐ Administración', help: 'Todo, más el equipo y los ajustes. Entra con su cuenta de Google.' },
];
/** PIN con el que arranca cada persona nueva (lo pidieron así; igual hace falta el link personal para entrar). */
const DEFAULT_PIN = '1234';
const roleLabel = (r: Role) => ROLES.find((x) => x.id === r)?.label ?? r;

/** Mensaje para mandarle a cada persona por WhatsApp: qué hacer, paso a paso, para alguien que nunca usó la app. */
const inviteMessage = (cantina: string, person: Staff, link: string) =>
  [
    `¡Hola ${person.name}! Esta es la app de ${cantina}.`,
    `1. Abrí tu link (es solo tuyo, no lo pases): ${link}`,
    person.role === 'admin' ? '2. Entrá con tu cuenta de Google.' : '2. Poné tu PIN (te lo paso aparte).',
    '3. Instalala para que quede como un ícono: en Android tocá "Instalar"; en iPhone, desde Safari: Compartir → "Agregar a inicio".',
    'En iPhone, si al abrir el ícono te pide entrar de nuevo, pegá este mismo link.',
  ].join('\n');

/** WhatsApp con el mensaje escrito (el contacto se elige en WhatsApp). */
const shareOnWhatsApp = (text: string) => window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');

type Secrets = Record<string, { pin?: string; email?: string }>;
type Editing = { person: Staff | null; fresh?: boolean };

export function Team() {
  const { session, me, staff, cantina } = useCantina();
  const cantinaName = cantina?.name ?? 'la cantina';
  const [secrets, setSecrets] = useState<Secrets>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Editing | null>(null);

  const reload = useCallback(() => {
    fetchSecrets(session.cid).then(setSecrets).catch(() => undefined);
    fetchMembers(session.cid).then(setMembers).catch(() => undefined);
    fetchInvites(session.cid).then(setInvites).catch(() => undefined);
  }, [session.cid]);
  useEffect(reload, [reload]);

  const nameOf = (id: string) => staff.find((s) => s.id === id)?.name ?? '(persona borrada)';
  const sorted = [...staff].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'es'));

  /** Link personal de alguien: el que ya tiene, o uno nuevo (se crea al instante en el celular). */
  function linkFor(person: Staff): string {
    let code = invites[person.id];
    if (!code && me) {
      code = createInvite(session.cid, person.id, me.id);
      setInvites((m) => ({ ...m, [person.id]: code! }));
    }
    return code ? inviteUrl(session.cid, person.id, code) : '';
  }

  return (
    <div className="pb-6">
      <SectionTitle>Personas</SectionTitle>
      <p className="mb-2 text-sm text-mut">
        Cada persona entra con <b>su propio link</b> y su PIN. Agregala y mandale su link por WhatsApp, por privado.
      </p>
      <Btn className="mb-2 w-full" onClick={() => setEditing({ person: null })}>
        + Agregar persona
      </Btn>
      <button
        type="button"
        aria-label="Agregar persona"
        onClick={() => setEditing({ person: null })}
        className="fixed right-4 bottom-24 z-20 flex h-16 w-16 items-center justify-center rounded-full bg-brand text-4xl font-bold text-white shadow-lg active:scale-95"
      >
        +
      </button>
      <div className="rounded-2xl bg-white">
        {sorted.map((s) => (
          <div key={s.id} className={`flex items-center gap-2 border-b border-line p-2 last:border-0 ${s.active ? '' : 'opacity-50'}`}>
            <button type="button" onClick={() => setEditing({ person: s })} className="flex min-w-0 flex-1 items-center gap-3 p-1 text-left">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-ink font-bold text-white">{s.letter}</span>
              <span className="min-w-0 flex-1">
                <b className="block truncate">{s.name}</b>
                <span className="block text-sm text-mut">
                  {roleLabel(s.role)}
                  {!s.active && ' · desactivada'} · {s.role === 'admin' ? (secrets[s.id]?.email ?? '') : `PIN ${secrets[s.id]?.pin ?? '—'}`}
                </span>
              </span>
            </button>
            {s.active && s.id !== me?.id && (
              <button
                type="button"
                aria-label={`Mandarle su link a ${s.name}`}
                onClick={() => {
                  const link = linkFor(s);
                  if (link) shareOnWhatsApp(inviteMessage(cantinaName, s, link));
                }}
                className="flex-none rounded-xl border-2 border-line px-3 py-2 text-sm font-bold"
              >
                📲 Link
              </button>
            )}
          </div>
        ))}
      </div>

      <SectionTitle>Dispositivos con acceso</SectionTitle>
      <div className="rounded-2xl bg-white">
        {members.map((m) => (
          <div key={m.uid} className="flex items-center gap-2 border-b border-line p-3 last:border-0">
            <span className="flex-1">
              <b>{nameOf(m.staffId)}</b>
              <span className="block text-xs text-mut">desde {new Date(m.joinedAt).toLocaleDateString('es-AR')}</span>
            </span>
            {m.staffId !== me?.id && (
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-sm font-semibold text-bad"
                onClick={async () => {
                  if (!(await askConfirm(`¿Quitarle el acceso a este celular de ${nameOf(m.staffId)}? Para que no pueda volver a entrar, generale también un link nuevo.`, { ok: 'Quitar acceso', danger: true }))) return;
                  removeMember(session.cid, m.uid);
                  setMembers((list) => list.filter((x) => x.uid !== m.uid));
                }}
              >
                Quitar acceso
              </button>
            )}
          </div>
        ))}
      </div>

      {editing && (
        <StaffSheet
          key={editing.person?.id ?? 'nueva'}
          person={editing.person}
          fresh={editing.fresh === true}
          secret={editing.person ? (secrets[editing.person.id] ?? {}) : {}}
          link={editing.person ? linkFor(editing.person) : ''}
          onRenewLink={(person) => {
            if (!me) return;
            const code = renewInvite(session.cid, person.id, invites[person.id] ?? null, me.id);
            setInvites((m) => ({ ...m, [person.id]: code }));
            notify(`✔ Link nuevo para ${person.name}: el anterior ya no sirve`, 'ok');
          }}
          onSaved={(person, secret) => {
            setSecrets((m) => ({ ...m, [person.id]: secret }));
            // recién agregada: queda abierta para mandarle su link
            setEditing(editing.person ? null : { person, fresh: true });
          }}
          onClose={() => {
            setEditing(null);
            setTimeout(reload, 500);
          }}
        />
      )}
    </div>
  );
}

function StaffSheet({
  person,
  fresh,
  secret,
  link,
  onRenewLink,
  onSaved,
  onClose,
}: {
  person: Staff | null;
  fresh: boolean;
  secret: { pin?: string; email?: string };
  link: string;
  onRenewLink: (person: Staff) => void;
  onSaved: (person: Staff, secret: { pin?: string; email?: string }) => void;
  onClose: () => void;
}) {
  const { session, me, staff, cantina } = useCantina();
  const [name, setName] = useState(person?.name ?? '');
  const [role, setRole] = useState<Role>(person?.role ?? 'equipo');
  const [letter, setLetter] = useState(person?.letter ?? '');
  const [pin, setPin] = useState(secret.pin ?? DEFAULT_PIN);
  const [email, setEmail] = useState(secret.email ?? '');
  // nadie se saca a sí misma el rol de organizadora ni se desactiva (quedaría afuera)
  const isSelf = !!person && person.id === me?.id;

  async function save(active = person?.active ?? true) {
    const l = letter || letterFor(name);
    if (!name.trim()) return notify('Escribí el nombre.', 'warn');
    if (!/^[A-Z]{1,3}$/.test(l)) return notify('La letra tiene que ser de 1 a 3 letras (A-Z).', 'warn');
    if (staff.some((s) => s.id !== person?.id && s.active && s.letter === l)) return notify(`La letra ${l} ya la usa otra persona: elegí otra (ej: ${l}${l}).`, 'warn');
    if (role !== 'admin' && !/^\d{4}$/.test(pin)) return notify('El PIN tiene que tener 4 números.', 'warn');
    if (role === 'admin' && !/^\S+@\S+\.\S+$/.test(email.trim())) return notify('Para una organizadora hace falta su email de Google.', 'warn');
    const otraCaja = role === 'caja' ? staff.find((s) => s.id !== person?.id && s.active && s.role === 'caja') : undefined;
    const data = { name: name.trim().slice(0, 40), role, letter: l, active };
    const newSecret = role === 'admin' ? { email: email.trim().toLowerCase() } : { pin };
    if (active && otraCaja && !(await askConfirm(`Ya hay alguien en Caja (${otraCaja.name}). La caja tiene que ser una sola persona, la responsable de la plata. ¿Agregar igual?`, { ok: 'Agregar igual' }))) return;
    const id = saveStaff(session.cid, person?.id ?? null, data, newSecret);
    notify(person ? '✔ Guardado' : `✔ ${data.name} ya está en el equipo. Ahora mandale su link.`, 'ok');
    onSaved({ id, ...data }, newSecret);
  }

  return (
    <Sheet open onClose={onClose} title={person ? person.name : 'Nueva persona'}>
      <div className="grid gap-3">
        {person && link && (
          <div className={`rounded-2xl p-3 ${fresh ? 'border-2 border-ok bg-green-50' : 'bg-white'}`}>
            <b>{fresh ? `Ahora mandale su link a ${person.name} 👇` : 'Su link para entrar'}</b>
            <p className="text-sm text-mut">
              Es solo de {person.name}: mandáselo por privado. {person.role === 'admin' ? 'Entra con su Google.' : `Para entrar le pide su PIN (${secret.pin ?? pin}).`}
            </p>
            <input readOnly aria-label={`Link de ${person.name}`} value={link} onFocus={(e) => e.target.select()} className={inputClass + ' mt-2 text-sm'} />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Btn variant="ok" onClick={() => shareOnWhatsApp(inviteMessage(cantina?.name ?? 'la cantina', person, link))}>
                📲 WhatsApp
              </Btn>
              <Btn
                variant="blue"
                onClick={() => {
                  void navigator.clipboard?.writeText(link);
                  notify('✔ Link copiado', 'ok');
                }}
              >
                Copiar
              </Btn>
            </div>
            <button
              type="button"
              onClick={async () => (await askConfirm(`¿Darle a ${person.name} un link nuevo? El anterior deja de servir (sus celulares que ya entraron siguen adentro).`, { ok: 'Link nuevo', danger: true })) && onRenewLink(person)}
              className="mt-2 text-sm font-semibold text-bad"
            >
              Link nuevo (anula el anterior)
            </button>
          </div>
        )}
        <Field label="Nombre">
          <input
            className={inputClass}
            value={name}
            maxLength={40}
            onChange={(e) => {
              setName(e.target.value);
              if (!person) setLetter(letterFor(e.target.value));
            }}
          />
        </Field>
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white p-1">
          {ROLES.map((r) => (
            <button key={r.id} type="button" disabled={isSelf} onClick={() => setRole(r.id)} className={`rounded-xl py-3 text-sm font-bold ${role === r.id ? 'bg-ink text-white' : 'text-mut'}`}>
              {r.label}
            </button>
          ))}
        </div>
        <p className="-mt-1 text-sm text-mut">{role === 'equipo' ? equipoHelp(cantina?.cobraCaja !== false) : ROLES.find((r) => r.id === role)?.help}</p>
        <Field label="Letra de sus pedidos (L → L-1, L-2…)">
          <input className={inputClass} value={letter} maxLength={3} onChange={(e) => setLetter(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} />
        </Field>
        {role === 'admin' ? (
          <Field label="Email de Google (con el que va a entrar)">
            <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@gmail.com" />
          </Field>
        ) : (
          <Field label={`PIN (4 números; arranca en ${DEFAULT_PIN}, "Otro" pone uno al azar)`}>
            <div className="flex gap-2">
              <input className={inputClass} inputMode="numeric" value={pin} maxLength={4} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} />
              <Btn variant="ghost" onClick={() => setPin(randomPin())}>
                Otro
              </Btn>
            </div>
          </Field>
        )}
        <Btn big onClick={() => save()}>
          Guardar
        </Btn>
        {person && !isSelf && (
          <Btn variant={person.active ? 'gray' : 'ok'} onClick={() => save(!person.active)}>
            {person.active ? 'Desactivar (pierde el acceso en todos sus celulares)' : 'Volver a activar'}
          </Btn>
        )}
      </div>
    </Sheet>
  );
}
