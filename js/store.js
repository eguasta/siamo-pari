// Dati salvati nel dispositivo. Il prefisso evita conflitti con altre app sullo stesso indirizzo.
import { cleanGroup, merge, plainGroup, normPhone, FORMAT } from './core.js';
const KEY = 'siamopari.data';

export function load() {
  const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  return d ?? { v: FORMAT, me: null, groups: {} };
}

// Rilegge prima di scrivere, cosi' due schede aperte non si cancellano i dati a vicenda.
export function update(fn) {
  const d = load(), result = fn(d);
  localStorage.setItem(KEY, JSON.stringify(d));
  return result;
}

export const wipe = () => localStorage.removeItem(KEY);
export const onOtherTab = fn => addEventListener('storage', e => { if (e.key === KEY || e.key === null) fn(); });

export function backupText() {
  const d = load();
  return JSON.stringify({ app: 'siamo-pari', v: FORMAT, me: d.me, groups: Object.values(d.groups).map(plainGroup) }, null, 1);
}

// Il ripristino unisce: non cancella niente di quello che c'e' gia'.
export function restore(text) {
  let b;
  try { b = JSON.parse(text); } catch { b = null; }
  if (b?.app !== 'siamo-pari' || !Array.isArray(b.groups)) throw new Error('Questo file non è una copia di Siamo Pari');
  if (b.v > FORMAT) throw new Error('La copia arriva da una versione più nuova: aggiorna l\'app');
  const groups = b.groups.map(cleanGroup);
  update(d => {
    const phone = normPhone(b.me?.phone);
    if (!d.me && phone && b.me.name) d.me = { name: String(b.me.name).slice(0, 40), phone };
    for (const g of groups) d.groups[g.id] = merge(d.groups[g.id], g);
  });
  return groups.length;
}
