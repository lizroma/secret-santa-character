// Listas de deseos: apartado independiente del juego, dentro de la misma sala.
import { esc, hashPin } from './game.js';

const PRI = { 3: 'Lo quiero mucho', 2: 'Me encantaría', 1: 'Sería lindo' };
const MAX = 10;

// Firebase no guarda arreglos vacíos: siempre se normaliza al leer
const norm = (w) => ({ items: w && w.items ? Object.values(w.items) : [], avoid: (w && w.avoid) || '' });
const money = (n) => (n === '' || n == null || isNaN(+n) ? '' : '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 0 }) + ' aprox.');
const href = (l) => {
  l = String(l || '').trim();
  if (!l) return '';
  if (!/^[a-z]+:\/\//i.test(l)) l = 'https://' + l;
  try { const u = new URL(l); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; }
};

export function createWishlist({ app, S, path }) {
  let ui = { sub: 'all', query: '', draft: null, undo: null, asking: false };
  let timer = 0, pending = null;

  async function flush() {
    clearTimeout(timer);
    if (!pending) return;
    const [p, v] = pending; pending = null;
    try { await S.db.set(p, v); status('Se guarda solo'); }
    catch { status('No se pudo guardar. Revisa tu conexión.'); }
  }
  const status = (t) => { const el = app.querySelector('#wstatus'); if (el) el.textContent = t; };
  function save() {
    pending = [path(`wishlists/${S.pid}`), JSON.parse(JSON.stringify(ui.draft))];
    status('Guardando...');
    clearTimeout(timer);
    timer = setTimeout(flush, 400);
  }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  const info = () => {
    const m = S.meta || {};
    const when = m.date ? new Date(m.date + 'T12:00:00').toLocaleDateString('es-MX', { day: 'numeric', month: 'long' }) : 'por definir';
    const budget = m.budget ? '$' + Number(m.budget).toLocaleString('es-MX') : 'por definir';
    return `Sala ${S.room} · Intercambio: ${when} · Presupuesto: ${budget}`;
  };

  function cards() {
    const players = Object.entries(S.players || {}).map(([id, p]) => ({ id, name: p.name || '?', giftee: p.giftee }));
    const giftee = ((S.players || {})[S.pid] || {}).giftee;
    const rank = (p) => (p.id === S.pid ? 0 : p.id === giftee ? 1 : 2);
    const q = ui.query.trim().toLowerCase();
    const html = players
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es'))
      .map((p) => ({ p, w: norm((S.lists || {})[p.id]) }))
      .filter(({ p, w }) => !q || [p.name, w.avoid, ...w.items.map((i) => i.title + ' ' + (i.note || ''))].join(' ').toLowerCase().includes(q))
      .map(({ p, w }) => {
        const items = w.items.filter((i) => (i.title || '').trim()).sort((a, b) => b.pri - a.pri);
        const badge = p.id === S.pid ? 'Tú' : p.id === giftee ? 'Le regalas' : '';
        return `<div class="card wcard${badge ? ' mark' : ''}">
          <div class="row"><h2 style="font-size:24px">${esc(p.name)}</h2>${badge ? `<span class="badge">${badge}</span>` : ''}
            <span class="wcount">${items.length} ${items.length === 1 ? 'deseo' : 'deseos'}</span></div>
          ${items.map((i) => {
            const h = href(i.link);
            return `<div class="witem"><b>${esc(i.title)}</b>
              <div class="row"><span class="badge${i.pri === 3 ? '' : ' soft'}">${PRI[i.pri] || PRI[2]}</span><span>${esc(money(i.price))}</span></div>
              ${i.note ? `<div>${esc(i.note)}</div>` : ''}
              ${h ? `<a href="${esc(h)}" target="_blank" rel="noopener noreferrer">Comprar en ${esc(new URL(h).hostname.replace(/^www\./, ''))}</a>` : ''}</div>`;
          }).join('') || '<div class="witem">Todavía no agrega deseos.</div>'}
          ${w.avoid.trim() ? `<div class="witem"><b>Mejor evitar:</b> ${esc(w.avoid)}</div>` : ''}</div>`;
      }).join('');
    return html || '<p class="small center">Nada coincide con tu búsqueda.</p>';
  }

  const tabs = () => `<div class="tabs">
    <button data-w="all" class="${ui.sub === 'all' ? 'on' : ''}">Todas</button>
    <button data-w="mine" class="${ui.sub === 'mine' ? 'on' : ''}">Mi lista</button></div>`;

  function footer() {
    const isHost = S.meta && S.meta.hostPid === S.pid;
    let h = '';
    if (isHost && ui.asking) {
      h += `<div class="card"><b>¿Eliminar la sala? Se borran todas las listas y no se puede deshacer.</b>
        <label class="lbl" style="color:#14502B" for="delpin">PIN del host</label><input type="password" id="delpin" autocomplete="off">
        <div class="err" id="delerr"></div>
        <button class="btn" data-w="del" style="width:100%;margin-top:12px">Sí, eliminar sala</button>
        <button class="btn ghost" data-w="cancel" style="width:100%;color:#14502B">Cancelar</button></div>`;
    } else if (isHost) h += '<button class="btn ghost" data-w="ask">Eliminar sala (host)</button>';
    return h + '<button class="btn ghost" data-act="logout">Salir de la sala</button>';
  }

  function mineHtml() {
    const d = ui.draft;
    return `<p class="small">Los demás pueden ver lo que escribas aquí. Agrega opciones de distintos precios.</p>
      ${d.items.map((i, n) => `<div class="card" data-id="${esc(i.id)}">
        <div class="row" style="justify-content:space-between"><b>Deseo ${n + 1}</b><button class="btn ghost" data-w="rm" style="color:#C62828;height:28px" aria-label="Eliminar deseo ${n + 1}">Eliminar</button></div>
        <input type="text" data-f="title" aria-label="Regalo" placeholder="¿Qué te gustaría recibir?" maxlength="120" value="${esc(i.title)}">
        <input type="text" data-f="price" inputmode="numeric" aria-label="Precio aproximado en pesos" placeholder="Precio aprox. (MXN)" value="${esc(i.price)}">
        <div class="pris" role="group" aria-label="Prioridad">${[3, 2, 1].map((p) => `<button class="chip${i.pri === p ? ' on' : ''}" data-w="pri" data-p="${p}" aria-pressed="${i.pri === p}">${PRI[p]}</button>`).join('')}</div>
        <input type="url" data-f="link" aria-label="Link de compra (opcional)" placeholder="Link de compra (opcional)" value="${esc(i.link)}">
        <input type="text" data-f="note" aria-label="Detalles" placeholder="Detalles: talla, color, modelo…" maxlength="160" value="${esc(i.note)}"></div>`).join('')}
      ${ui.undo ? '<div class="panel row" style="justify-content:space-between"><span>Deseo eliminado</span><button class="btn ghost" data-w="undo">Deshacer</button></div>' : ''}
      ${d.items.length < MAX ? '<button class="btn" data-w="add">+ Agregar deseo</button>' : ''}
      <div class="small center">${d.items.length} de ${MAX} · <span id="wstatus">Se guarda solo</span></div>
      <label class="lbl" for="avoid" style="margin:0">Mejor evitar</label>
      <textarea id="avoid" data-f="avoid" maxlength="300" placeholder="Cosas que no usas o que ya tienes">${esc(d.avoid)}</textarea>`;
  }

  // Solo se reconstruye cuando hace falta, para no quitar el foco al escribir
  function render(force) {
    const mounted = app.querySelector('[data-view]');
    if (!force && mounted && mounted.dataset.view === ui.sub) {
      app.querySelector('#winfo').textContent = info();
      if (ui.sub === 'all') app.querySelector('#wcards').innerHTML = cards();
      return;
    }
    if (ui.sub === 'mine' && !ui.draft) ui.draft = norm((S.lists || {})[S.pid]);
    app.innerHTML = `<div data-view="${ui.sub}" class="wish">
      <div class="center"><h2 style="font-size:32px">Listas de deseos</h2><div class="small" id="winfo">${esc(info())}</div></div>
      ${tabs()}
      ${ui.sub === 'all'
        ? `<input type="search" id="wq" aria-label="Buscar persona o regalo" placeholder="Buscar persona o regalo" value="${esc(ui.query)}">
           <div id="wcards" class="stack">${cards()}</div>${footer()}`
        : mineHtml()}</div>`;
  }

  async function removeRoom() {
    const pin = app.querySelector('#delpin').value;
    if ((await hashPin(pin)) !== S.meta.pinHash) { app.querySelector('#delerr').textContent = 'Ese PIN no coincide.'; return; }
    pending = null; clearTimeout(timer);
    S.deleted = true;
    await S.db.remove(`rooms/${S.room}`);
  }

  function click(b) {
    const a = b.dataset.w;
    const id = b.closest('[data-id]')?.dataset.id;
    const d = ui.draft;
    if (a === 'all' || a === 'mine') { flush(); ui.sub = a; ui.draft = null; ui.undo = null; ui.asking = false; }
    else if (a === 'add') { d.items.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: '', price: '', pri: 2, link: '', note: '' }); ui.undo = null; save(); }
    else if (a === 'rm') { const ix = d.items.findIndex((i) => i.id === id); ui.undo = { item: d.items[ix], ix }; d.items.splice(ix, 1); save(); }
    else if (a === 'undo') { if (ui.undo && d.items.length < MAX) d.items.splice(ui.undo.ix, 0, ui.undo.item); ui.undo = null; save(); }
    else if (a === 'pri') { d.items.find((i) => i.id === id).pri = +b.dataset.p; save(); }
    else if (a === 'ask') ui.asking = true;
    else if (a === 'cancel') ui.asking = false;
    else if (a === 'del') return removeRoom();
    render(true);
  }

  function input(el) {
    if (el.id === 'wq') { ui.query = el.value; app.querySelector('#wcards').innerHTML = cards(); return; }
    const f = el.dataset.f;
    if (!f || !ui.draft) return;
    if (f === 'avoid') ui.draft.avoid = el.value;
    else {
      if (f === 'price') el.value = el.value.replace(/[^\d.]/g, '');
      const item = ui.draft.items.find((i) => i.id === el.closest('[data-id]').dataset.id);
      item[f] = el.value;
    }
    save();
  }

  return {
    render, click, input, flush,
    open(query = '') { ui.sub = 'all'; ui.query = query; ui.draft = null; ui.asking = false; },
    reset() { pending = null; clearTimeout(timer); ui = { sub: 'all', query: '', draft: null, undo: null, asking: false }; },
  };
}
