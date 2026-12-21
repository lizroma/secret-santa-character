// Celular de cada participante
import { createDb } from './data.js';
import * as G from './game.js';
import { $, compressImage, photoBox, avatar, OPT_CLASS, confettiHtml } from './common.js';
import { createWishlist } from './wishlist.js';
import { checkCards, hostActions } from './hostctl.js';

const { esc, slug } = G;
const SESSION = 'pj_session';
const vk = (r) => ((S.meta && S.meta.startedAt) || 0) + ':' + r;
const S = {
  db: null, room: '', pid: '', meta: null, players: null, votes: null, photos: null,
  key: '', tab: 'lists', lists: null, deleted: false, seenAt: 0, draft: null, edit: false, loaded: 0, voteLocal: {}, error: '', unsubs: [],
};
const app = $('#app');

const path = (p) => `rooms/${S.room}/${p}`;
const plist = () => G.playersList(S.players);
const me = () => plist().find((p) => p.id === S.pid);
const photo = (pid) => (S.photos && S.photos[pid]) || '';
const wish = createWishlist({ app, S, path });
const nav = $('#nav');
const act = hostActions(S, path);
// Este celular controla el juego solo si aquí se creó la sala o se escribió el PIN
const ctlKey = () => 'pj_ctl_' + S.room;
const isHost = () => !!(S.meta && S.meta.pinHash) && localStorage.getItem(ctlKey()) === S.meta.pinHash;
const NOT_STARTED = 'El juego todavía no ha iniciado, espera a que el host lo empiece.';

// ---------------- entrada ----------------
function loginView(msg = '') {
  nav.hidden = true;
  const q = new URLSearchParams(location.search).get('sala') || '';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SESSION)) || {}; } catch { /* nada */ }
  app.innerHTML = `
    <div class="center" style="padding-top:12px"><h1 style="font-size:40px">Secret Santa Character</h1><div class="small">Wishlists + juego con personajes</div></div>
    <div class="card" style="margin-top:8px">
      <label class="lbl" style="color:#14502B" for="room">Código de sala</label>
      <input type="text" id="room" value="${esc(q || saved.room || '')}" autocomplete="off" autocapitalize="off">
      <label class="lbl" style="color:#14502B" for="name">Tu nombre</label>
      <input type="text" id="name" value="${esc(saved.name || '')}" autocomplete="given-name">
      ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
      <button class="btn" data-act="join" style="width:100%;margin-top:18px">Entrar</button>
    </div>
    <button class="btn ghost" data-act="create-view">Crear una sala nueva</button>`;
}

function createView(msg = '', v = {}) {
  nav.hidden = true;
  const field = (id, label, type = 'text', extra = '') => `<label class="lbl" style="color:#14502B" for="${id}">${label}</label><input type="${type}" id="${id}" value="${esc(v[id] || '')}" autocomplete="off" ${extra}>`;
  app.innerHTML = `
    <div class="center"><h1 style="font-size:36px">Nueva sala</h1></div>
    <div class="card">
      ${field('name', 'Tu nombre')}
      ${field('room', 'Código de sala', 'text', 'autocapitalize="off"')}
      ${field('pin', 'PIN del host (mínimo 3 caracteres)', 'password')}
      ${field('date', 'Fecha del intercambio', 'date')}
      ${field('budget', 'Presupuesto máximo (MXN)', 'text', 'inputmode="numeric"')}
      ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
      <button class="btn" data-act="create" style="width:100%;margin-top:18px">Crear sala</button>
    </div>
    <button class="btn ghost" data-act="cancel-create">Cancelar</button>`;
}

async function create() {
  const v = Object.fromEntries(['name', 'room', 'pin', 'date', 'budget'].map((k) => [k, $('#' + k).value]));
  const room = slug(v.room);
  const name = v.name.trim().replace(/\s+/g, ' ');
  if (!room || !name || v.pin.length < 3) return createView('Escribe tu nombre, el código de sala y un PIN de al menos 3 caracteres.', v);
  S.db = S.db || (await createDb());
  const old = await S.db.get(`rooms/${room}/meta`);
  if (old && old.pinHash) return createView('Ese código ya existe. Usa otro.', v);
  const pid = (slug(name) || 'jugador') + '-' + Math.random().toString(36).slice(2, 6);
  const pinHash = await G.hashPin(v.pin);
  localStorage.setItem('pj_ctl_' + room, pinHash);
  await S.db.set(`rooms/${room}/meta`, { pinHash, state: 'lobby', hostPid: pid, date: v.date, budget: v.budget.replace(/[^\d]/g, '') });
  await S.db.set(`rooms/${room}/players/${pid}`, { name, joinedAt: Date.now(), ready: false });
  localStorage.setItem(SESSION, JSON.stringify({ room, pid, name }));
  start(room, pid);
}

async function join() {
  const room = slug($('#room').value);
  const name = $('#name').value.trim().replace(/\s+/g, ' ');
  if (!room || !name) return loginView('Escribe el código de sala y tu nombre.');
  S.db = S.db || (await createDb());
  const meta = await S.db.get(`rooms/${room}/meta`);
  if (!meta || !meta.pinHash) return loginView('Esa sala no existe. Revisa el código o crea una nueva.');
  const players = (await S.db.get(`rooms/${room}/players`)) || {};
  let pid = Object.keys(players).find((k) => slug(players[k].name) === slug(name));
  if (!pid) {
    if (meta.state === 'play' || meta.state === 'done') return loginView('El juego ya empezó. Ya no se pueden agregar participantes.');
    pid = (slug(name) || 'jugador') + '-' + Math.random().toString(36).slice(2, 6);
    await S.db.set(`rooms/${room}/players/${pid}`, { name, joinedAt: Date.now(), ready: false });
  }
  localStorage.setItem(SESSION, JSON.stringify({ room, pid, name }));
  start(room, pid);
}

function start(room, pid) {
  S.room = room; S.pid = pid; S.loaded = 0; S.key = ''; S.tab = 'lists'; S.deleted = false; S.draft = null; S.edit = false; wish.reset();
  S.unsubs.forEach((u) => u()); S.unsubs = [];
  const sub = (name, key) => S.unsubs.push(S.db.on(path(name), (v) => { S[key] = v; S.loaded |= 1 << ['meta', 'players', 'votes', 'photos', 'wishlists'].indexOf(name); render(); }));
  sub('meta', 'meta'); sub('players', 'players'); sub('votes', 'votes'); sub('photos', 'photos'); sub('wishlists', 'lists');
}

async function resume() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SESSION)) || {}; } catch { /* nada */ }
  if (new URLSearchParams(location.search).get('sala') && slug(new URLSearchParams(location.search).get('sala')) !== s.room) return loginView();
  if (!s.room || !s.pid) return loginView();
  S.db = await createDb();
  const p = await S.db.get(`rooms/${s.room}/players/${s.pid}`);
  if (!p) return loginView();
  start(s.room, s.pid);
}

function logout() {
  localStorage.removeItem(SESSION);
  wish.reset();
  S.unsubs.forEach((u) => u()); S.unsubs = []; S.room = ''; S.pid = ''; S.key = '';
  loginView();
}

// ---------------- render ----------------
function render() {
  renderView();
  paintHost();
}

function renderView() {
  if (S.loaded !== 31 || !S.room) return;
  if (!S.players || !S.players[S.pid]) { const gone = S.deleted ? 'Sala eliminada.' : 'El host te quitó de la sala o la sala se eliminó.'; logout(); return loginView(gone); }
  const meta = S.meta || {};
  const m = me();
  const round = G.roundOf(meta);
  const giver = G.giverOf(meta);
  // Cuando empieza el juego se pasa solo a ese apartado y se oculta el menú
  if (meta.state === 'play') { S.tab = 'game'; wish.flush(); }
  nav.hidden = meta.state === 'play';
  nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  if (S.tab === 'lists') { S.key = ''; return wish.render(); }
  let view;
  if (meta.state === 'done') view = 'podium';
  else if (meta.state === 'play') {
    if (meta.phase === 'reveal') view = 'reveal';
    else if (meta.phase === 'board') view = 'board';
    else if (giver === S.pid) view = 'giver';
    else if (S.voteLocal[vk(round)] || (S.votes && S.votes[round] && S.votes[round][S.pid])) view = 'sent';
    else view = 'question';
  } else view = m.ready && !S.edit ? 'wait' : 'upload';
  const key = view + ':' + round + ':' + (meta.startedAt || 0);

  if (key === S.key) {
    if (view === 'upload') return patchUpload();
    if (view === 'wait') return wait();
    if (view === 'reveal' || view === 'question' || view === 'sent') return;
  }
  const changed = key !== S.key;
  S.key = key;
  if (view === 'upload') { upload(); }
  else if (view === 'wait') wait();
  else if (view === 'question') { if (changed) S.seenAt = Date.now(); question(); }
  else if (view === 'sent') sent();
  else if (view === 'giver') giverView();
  else if (view === 'reveal') reveal();
  else if (view === 'board') board();
  else podium();
}

const head = (extra = '') => `<div class="row" style="justify-content:space-between"><span class="small">${esc(S.room)}</span>${extra}<button class="btn ghost" data-act="logout" style="height:28px;font-size:14px">Salir</button></div>`;

// ---- tarjeta ----
function upload() {
  const m = me();
  S.draft = S.draft || { photo: photo(S.pid), char: m.charName || '', giftee: m.giftee || '' };
  app.innerHTML = `${head()}
    <div class="center"><h2 style="font-size:30px">Hola, ${esc(m.name)}</h2><div class="small">Sube tu personaje antes de que empiece el juego. Nadie lo verá hasta tu turno.</div></div>
    <div class="waithost panel center" role="status">${NOT_STARTED}</div>
    <div class="card">
      <label class="lbl" style="color:#14502B;margin-top:0">Foto del personaje</label>
      <div id="prev">${photoBox(S.draft.photo, 'width:100%;height:190px;border-radius:18px')}</div>
      <input type="file" id="file" accept="image/*" style="margin-top:10px;width:100%;font-weight:700;color:#14502B">
      <label class="lbl" style="color:#14502B" for="char">Nombre del personaje</label>
      <input type="text" id="char" value="${esc(S.draft.char)}" maxlength="40" autocomplete="off">
      <label class="lbl" style="color:#14502B">¿A quién le toca tu regalo? (tu Secret Santa)</label>
      <div class="wrap" id="gifts"></div>
    </div>
    <button class="btn gold" id="save" data-act="save" style="width:100%">Guardar y esperar</button>
    <div id="msg"></div>`;
  patchUpload();
}

function patchUpload() {
  const g = $('#gifts'); if (!g) return;
  const others = plist().filter((p) => p.id !== S.pid);
  g.innerHTML = others.length
    ? others.map((p) => `<button class="chip${S.draft.giftee === p.id ? ' on' : ''}" data-act="gift" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')
    : '<span class="small" style="color:#14502B">Aún no hay más participantes. Esta lista se llena sola.</span>';
  if (S.draft.giftee && !others.find((p) => p.id === S.draft.giftee)) S.draft.giftee = '';
  validateSave();
}

function validateSave() {
  const b = $('#save'); if (!b) return;
  b.disabled = !(S.draft.photo && S.draft.char.trim() && S.draft.giftee);
}

async function save() {
  const b = $('#save'); b.disabled = true; b.textContent = 'Guardando...';
  try {
    await S.db.set(path(`photos/${S.pid}`), S.draft.photo);
    await S.db.update(path(`players/${S.pid}`), { charName: S.draft.char.trim(), giftee: S.draft.giftee, ready: true });
    S.edit = false; S.draft = null; S.key = '';
    render();
  } catch (e) {
    b.disabled = false; b.textContent = 'Guardar y esperar';
    $('#msg').innerHTML = '<div class="err">No se pudo guardar. Revisa tu conexión e inténtalo otra vez.</div>';
  }
}

function wait() {
  const pl = plist();
  const ready = pl.filter((p) => p.ready).length;
  const giftee = pl.find((p) => p.id === me().giftee);
  app.innerHTML = `${head()}
    <div class="center"><h2 style="font-size:32px">Sala de espera</h2><div class="small">${pl.length} jugadores · ${ready} tarjetas listas</div></div>
    <div class="players">${pl.map((p) => `<div class="pcard">${avatar(p.name, '', 40)}<b>${esc(p.name)}${p.id === S.pid ? ' (tú)' : ''}</b><span class="${p.ready ? 'ok' : 'no'}">${p.ready ? '¡Listo!' : 'Pendiente'}</span></div>`).join('')}</div>
    <div class="waithost panel center" role="status">${NOT_STARTED}</div>
    <div class="card center"><h2 style="font-size:26px">¡Tarjeta lista!</h2>
      ${giftee ? `<button class="btn gold" data-act="giftee" data-name="${esc(giftee.name)}" style="width:100%;margin-top:10px">Ver qué quiere ${esc(giftee.name)}</button>` : ''}
      <button class="btn ghost" data-act="edit" style="color:#14502B">Editar mi tarjeta</button></div>`;
}

// ---- juego ----
function question() {
  const meta = S.meta, pl = plist();
  const giver = G.giverOf(meta);
  const byId = Object.fromEntries(pl.map((p) => [p.id, p]));
  const opts = G.optionsFor(pl, meta);
  app.innerHTML = `${head(`<span class="small">Ronda ${G.roundOf(meta) + 1} de ${pl.length}</span>`)}
    <div class="center"><h2 style="font-size:30px">¿A quién representa?</h2></div>
    <div class="card" style="padding:12px">
      ${photoBox(photo(giver), 'width:100%;height:230px;border-radius:16px')}
      <div class="center fk" style="font-size:30px;margin-top:10px;font-weight:700">${esc(byId[giver]?.charName || '')}</div>
    </div>
    <div class="grid2">${opts.map((p, i) => `<button class="opt ${OPT_CLASS(i)}" data-act="vote" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>`;
}

async function vote(pick) {
  const round = G.roundOf(S.meta);
  if (S.voteLocal[vk(round)]) return;
  S.voteLocal[vk(round)] = true;
  const t = Math.min(60, (Date.now() - S.seenAt) / 1000);
  render();
  await S.db.set(path(`votes/${round}/${S.pid}`), { pick, t: Math.round(t * 10) / 10 });
}

function sent() {
  app.innerHTML = `${head()}<div class="center" style="margin-top:60px"><div style="font-size:72px">✅</div>
    <h2 style="font-size:34px">Respuesta enviada</h2><p class="small" style="font-size:18px">Esperando a los demás...</p></div>`;
}

function giverView() {
  const m = me();
  app.innerHTML = `${head()}<div class="center" style="margin-top:50px"><div style="font-size:72px">🎭</div>
    <h2 style="font-size:32px">Es tu turno</h2>
    <p class="small" style="font-size:17px">Tu personaje, <b style="color:#fff">${esc(m.charName)}</b>, está en la pantalla grande. Nadie debe decir quién es.</p>
    <p class="small" style="font-size:17px">Esperando a que los demás voten...</p></div>`;
}

function reveal() {
  const meta = S.meta, pl = plist();
  const info = G.revealInfo(pl, S.votes, meta);
  const mine = info.results.find((x) => x.pid === S.pid);
  let banner, bg = 'var(--red-s)';
  if (info.giver && info.giver.id === S.pid) { banner = '¡Tu personaje se reveló!'; bg = 'var(--blue)'; }
  else if (info.giftee && info.giftee.id === S.pid) { banner = '¡Eres tú! 🎁'; bg = 'var(--blue)'; }
  else if (!mine) banner = 'No alcanzaste a votar';
  else if (mine.ok) { banner = `¡Acertaste! <span class="pill" style="font-size:17px;margin-left:8px">+${mine.pts}</span>`; bg = '#1F6B3A'; }
  else banner = 'Esta vez no fue';
  const g = info.giver, t = info.giftee;
  app.innerHTML = `${head(`<span class="small">Ronda ${G.roundOf(meta) + 1}</span>`)}
    <div class="center"><span class="small" style="font-size:15px">${esc(g?.charName || '')}</span>
      <h2 style="font-size:28px">Regalo de ${esc(g?.name || '')} para:</h2></div>
    <div class="stage" style="height:210px">
      <div class="name"><span class="star av" style="width:68px;height:68px;border-color:var(--gold)">${photo(g?.id) ? `<img src="${photo(g.id)}" alt="">` : ''}</span>
        <span class="fk" style="font-weight:700;font-size:54px;line-height:1.05">${esc(t?.name || '')}</span>
        <span style="font-weight:800;font-size:15px;color:#5A5A5A">${esc(g?.charName || '')}</span></div>
      <div class="sus">${photoBox(photo(g?.id), 'width:130px;height:100%;flex:none')}
        <div><div class="fk" style="font-weight:700;font-size:28px;line-height:1.05">¿Quién será?</div>
        <div class="row" style="margin-top:12px"><i class="dot" style="width:14px;height:14px;background:#C62828"></i><i class="dot" style="width:14px;height:14px;background:#FFC943;animation-delay:.15s"></i><i class="dot" style="width:14px;height:14px;background:#1E5AA8;animation-delay:.3s"></i></div></div></div>
    </div>
    <div class="late row fk" style="background:${bg};border-radius:16px;padding:12px 16px;font-weight:600;font-size:21px">${banner}</div>
    <div class="late grid2">
      <div class="panel"><div class="fk" style="font-size:26px;font-weight:700;color:var(--gold)">${info.correct} de ${info.voters}</div><div class="small">acertaron</div></div>
      <div class="panel"><div class="fk" style="font-size:26px;font-weight:700;color:var(--gold)">${esc(info.fastest || '—')}</div><div class="small">fue más rápido</div></div>
    </div>
    <div class="waithost late center fk small" style="font-size:18px;margin-top:auto">Esperando al host...</div>`;
  $('#fx').innerHTML = confettiHtml(22);
  setTimeout(() => { $('#fx').innerHTML = ''; }, 6500);
}

function ownerPhotos() {
  return G.avatarOwners(S.players || {}, S.meta); // regalado -> dueño de la foto
}

function rankRows(rows, owners, newest) {
  return rows.map((r) => `<div class="rank${r.id === S.pid ? ' me' : ''}"><span class="fk" style="width:26px;font-weight:700;font-size:20px">${r.pos}</span>
    ${avatar(r.name, owners[r.id] ? photo(owners[r.id]) : '', 34, r.id === newest)}
    <span class="n">${esc(r.name)}</span><span class="fk" style="font-weight:700;font-size:19px">${r.pts}</span></div>`).join('');
}

function board() {
  const meta = S.meta, pl = plist();
  const rows = G.scoreboard(pl, S.votes, meta);
  const owners = ownerPhotos();
  const myRow = rows.find((r) => r.id === S.pid);
  app.innerHTML = `${head(`<span class="small">Ronda ${G.roundOf(meta) + 1} de ${pl.length}</span>`)}
    <div class="center"><h2 style="font-size:32px">Ranking</h2>
    <div class="small">Tu lugar: <b style="color:var(--gold)">${myRow ? myRow.pos : '-'}</b> · ${myRow ? myRow.pts : 0} pts</div></div>
    <div style="display:flex;flex-direction:column;gap:8px">${rankRows(rows, owners)}</div>
    <div class="waithost center fk small" style="font-size:18px;margin-top:auto">Esperando al host...</div>`;
}

function podium() {
  const pl = plist();
  const rows = G.scoreboard(pl, S.votes, { ...S.meta, phase: 'board' });
  const owners = ownerPhotos();
  const top = rows[0];
  app.innerHTML = `${head()}
    <div class="center"><div style="font-size:60px">🏆</div><h2 style="font-size:32px">¡Podio final!</h2>
    <div class="fk" style="font-size:26px;color:var(--gold)">Primer lugar: ${esc(top ? top.name : '')}</div></div>
    <div style="display:flex;flex-direction:column;gap:8px">${rankRows(rows, owners)}</div>`;
  $('#fx').innerHTML = confettiHtml(30);
  setTimeout(() => { $('#fx').innerHTML = ''; }, 6500);
}

// ---------------- controles del host en el celular ----------------
function paintHost() {
  if (S.loaded !== 31 || !S.room || S.tab !== 'game' || !S.meta || !S.players || !S.players[S.pid]) return;
  app.classList.toggle('ishost', isHost());
  const meta = S.meta, pl = plist();
  const lobby = meta.state !== 'play' && meta.state !== 'done';
  let h = '';
  if (!isHost()) {
    if (lobby) h = '<button class="btn ghost" data-host="claim" style="width:100%">Soy el host</button>';
  } else if (lobby) {
    const ready = pl.filter((p) => p.ready);
    if (!ready.find((p) => p.id === S.starter)) S.starter = ready[0] ? ready[0].id : '';
    const problem = checkCards(pl);
    h = `<div class="panel hostbox"><b>Controles del host · quién empieza</b>
      <div class="wrap">${ready.map((p) => `<button class="chip${p.id === S.starter ? ' on' : ''}" data-host="starter" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>
      ${problem ? `<div class="small">${esc(problem)}</div>` : ''}
      <button class="btn gold" data-host="start" ${problem ? 'disabled' : ''}>Empezar el juego</button></div>`;
  } else if (meta.state === 'done') {
    h = '<button class="btn gold" data-host="restart" style="width:100%">Jugar de nuevo</button>';
  } else if (meta.phase === 'reveal') {
    h = '<button class="btn gold late" data-host="board" style="width:100%">Ver ranking</button>';
  } else if (meta.phase === 'board') {
    const n = G.nextGiver(pl, meta);
    const last = G.orderOf(meta).length >= pl.length || !n;
    const name = (pl.find((p) => p.id === n) || {}).name || '';
    h = `<button class="btn gold" data-host="next" style="width:100%">${last ? 'Ver podio' : 'Siguiente: tarjeta de ' + esc(name)}</button>`;
  } else {
    const voters = G.votersFor(pl, meta);
    const rv = (S.votes && S.votes[G.roundOf(meta)]) || {};
    const got = voters.filter((p) => rv[p.id]).length;
    h = `<div class="panel hostbox center"><div class="small">Host: ${got}/${voters.length} votaron</div>
      <button class="btn ghost" data-host="reveal">Revelar ya (si alguien no vota)</button></div>`;
    autoReveal(got, voters.length);
  }
  let box = $('#hostctl');
  if (!box) { box = document.createElement('div'); box.id = 'hostctl'; app.appendChild(box); }
  // solo se reescribe si cambió, para no cortar un toque a medias
  if (box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; }
}

// Cuando todos votaron se revela solo, aunque la pantalla grande esté cerrada
let advancing = '';
function autoReveal(got, total) {
  const tag = S.meta.startedAt + ':' + G.roundOf(S.meta);
  if (!total || got < total || advancing === tag) return;
  advancing = tag;
  setTimeout(() => {
    if (S.meta && S.meta.state === 'play' && S.meta.phase === 'question' && S.meta.startedAt + ':' + G.roundOf(S.meta) === tag) act.reveal();
  }, 600);
}

async function hostClick(b) {
  const a = b.dataset.host;
  if (a === 'claim') {
    const pin = prompt('Escribe el PIN del host');
    if (!pin) return;
    if ((await G.hashPin(pin)) !== S.meta.pinHash) return alert('Ese PIN no coincide.');
    localStorage.setItem(ctlKey(), S.meta.pinHash);
    await S.db.update(path('meta'), { hostPid: S.pid });
    render();
  } else if (a === 'starter') { S.starter = b.dataset.id; paintHost(); }
  else { b.disabled = true; if (a === 'start') act.start(S.starter); else act[a](); }
}

// ---------------- eventos ----------------
app.addEventListener('click', (e) => {
  const w = e.target.closest('[data-w]'); if (w) return wish.click(w);
  const hb = e.target.closest('[data-host]'); if (hb) return hostClick(hb);
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act;
  if (a === 'join') join();
  else if (a === 'create-view') createView();
  else if (a === 'cancel-create') loginView();
  else if (a === 'create') create();
  else if (a === 'giftee') { S.tab = 'lists'; wish.open(b.dataset.name); render(); }
  else if (a === 'logout') logout();
  else if (a === 'gift') { S.draft.giftee = b.dataset.id; patchUpload(); }
  else if (a === 'save') save();
  else if (a === 'edit') { S.edit = true; S.draft = null; S.key = ''; render(); }
  else if (a === 'vote') vote(b.dataset.id);
});
app.addEventListener('input', (e) => {
  wish.input(e.target);
  if (e.target.id === 'char' && S.draft) { S.draft.char = e.target.value; validateSave(); }
});
app.addEventListener('change', async (e) => {
  if (e.target.id !== 'file' || !e.target.files[0]) return;
  try {
    S.draft.photo = await compressImage(e.target.files[0]);
    $('#prev').innerHTML = photoBox(S.draft.photo, 'width:100%;height:190px;border-radius:18px');
    validateSave();
  } catch (err) { $('#msg').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
});
app.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'name' && app.querySelector('[data-act="join"]')) join(); });

nav.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  wish.flush();
  if (b.dataset.tab === 'lists' && S.tab !== 'lists') wish.open();
  S.tab = b.dataset.tab; S.key = ''; app.innerHTML = '';
  render();
});

resume();
