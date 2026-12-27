import * as c from './core.js';
import * as store from './store.js';

const VERSION = '0.1.0';
const $ = s => document.querySelector(s);
const main = $('#main');
const esc = s => String(s).replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`);
const eur = n => esc(c.formatAmount(n));
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const day = s => s.split('-').reverse().join('/');
let incoming = null;   // aggiornamento ricevuto, in attesa di conferma

let toastTimer;
function toast(text) {
  $('#toast').textContent = text; $('#toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 4000);
}
// Collega un'azione; gli errori finiscono sempre sullo schermo.
function on(sel, type, fn) {
  main.querySelectorAll(sel).forEach(el => el.addEventListener(type, async e => {
    if (type === 'submit') e.preventDefault();
    try { await fn(e, el); } catch (err) { toast(err.message || 'Qualcosa è andato storto'); }
  }));
}
const page = (title, html, back) => {
  $('#title').textContent = title;
  $('#back').hidden = !back; if (back) $('#back').href = back;
  $('#gear').hidden = !store.load().me;
  main.innerHTML = html;
  scrollTo(0, 0);
};
const need = (v, msg) => { if (!v) throw new Error(msg); return v; };
const phoneOf = v => need(c.normPhone(v), 'Numero non valido. Per i numeri esteri scrivi anche il prefisso, es. +41');

// ---------- primo accesso ----------
function pageLogin() {
  page('Siamo Pari', `
    <form id="login" class="card">
      <h2>Ciao! Chi sei?</h2>
      <label>Nome <input name="name" required maxlength="40" autocomplete="given-name"></label>
      <label>Numero di telefono <input name="phone" type="tel" required autocomplete="tel" placeholder="333 1234567"></label>
      <button class="primary">Entra</button>
      <p class="hint">Il numero serve agli amici per riconoscerti nei gruppi. Resta sul telefono e nei link che mandi; non arrivano SMS.</p>
    </form>
    <details class="card"><summary>Ho una copia di sicurezza</summary>${restoreHtml}</details>`);
  on('#login', 'submit', (e, f) => {
    const name = need(f.name.value.trim(), 'Scrivi il tuo nome'), phone = phoneOf(f.phone.value);
    store.update(d => { d.me = { name, phone }; });
    navigator.storage?.persist?.();
    go(incoming ? '#/ricevuto' : '#/');
  });
  bindRestore();
}

const restoreHtml = `<label>File della copia <input id="restore" type="file" accept=".json,application/json"></label>`;
const bindRestore = () => on('#restore', 'change', async (e, el) => {
  const n = store.restore(await el.files[0].text());
  toast(`Copia ripristinata (gruppi: ${n})`); go('#/');
});

// ---------- gruppi ----------
const status = n => n > 0 ? `<span class="plus">ricevi ${eur(n)}</span>` : n < 0 ? `<span class="minus">devi ${eur(-n)}</span>` : '<span class="even">in pari</span>';

function pageHome(d) {
  const groups = Object.values(d.groups).sort((a, b) => c.groupName(a).localeCompare(c.groupName(b), 'it'));
  page('Siamo Pari', `
    ${groups.length ? `<div class="card list">${groups.map(g => `
      <a class="row" href="#/g/${g.id}"><b>${esc(c.groupName(g))}</b>${status(c.balances(g)[d.me.phone] ?? 0)}</a>`).join('')}</div>`
      : '<p class="empty">Ancora nessun gruppo. Creane uno, oppure apri il link che ti hanno mandato.</p>'}
    <details class="card" ${groups.length ? '' : 'open'}><summary>Nuovo gruppo</summary>
      <form id="new"><label>Nome <input name="name" required maxlength="60" placeholder="Vacanza al mare"></label>
      <button class="primary">Crea</button></form></details>
    <details class="card"><summary>Incolla un aggiornamento ricevuto</summary>
      <form id="paste"><label>Messaggio o link <textarea name="code" rows="3" required></textarea></label>
      <button class="primary">Leggi</button></form></details>`);
  on('#new', 'submit', (e, f) => {
    const g = c.newGroup();
    c.put(g, { id: 'meta', t: 'g', name: f.name.value }, d.me.phone);
    c.put(g, { id: 'm:' + d.me.phone, t: 'm', ...d.me }, d.me.phone);
    store.update(x => { x.groups[g.id] = g; });
    go('#/g/' + g.id);
  });
  on('#paste', 'submit', async (e, f) => { incoming = await c.decode(f.code.value); go('#/ricevuto'); });
}

const edit = (gid, rec) => store.update(d => c.put(need(d.groups[gid], 'Gruppo non trovato'), rec, d.me.phone));

async function share(g, me) {
  const url = location.origin + location.pathname + '#u=' + await c.encode(g, me.phone);
  const text = `Siamo Pari – aggiornamento di "${c.groupName(g)}"`;
  if (navigator.share) {
    try { await navigator.share({ text, url }); } catch (e) { if (e.name === 'AbortError') return; throw e; }
  } else {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    toast('Link copiato: incollalo nella chat del gruppo');
  }
  // Solo se nel frattempo non ci sono state altre modifiche.
  const sent = JSON.stringify(g.recs);
  store.update(d => { const x = d.groups[g.id]; if (x && JSON.stringify(x.recs) === sent) x.dirty = false; });
  render();
}

function pageGroup(d, g) {
  const me = d.me.phone, bal = c.balances(g), name = p => p === me ? 'Tu' : esc(c.memberName(g, p));
  const mem = c.members(g), pays = c.settle(bal), moves = c.movements(g);
  const inGroup = mem.some(m => m.phone === me);
  page(c.groupName(g), `
    ${inGroup ? '' : `<div class="card note">Il tuo numero (${esc(me)}) non è in questo gruppo. <button id="join">Aggiungimi</button></div>`}
    <div class="actions">
      <a class="button primary" href="#/g/${g.id}/spesa">+ Spesa</a>
      <button id="share" class="${g.dirty ? 'todo' : ''}">${g.dirty ? 'Invia modifiche' : 'Condividi'}</button>
    </div>
    <div class="card"><h2>Per tornare in pari</h2>
      ${pays.map((p, i) => `<div class="row"><span>${name(p.from)} → ${name(p.to)} <b>${eur(p.amount)}</b></span><button data-pay="${i}">Pagato</button></div>`).join('')
        || '<p class="even">Siamo pari!</p>'}</div>
    <div class="card list"><h2>Movimenti</h2>
      ${moves.map(m => m.t === 'e'
        ? `<a class="row" href="#/g/${g.id}/spesa/${m.id}"><span>${esc(m.desc)}<small>${day(m.date)} · ${name(m.payer)} · diviso ${m.split.length}</small></span><b>${eur(m.amount)}</b></a>`
        : `<div class="row"><span>${name(m.from)} → ${name(m.to)}<small>${day(m.date)} · pagamento</small></span><span><b>${eur(m.amount)}</b> <button data-undo="${m.id}" aria-label="Elimina pagamento">✕</button></span></div>`).join('')
        || '<p class="empty">Nessuna spesa.</p>'}</div>
    <details class="card" ${mem.length < 2 ? 'open' : ''}><summary>Persone (${mem.length})</summary>
      ${mem.map(m => `<div class="row"><span>${esc(m.name)}<small>${esc(m.phone)}</small></span><span>${status2(bal[m.phone])} <button data-del="${esc(m.phone)}" aria-label="Togli ${esc(m.name)}">✕</button></span></div>`).join('')}
      <form id="add"><label>Nome <input name="name" required maxlength="40"></label>
      <label>Telefono <input name="phone" type="tel" required placeholder="333 1234567"></label><button>Aggiungi</button></form></details>
    <details class="card"><summary>Altro</summary>
      <form id="rename"><label>Nome del gruppo <input name="name" required maxlength="60" value="${esc(c.groupName(g))}"></label><button>Rinomina</button></form>
      <button id="drop" class="danger">Togli il gruppo da questo dispositivo</button></details>`, '#/');

  on('#join', 'click', () => { edit(g.id, { id: 'm:' + me, t: 'm', ...d.me }); render(); });
  on('#share', 'click', () => share(g, d.me));
  on('[data-pay]', 'click', (e, el) => {
    const p = pays[el.dataset.pay];
    if (!confirm(`Segnare come pagati ${c.formatAmount(p.amount)} da ${c.memberName(g, p.from)} a ${c.memberName(g, p.to)}?`)) return;
    edit(g.id, { id: c.newId(), t: 'p', date: today(), ...p }); render();
  });
  on('[data-undo]', 'click', (e, el) => {
    if (!confirm('Eliminare questo pagamento?')) return;
    edit(g.id, { ...g.recs[el.dataset.undo], del: 1 }); render();
  });
  on('#add', 'submit', (e, f) => {
    const phone = phoneOf(f.phone.value);
    if (mem.some(m => m.phone === phone)) throw new Error('Questo numero è già nel gruppo');
    edit(g.id, { id: 'm:' + phone, t: 'm', phone, name: f.name.value }); render();
  });
  on('[data-del]', 'click', (e, el) => {
    const p = el.dataset.del;
    if (moves.some(m => m.payer === p || m.from === p || m.to === p || m.split?.includes(p))) throw new Error('Ha dei movimenti nel gruppo: non si può togliere');
    if (!confirm(`Togliere ${c.memberName(g, p)} dal gruppo?`)) return;
    edit(g.id, { ...g.recs['m:' + p], del: 1 }); render();
  });
  on('#rename', 'submit', (e, f) => { edit(g.id, { id: 'meta', t: 'g', name: f.name.value }); render(); });
  on('#drop', 'click', () => {
    if (!confirm('Il gruppo sparisce solo da questo dispositivo. Le modifiche non inviate si perdono. Continuare?')) return;
    store.update(x => { delete x.groups[g.id]; }); go('#/');
  });
}
const status2 = n => `<span class="${n > 0 ? 'plus' : n < 0 ? 'minus' : 'even'}">${n > 0 ? '+' : ''}${eur(n)}</span>`;

// ---------- spesa ----------
function pageExpense(d, g, id) {
  const old = id ? g.recs[id] : null;
  if (id && (old?.t !== 'e' || old.del)) return go('#/g/' + g.id);
  // Chi e' nella spesa resta selezionabile anche se nel frattempo e' stato tolto dal gruppo.
  const people = [...new Set([...c.members(g).map(m => m.phone), ...(old ? [old.payer, ...old.split] : [])])];
  const payer = old?.payer ?? d.me.phone, inSplit = p => !old || old.split.includes(p);
  page(old ? 'Modifica spesa' : 'Nuova spesa', `
    <form id="exp" class="card">
      <label>Cosa <input name="desc" required maxlength="80" value="${esc(old?.desc ?? '')}" placeholder="Pizza"></label>
      <div class="two"><label>Importo € <input name="amount" required inputmode="decimal" placeholder="0,00" value="${old ? (old.amount / 100).toFixed(2).replace('.', ',') : ''}"></label>
      <label>Data <input name="date" type="date" required value="${old?.date ?? today()}"></label></div>
      <label>Ha pagato <select name="payer">${people.map(p => `<option value="${esc(p)}" ${p === payer ? 'selected' : ''}>${esc(c.memberName(g, p))}</option>`).join('')}</select></label>
      <fieldset><legend>Diviso in parti uguali tra</legend>${people.map(p =>
        `<label class="check"><input type="checkbox" name="split" value="${esc(p)}" ${inSplit(p) ? 'checked' : ''}> ${esc(c.memberName(g, p))}</label>`).join('')}</fieldset>
      <button class="primary">Salva</button>
      ${old ? `<button type="button" id="del" class="danger">Elimina</button><p class="hint">Ultima modifica: ${esc(c.memberName(g, old.by))}</p>` : ''}
    </form>`, '#/g/' + g.id);
  on('#exp', 'submit', (e, f) => {
    const split = [...f.querySelectorAll('[name=split]:checked')].map(x => x.value);
    const amount = need(c.parseAmount(f.amount.value), 'Importo non valido: scrivilo così, 12,50');
    need(split.length, 'Scegli almeno una persona');
    edit(g.id, { id: old?.id ?? c.newId(), t: 'e', desc: f.desc.value, amount, date: f.date.value, payer: f.payer.value, split });
    go('#/g/' + g.id);
  });
  on('#del', 'click', () => {
    if (!confirm('Eliminare questa spesa?')) return;
    edit(g.id, { ...old, del: 1 }); go('#/g/' + g.id);
  });
}

// ---------- aggiornamento ricevuto ----------
function pageIncoming(d) {
  if (!incoming) return go('#/');
  const { group, from } = incoming, mine = d.groups[group.id];
  const nm = p => esc(c.memberName(group, p));
  const list = c.changes(mine, group);
  const what = r => r.t === 'g' ? `Nome: ${esc(r.name)}` : r.t === 'm' ? `Persona: ${esc(r.name)}`
    : r.t === 'e' ? `${esc(r.desc)} · ${eur(r.amount)} · ${nm(r.payer)}` : `${nm(r.from)} → ${nm(r.to)} · ${eur(r.amount)}`;
  page('Aggiornamento ricevuto', `<div class="card"><h2>${esc(c.groupName(group))}</h2>
    <p>${from ? `Da ${nm(from)}. ` : ''}${mine ? '' : 'È un gruppo nuovo per questo dispositivo. '}${list.length ? `Novità: ${list.length}.` : 'Hai già tutto.'}</p>
    ${list.length ? `<details><summary>Vedi le novità</summary><ul>${list.map(({ rec, old }) =>
      `<li>${rec.del ? '<b>Eliminato</b> ' : old ? '<b>Modificato</b> ' : ''}${what(rec)}</li>`).join('')}</ul></details>
      <button id="ok" class="primary">${mine ? 'Unisci' : 'Aggiungi il gruppo'}</button> <button id="no">Annulla</button>`
      : `<button id="ok" class="primary">Apri il gruppo</button>`}</div>`, '#/');
  on('#ok', 'click', () => {
    store.update(x => { x.groups[group.id] = c.merge(x.groups[group.id], group); });
    incoming = null; go('#/g/' + group.id);
  });
  on('#no', 'click', () => { incoming = null; go('#/'); });
}

// ---------- impostazioni ----------
function pageSettings(d) {
  page('Impostazioni', `
    <div class="card"><h2>${esc(d.me.name)}</h2><p>${esc(d.me.phone)}</p></div>
    <div class="card"><h2>Copia di sicurezza</h2>
      <p class="hint">I dati sono solo su questo dispositivo: ogni tanto salva una copia.</p>
      <button id="backup" class="primary">Scarica una copia</button>
      <details><summary>Ripristina</summary>${restoreHtml}</details></div>
    <details class="card"><summary>Cancella tutto</summary><p>Toglie profilo e gruppi da questo dispositivo.</p><button id="wipe" class="danger">Cancella tutto</button></details>
    <p class="hint">Siamo Pari ${VERSION}</p>`, '#/');
  on('#backup', 'click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([store.backupText()], { type: 'application/json' }));
    a.download = `siamo-pari-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
  bindRestore();
  on('#wipe', 'click', () => { if (confirm('Cancellare davvero tutto? Senza una copia non si torna indietro.')) { store.wipe(); go('#/'); } });
}

// ---------- navigazione ----------
async function render() {
  if (location.hash.startsWith('#u=')) {
    const code = location.hash;
    history.replaceState(null, '', location.pathname + '#/');   // il link non resta nella cronologia
    try { incoming = await c.decode(code); history.replaceState(null, '', '#/ricevuto'); } catch (e) { toast(e.message); }
  }
  const d = store.load();
  if (!d.me) return pageLogin();
  const [, a, gid, sub, id] = location.hash.split('/');
  if (a === 'ricevuto') return pageIncoming(d);
  if (a === 'impostazioni') return pageSettings(d);
  if (a === 'g' && Object.hasOwn(d.groups, gid)) return sub === 'spesa' ? pageExpense(d, d.groups[gid], id) : pageGroup(d, d.groups[gid]);
  pageHome(d);
}
addEventListener('hashchange', render);
store.onOtherTab(() => { if (!main.querySelector('#exp')) render(); });   // non butta via una spesa a meta'
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
