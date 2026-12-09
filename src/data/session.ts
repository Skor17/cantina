// Qué cantina, qué persona y qué puesto usa este dispositivo. El nombre, el permiso y la letra se
// leen en vivo de staff/ (si una organizadora los cambia, se actualizan solos).
import type { Puesto, Role } from '../domain/types';
import { readJSON, writeJSON } from '../lib/storage';

export interface Session {
  cid: string;
  staffId: string;
}

const KEY = 'cantina-session';
const PUESTO_KEY = 'cantina-puesto';

export function loadSession(): Session | null {
  const s = readJSON<Session | null>(KEY, null);
  return s && typeof s.cid === 'string' && typeof s.staffId === 'string' ? s : null;
}

export const saveSession = (s: Session) => writeJSON(KEY, s);
export const clearSession = () => {
  writeJSON(KEY, null);
  writeJSON(PUESTO_KEY, null);
};

export const PUESTOS: Puesto[] = ['mesas', 'cocina', 'coordinacion', 'caja'];

const BY_ROLE: Record<Role, Puesto[]> = {
  equipo: ['mesas', 'cocina'],
  coordinacion: ['coordinacion', 'mesas', 'cocina'],
  caja: ['caja', 'coordinacion', 'mesas', 'cocina'],
  admin: ['caja', 'coordinacion', 'mesas', 'cocina'],
};

/**
 * Puestos que puede elegir cada permiso: la caja solo Cantina / Caja y Administración; coordinación, además,
 * quien tiene ese permiso. Si la cocina no usa la app, no se ofrece el puesto de cocina.
 */
export const puestosFor = (role: Role, kitchenScreen = true): Puesto[] => BY_ROLE[role].filter((p) => kitchenScreen || p !== 'cocina');

export function loadPuesto(): Puesto | null {
  const p = readJSON<Puesto | null>(PUESTO_KEY, null);
  return p && PUESTOS.includes(p) ? p : null;
}
export const savePuesto = (p: Puesto) => writeJSON(PUESTO_KEY, p);

/** Link personal para entrar: https://…/#/unirse/<cantina>/<persona>/<código> */
export interface Invite {
  cid: string;
  staffId: string;
  code: string;
}

export function parseInvite(hash: string): Invite | null {
  const m = /^#\/unirse\/([A-Za-z0-9_-]{1,64})\/([A-Za-z0-9_-]{1,40})\/([a-z0-9-]{10,64})$/.exec(hash);
  return m ? { cid: m[1]!, staffId: m[2]!, code: m[3]! } : null;
}

/** Busca el link de invitación en un texto pegado (el link solo o el mensaje de WhatsApp entero). */
export function findInviteInText(text: string): Invite | null {
  const m = /#\/unirse\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,40}\/[a-z0-9-]{10,64}(?![a-z0-9-])/.exec(text);
  return m ? parseInvite(m[0]) : null;
}

export const inviteUrl = (cid: string, staffId: string, code: string) => `${location.origin}/#/unirse/${cid}/${staffId}/${code}`;
