// Pantalla del host (se proyecta). El host no juega desde aquí: controla el avance y puede entrar como participante desde su celular.
import { createDb } from './data.js';
import * as G from './game.js';
import { $, photoBox, avatar, OPT_CLASS, confettiHtml } from './common.js';

const { esc, slug } = G;
const SESSION = 'pj_host';
const S = { db: null, room: '', meta: null, players: null, votes: null, photos: null, loaded: 0, key: '', starter: '', unsubs: [], advancing: '' };
const app = $('#app');
const path = (p) => `rooms/${S.room}/${p}`;
const plist = () => G.playersList(S.players);
const photo = (pid) => (S.photos && S.photos[pid]) || '';

// ---------------- entrada ----------------
function login(msg = '') {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SESSION)) || {}; } catch { /* nada */ }
  app.innerHTML = `<div class="view" style="align-items:center;justify-content:center">
    <div style="width:min(520px,92vw)">
    <div class="center"><span class="hostpill">📽️ Modo host · Pantalla de proyección</span></div>
    <h1 class="center" style="font-size:clamp(36px,9vw,54px);margin-top:10px">Secret Santa Character</h1>
    <div class="center fk" style="font-size:22px;color:var(--gold)">Match persona con personaje</div>
    <div class="card" style="margin-top:14px">
      <label class="lbl" style="color:#14502B" for="room">Código de sala</label><input type="text" id="room" value="${esc(saved.room || '')}" placeholder="ej. equipo-diseno" autocomplete="off">
      <label class="lbl" style="color:#14502B" for="pin">PIN del host</label><input type="password" id="pin" value="${esc(saved.pin || '')}" autocomplete="off">
      ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
      <button class="btn" id="go" style="width:100%;margin-top:18px">Abrir sala</button></div>
    <p class="center small" style="font-size:16px;margin-top:14px">La primera vez, el PIN crea la sala; después sirve para volver a entrar.</p></div></div>`;
  $('#go').onclick = open;
  $('#pin').onkeydown = (e) => { if (e.key === 'Enter') open(); };
}

async function open() {
  const room = slug($('#room').value), pin = $('#pin').value;
  if (!room || pin.length < 3) return login('Escribe un código de sala y un PIN de al menos 3 caracteres.');
  S.db = S.db || (await createDb());
  const h = await G.hashPin(pin);
  const meta = await S.db.get(`rooms/${room}/meta`);
  if (meta && meta.pinHash && meta.pinHash !== h) return login('Ese PIN no coincide con el de la sala.');
  if (!meta || !meta.pinHash) await S.db.set(`rooms/${room}/meta`, { pinHash: h, state: 'lobby' });
  localStorage.setItem(SESSION, JSON.stringify({ room, pin }));
  S.room = room;
  S.unsubs.forEach((u) => u()); S.unsubs = []; S.loaded = 0;
  ['meta', 'players', 'votes', 'photos'].forEach((n, i) => S.unsubs.push(S.db.on(path(n), (v) => { S[n] = v; S.loaded |= 1 << i; render(); })));
}

const setMeta = (patch) => S.db.set(path('meta'), { ...(S.meta || {}), ...patch });

// ---------------- acciones del host ----------------
function checkCards(pl) {
  if (pl.length < 3) return 'Se necesitan al menos 3 participantes.';
  if (pl.some((p) => !p.ready)) return 'Faltan tarjetas por subir.';
  const gifts = pl.map((p) => p.giftee);
  if (new Set(gifts).size !== pl.length || pl.some((p) => p.giftee === p.id)) return 'Hay elecciones repetidas: pide a todos que revisen a quién le toca su regalo.';
  return '';
}

const startGame = () => setMeta({ state: 'play', order: [S.starter], round: 0, phase: 'question', startedAt: Date.now() });
const forceReveal = () => setMeta({ phase: 'reveal' });
const toBoard = () => setMeta({ phase: 'board' });
async function next() {
  const pl = plist();
  const n = G.nextGiver(pl, S.meta);
  const order = G.orderOf(S.meta);
  if (!n || order.length >= pl.length) return setMeta({ state: 'done', phase: 'board' });
  return setMeta({ order: [...order, n], round: order.length, phase: 'question' });
}
async function restart() {
  await S.db.remove(path('votes'));
  const { pinHash, hostPid = null, date = null, budget = null } = S.meta;
  await S.db.set(path('meta'), { pinHash, hostPid, date, budget, state: 'lobby' });
}
const removePlayer = async (id) => { await S.db.remove(path(`players/${id}`)); await S.db.remove(path(`photos/${id}`)); await S.db.remove(path(`wishlists/${id}`)); };

// ---------------- render ----------------
function leaveRoom(msg) {
  S.unsubs.forEach((u) => u()); S.unsubs = []; S.room = ''; S.key = ''; S.loaded = 0; S.meta = null;
  login(msg);
}
async function deleteRoom() {
  if (!confirm('¿Eliminar la sala? Se borran las listas, tarjetas y puntos. No se puede deshacer.')) return;
  const room = S.room;
  leaveRoom('Sala eliminada.');
  await S.db.remove(`rooms/${room}`);
}

function render() {
  if (S.loaded !== 15 || !S.room) return;
  if (!S.meta || !S.meta.pinHash) return leaveRoom('La sala se eliminó.');
  const meta = S.meta || {};
  const pl = plist();
  const round = G.roundOf(meta);

  // avance automático: cuando todos votaron
  if (meta.state === 'play' && meta.phase === 'question') {
    const voters = G.votersFor(pl, meta);
    const rv = (S.votes && S.votes[round]) || {};
    const got = voters.filter((p) => rv[p.id]).length;
    const tag = meta.startedAt + ':' + round;
    if (voters.length > 0 && got >= voters.length && S.advancing !== tag) { S.advancing = tag; setTimeout(forceReveal, 600); }
  }

  let view = meta.state === 'done' ? 'podium' : meta.state === 'play' ? (meta.phase === 'reveal' ? 'reveal' : meta.phase === 'board' ? 'board' : 'question') : 'lobby';
  const key = view + ':' + round + ':' + (meta.startedAt || 0);
  if (key === S.key) {
    if (view === 'question') return patchQuestion();
    if (view === 'reveal' || view === 'board' || view === 'podium') return;
  }
  S.key = key;
  ({ lobby, question, reveal, board, podium })[view]();
}

const top = (right = '') => `<div class="top"><div class="row" style="gap:14px"><span class="fk" style="font-weight:700;font-size:28px">Secret Santa Character</span><span class="pill">Sala ${esc(S.room)}</span></div><span class="fk" style="font-weight:600;font-size:26px;color:var(--muted)">${right}</span></div>`;

function inviteUrl() {
  const u = new URL('index.html', location.href);
  u.search = '?sala=' + encodeURIComponent(S.room);
  return u.href;
}

function lobby() {
  const pl = plist();
  const ready = pl.filter((p) => p.ready);
  if (!ready.find((p) => p.id === S.starter)) S.starter = ready[0] ? ready[0].id : '';
  const problem = checkCards(pl);
  const starterName = (pl.find((p) => p.id === S.starter) || {}).name || '';
  app.innerHTML = `${top()}
    <div class="view lobby">
      <div class="intro">
        <h1>Secret Santa Character</h1>
        <div class="fk" style="font-size:clamp(20px,2.2vw,32px);color:var(--gold)">Match persona con personaje</div>
        <div class="card">
          <div style="font-weight:800;font-size:18px">Entra desde tu celular con el código</div>
          <div class="fk code">${esc(S.room)}</div>
          <div class="row" style="gap:16px;margin-top:8px">
            <div id="qr" aria-label="Código QR para entrar a la sala"></div>
            <button class="btn blue" id="copy" style="height:40px;font-size:15px">Copiar enlace</button>
          </div>
        </div>
      </div>
      <div class="right">
        <div class="phead"><h2>Jugadores</h2><span class="small">${pl.length} jugadores · ${ready.length} tarjetas listas</span></div>
        <div class="players">${pl.map((p) => `<div class="pcard">${avatar(p.name, '', 40)}<b>${esc(p.name)}</b>
          <span class="${p.ready ? 'ok' : 'no'}">${p.ready ? '¡Listo!' : 'Pendiente'}</span>
          <button class="rm" data-rm="${esc(p.id)}" aria-label="Quitar a ${esc(p.name)}">✕</button></div>`).join('') || '<div class="small" style="font-size:18px">Todavía no entra nadie.</div>'}</div>
        <div class="panel"><div class="fk" style="font-weight:600;font-size:22px;margin-bottom:10px">Host: elige quién empieza</div>
          <div class="starters">${ready.map((p) => `<button class="chip${p.id === S.starter ? ' on' : ''}" data-starter="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>
          ${problem ? `<div class="small" style="margin-top:10px;font-size:16px">${esc(problem)}</div>` : ''}
          <button class="btn gold" id="start" style="margin-top:12px;width:100%" ${problem ? 'disabled' : ''}>Empezar${starterName ? ' con ' + esc(starterName) : ''}</button></div>
        <button class="btn ghost" id="delroom">Eliminar sala</button>
      </div>
    </div>`;
  try { const q = window.qrcode(0, 'M'); q.addData(inviteUrl()); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); const sv = $('#qr svg'); sv.setAttribute('width', '100%'); sv.setAttribute('height', '100%'); } catch { /* sin QR */ }
  $('#copy').onclick = () => { navigator.clipboard?.writeText(inviteUrl()); $('#copy').textContent = '¡Copiado!'; };
  $('#start').onclick = startGame;
  $('#delroom').onclick = deleteRoom;
}

function question() {
  const meta = S.meta, pl = plist();
  const giver = G.giverOf(meta);
  const byId = Object.fromEntries(pl.map((p) => [p.id, p]));
  const opts = G.optionsFor(pl, meta);
  app.innerHTML = `${top(`Ronda ${G.roundOf(meta) + 1} de ${pl.length}`)}
    <div class="view">
      <div class="row" style="justify-content:space-between"><h2 style="font-size:46px">¿A quién representa?</h2><span class="pill" id="pill" style="font-size:20px"></span></div>
      <div class="row q-row" style="gap:28px;align-items:stretch;flex:1;min-height:0">
        <div class="card q-card" style="width:min(460px,40vw);flex:none;display:flex;flex-direction:column;gap:10px;padding:14px">
          ${photoBox(photo(giver), 'flex:1;min-height:240px;border-radius:20px')}
          <div class="small" style="color:#14502B;text-align:center;font-size:16px">Tarjeta de ${esc(byId[giver]?.name || '')}</div>
          <div class="fk center" style="font-weight:700;font-size:36px;text-align:center">${esc(byId[giver]?.charName || '')}</div></div>
        <div class="q-tiles" style="flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;align-content:center">
          ${opts.map((p, i) => `<div class="tile ${OPT_CLASS(i)}">${esc(p.name)}</div>`).join('')}</div>
      </div>
      <div style="text-align:right"><button class="btn ghost" id="force">Revelar ya (si alguien no vota)</button></div>
    </div>`;
  $('#force').onclick = forceReveal;
  patchQuestion();
}

function patchQuestion() {
  const pill = $('#pill'); if (!pill) return;
  const voters = G.votersFor(plist(), S.meta);
  const rv = (S.votes && S.votes[G.roundOf(S.meta)]) || {};
  pill.textContent = `${voters.filter((p) => rv[p.id]).length}/${voters.length} votaron`;
}

function reveal() {
  const meta = S.meta, pl = plist();
  const info = G.revealInfo(pl, S.votes, meta);
  const g = info.giver, t = info.giftee;
  app.innerHTML = `${top(`Ronda ${G.roundOf(meta) + 1} de ${pl.length}`)}
    <div class="view">
      <h2 style="font-size:48px">Regalo de ${esc(g?.name || '')} para:</h2>
      <div class="stage" style="flex:1;min-height:300px">
        <div class="name" style="border-width:8px;border-radius:40px">
          <span class="star av" style="width:130px;height:130px;border-width:5px">${photo(g?.id) ? `<img src="${photo(g.id)}" alt="">` : ''}</span>
          <span class="bigname">${esc(t?.name || '')}</span>
          <span style="font-weight:800;font-size:28px;color:#5A5A5A">Personaje: ${esc(g?.charName || '')}</span></div>
        <div class="sus" style="border-width:8px;border-radius:40px;gap:56px;padding:34px">
          ${photoBox(photo(g?.id), 'width:min(380px,32vw);height:100%;flex:none;border-width:6px;border-radius:24px')}
          <div><div class="fk" style="font-weight:700;font-size:clamp(50px,8vw,100px);line-height:1">¿Quién será?</div>
          <div class="row" style="gap:20px;margin-top:26px"><i class="dot" style="width:28px;height:28px;background:#C62828"></i><i class="dot" style="width:28px;height:28px;background:#FFC943;animation-delay:.15s"></i><i class="dot" style="width:28px;height:28px;background:#1E5AA8;animation-delay:.3s"></i></div></div></div>
      </div>
      <div class="late" style="text-align:right"><button class="btn" id="rank" style="height:54px">Ver ranking</button></div>
    </div>`;
  $('#rank').onclick = toBoard;
  $('#fx').innerHTML = confettiHtml(34);
  setTimeout(() => { $('#fx').innerHTML = ''; }, 6500);
}

function ownerPhotos() { return G.avatarOwners(S.players || {}, S.meta); }

function rankTable(rows, owners, newest) {
  return rows.map((r) => `<div class="row panel rrow" style="height:50px;padding:0 20px;gap:12px;${r.pos === 1 ? 'background:var(--gold);color:#3A2A00' : ''}">
    <span class="fk" style="width:44px;font-weight:700;font-size:24px">${r.pos}</span>
    ${avatar(r.name, owners[r.id] ? photo(owners[r.id]) : '', 38, r.id === newest)}
    <span class="fk" style="flex:1;font-weight:600;font-size:24px">${esc(r.name)}</span>
    <span class="hits" style="font-weight:800;font-size:18px;width:90px;text-align:right">${r.hits} ${r.hits === 1 ? 'acierto' : 'aciertos'}</span>
    <span class="fk" style="font-weight:700;font-size:24px;width:100px;text-align:right">${r.pts}</span></div>`).join('');
}

function board() {
  const meta = S.meta, pl = plist();
  const rows = G.scoreboard(pl, S.votes, meta);
  const info = G.revealInfo(pl, S.votes, meta);
  const n = G.nextGiver(pl, meta);
  const last = G.orderOf(meta).length >= pl.length || !n;
  const nextName = (pl.find((p) => p.id === n) || {}).name || '';
  app.innerHTML = `${top(`Ronda ${G.roundOf(meta) + 1} de ${pl.length}`)}
    <div class="view board" style="flex-direction:row;gap:36px">
      <div style="flex:1.5;display:flex;flex-direction:column;gap:8px;min-width:0"><div class="row" style="align-items:baseline;gap:16px"><h2 style="font-size:46px">Ranking</h2><span class="small">Certeza y rapidez</span></div>
        ${rankTable(rows, ownerPhotos(), info.giftee?.id)}</div>
      <div style="flex:1;display:flex;flex-direction:column;gap:14px;justify-content:center">
        <div class="grid2"><div class="panel"><div class="fk" style="font-weight:700;font-size:44px;color:var(--gold)">${info.correct} de ${info.voters}</div><div class="small" style="font-size:16px">acertaron</div></div>
          <div class="panel"><div class="fk" style="font-weight:700;font-size:44px;color:var(--gold)">${esc(info.fastest || '—')}</div><div class="small" style="font-size:16px">fue más rápido</div></div></div>
        ${last ? '' : `<div class="card center"><div class="small" style="color:#14502B">Siguiente tarjeta</div><div class="fk" style="font-weight:700;font-size:44px">${esc(nextName)}</div></div>`}
        <button class="btn" id="next" style="height:60px;font-size:24px">${last ? 'Ver podio' : `Siguiente: tarjeta de ${esc(nextName)}`}</button></div>
    </div>`;
  $('#next').onclick = next;
}

function podium() {
  const pl = plist();
  const rows = G.scoreboard(pl, S.votes, { ...S.meta, phase: 'board' });
  const owners = ownerPhotos();
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  const h = { 1: 240, 2: 170, 3: 120 };
  app.innerHTML = `${top('¡Terminamos!')}
    <div class="view"><h2 style="font-size:54px">Podio final</h2>
      <div class="row" style="justify-content:center;align-items:flex-end;gap:22px;flex:1">
        ${order.map((r) => `<div class="center" style="width:min(260px,28vw)">${avatar(r.name, owners[r.id] ? photo(owners[r.id]) : '', 80)}
          <div class="fk" style="font-weight:700;font-size:34px;margin:6px 0">${esc(r.name)}</div>
          <div style="height:${h[r.pos]}px;border-radius:18px 18px 0 0;background:${r.pos === 1 ? 'var(--gold)' : r.pos === 2 ? 'var(--cream)' : '#E0A36B'};color:#3A2A00;display:flex;flex-direction:column;align-items:center;justify-content:center">
            <div class="fk" style="font-weight:700;font-size:56px">${r.pos}</div><div class="fk" style="font-weight:600;font-size:22px">${r.pts} pts</div></div></div>`).join('')}</div>
      <div class="wrap" style="justify-content:center">${rows.slice(3).map((r) => `<span class="panel fk" style="font-size:20px">${r.pos}. ${esc(r.name)} · ${r.pts}</span>`).join('')}</div>
      <div class="center"><button class="btn gold" id="again">Jugar de nuevo</button></div></div>`;
  $('#again').onclick = restart;
  $('#fx').innerHTML = confettiHtml(40);
  setTimeout(() => { $('#fx').innerHTML = ''; }, 6500);
}

app.addEventListener('click', (e) => {
  const st = e.target.closest('[data-starter]'); if (st) { S.starter = st.dataset.starter; S.key = ''; return render(); }
  const rm = e.target.closest('[data-rm]');
  if (rm && confirm('¿Quitar a este participante de la sala?')) removePlayer(rm.dataset.rm);
});

login();
