// Logica pura dell'app: niente schermo, niente rete, niente memoria del dispositivo.
//
// Un gruppo e' un insieme di record. Ogni record ha un id fisso e un numero di revisione:
// quando due telefoni si scambiano i dati, per ogni record vince la revisione piu' alta.
// L'ordine con cui arrivano gli aggiornamenti non conta: alla fine tutti hanno gli stessi dati.
// Gli importi sono sempre in centesimi interi.

export const FORMAT = 1;
const HEX16 = /^[0-9a-f]{16}$/;
const PHONE = /^\+[1-9]\d{7,14}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CENTS = 999999999;
const MAX_JSON = 5e6;

export const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

// ---------- telefono e importi ----------
export function normPhone(input, prefix = '+39') {
  let s = String(input ?? '').replace(/[\s().\-\/]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (!s.startsWith('+')) s = prefix + s;
  return PHONE.test(s) ? s : null;
}

export function parseAmount(input) {
  const s = String(input ?? '').replace(/[\s€]/g, '');
  if (!/^\d{1,7}([.,]\d{1,2})?$/.test(s)) return null;
  const [int, dec = ''] = s.split(/[.,]/);
  const cents = Number(int) * 100 + Number(dec.padEnd(2, '0'));
  return cents > 0 ? cents : null;
}

export const formatAmount = cents =>
  (cents / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

// ---------- record ----------
// Tipi: g = nome del gruppo, m = membro, e = spesa, p = pagamento tra due persone.
// cleanRecord ricostruisce il record con i soli campi previsti; null se non e' valido.
// Serve perche' i dati arrivano anche da link ricevuti da altri.
export function cleanRecord(r) {
  if (!r || typeof r !== 'object') return null;
  const int = (v, max) => Number.isSafeInteger(v) && v >= 1 && v <= max;
  const text = (v, max) => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
  if (!int(r.rev, 1e9) || !int(r.ts, 1e14) || !PHONE.test(r.by)) return null;
  const base = { id: r.id, t: r.t, rev: r.rev, ts: r.ts, by: r.by, del: r.del ? 1 : 0 };
  const amountOk = int(r.amount, MAX_CENTS) && DATE.test(r.date);
  if (r.t === 'g') {
    const name = text(r.name, 60);
    return r.id === 'meta' && name ? { ...base, del: 0, name } : null;
  }
  if (r.t === 'm') {
    const name = text(r.name, 40);
    return PHONE.test(r.phone) && r.id === 'm:' + r.phone && name ? { ...base, phone: r.phone, name } : null;
  }
  if (typeof r.id !== 'string' || !HEX16.test(r.id) || !amountOk) return null;
  if (r.t === 'e') {
    const desc = text(r.desc, 80);
    if (!desc || !PHONE.test(r.payer) || !Array.isArray(r.split) || !r.split.length || r.split.length > 200) return null;
    if (!r.split.every(p => PHONE.test(p))) return null;
    return { ...base, desc, amount: r.amount, date: r.date, payer: r.payer, split: [...new Set(r.split)].sort() };
  }
  if (r.t === 'p') {
    if (!PHONE.test(r.from) || !PHONE.test(r.to) || r.from === r.to) return null;
    return { ...base, amount: r.amount, date: r.date, from: r.from, to: r.to };
  }
  return null;
}

// Vero se a deve sostituire b. A parita' di revisione decidono ora e poi contenuto,
// cosi' due telefoni scelgono sempre lo stesso vincitore.
export function wins(a, b) {
  if (!b) return true;
  if (a.rev !== b.rev) return a.rev > b.rev;
  if (a.ts !== b.ts) return a.ts > b.ts;
  return JSON.stringify(a) > JSON.stringify(b);
}

export const newGroup = () => ({ id: newId(), recs: {}, dirty: true });

export function put(group, rec, by) {
  const old = group.recs[rec.id];
  const r = cleanRecord({ ...rec, rev: (old?.rev ?? 0) + 1, ts: Date.now(), by });
  if (!r) throw new Error('Dati non validi');
  group.recs[r.id] = r;
  group.dirty = true;
  return r;
}

// ---------- lettura ----------
const all = (g, t) => Object.values(g.recs).filter(r => r.t === t && !r.del);
export const groupName = g => g.recs.meta?.name ?? 'Gruppo';
export const members = g => all(g, 'm').sort((a, b) => a.name.localeCompare(b.name, 'it') || (a.phone < b.phone ? -1 : 1));
export const memberName = (g, phone) => g.recs['m:' + phone]?.name ?? phone;
export const movements = g => [...all(g, 'e'), ...all(g, 'p')]
  .sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts || (a.id < b.id ? -1 : 1));

// ---------- conti ----------
// Divide in parti uguali; i centesimi che avanzano vanno a persone diverse da spesa a spesa.
export function shares(e) {
  const n = e.split.length, base = Math.floor(e.amount / n), extra = e.amount % n;
  const start = parseInt(e.id.slice(0, 6), 16) % n;
  return Object.fromEntries(e.split.map((p, i) => [p, base + ((i - start + n) % n < extra ? 1 : 0)]));
}

// Saldo per persona: positivo = deve ricevere, negativo = deve dare. La somma e' sempre zero.
export function balances(g) {
  const b = {};
  const add = (p, c) => { b[p] = (b[p] ?? 0) + c; };
  members(g).forEach(m => add(m.phone, 0));
  for (const e of all(g, 'e')) {
    add(e.payer, e.amount);
    for (const [p, c] of Object.entries(shares(e))) add(p, -c);
  }
  for (const p of all(g, 'p')) { add(p.from, p.amount); add(p.to, -p.amount); }
  return b;
}

// Pagamenti per tornare in pari: al massimo uno in meno delle persone coinvolte.
export function settle(b) {
  const order = (x, y) => y.c - x.c || (x.p < y.p ? -1 : 1);
  const plus = [], minus = [], out = [];
  for (const [p, c] of Object.entries(b)) { if (c > 0) plus.push({ p, c }); if (c < 0) minus.push({ p, c: -c }); }
  while (plus.length && minus.length) {
    plus.sort(order); minus.sort(order);
    const amount = Math.min(plus[0].c, minus[0].c);
    out.push({ from: minus[0].p, to: plus[0].p, amount });
    plus[0].c -= amount; minus[0].c -= amount;
    if (!plus[0].c) plus.shift();
    if (!minus[0].c) minus.shift();
  }
  return out;
}

// ---------- unione ----------
export function cleanGroup(raw) {
  if (!raw || !HEX16.test(raw.id) || !Array.isArray(raw.recs)) throw new Error('Aggiornamento non valido');
  const g = { id: raw.id, recs: {}, dirty: false };
  for (const x of raw.recs) {
    const r = cleanRecord(x);
    if (!r) throw new Error('Aggiornamento non valido');
    if (wins(r, g.recs[r.id])) g.recs[r.id] = r;
  }
  if (!g.recs.meta) throw new Error('Aggiornamento non valido');
  return g;
}

export const changes = (mine, theirs) => Object.values(theirs.recs)
  .filter(r => wins(r, mine?.recs[r.id]))
  .map(r => ({ rec: r, old: mine?.recs[r.id] ?? null }));

export function merge(mine, theirs) {
  const out = mine ?? { id: theirs.id, recs: {}, dirty: false };
  for (const { rec } of changes(out, theirs)) out.recs[rec.id] = rec;
  return out;
}

export const plainGroup = g => ({ id: g.id, recs: Object.values(g.recs) });

// ---------- codice da mandare (JSON compresso, in base64url) ----------
async function pipe(bytes, stream, max = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = []; let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { reader.cancel(); throw new Error('Aggiornamento troppo grande'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function encode(group, from) {
  const json = JSON.stringify({ v: FORMAT, from, g: plainGroup(group) });
  const z = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  let s = '';
  for (let i = 0; i < z.length; i += 8192) s += String.fromCharCode(...z.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Accetta il codice, il link o l'intero messaggio che contiene il link.
export async function decode(input) {
  const s = String(input ?? '').trim();
  const code = s.match(/#u=([\w-]+)/)?.[1] ?? (/^[\w-]+$/.test(s) ? s : null);
  if (!code) throw new Error('Qui non trovo un aggiornamento di Siamo Pari');
  let data;
  try {
    const z = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    data = JSON.parse(new TextDecoder().decode(await pipe(z, new DecompressionStream('deflate-raw'), MAX_JSON)));
  } catch { throw new Error('Il link è incompleto o rovinato: fattelo rimandare'); }
  if (data?.v > FORMAT) throw new Error('Il link arriva da una versione più nuova: aggiorna l\'app');
  return { from: PHONE.test(data?.from) ? data.from : null, group: cleanGroup(data?.g) };
}
