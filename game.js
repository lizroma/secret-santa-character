// Lógica pura del juego (sin DOM): se usa igual en el celular y en la pantalla de la host.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const slug = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export async function hashPin(s) {
  if (globalThis.crypto?.subtle) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ps:' + s));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  let h = 0;
  for (const c of 'ps:' + s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return 'x' + h;
}

export const MAX_T = 20; // segundos que cuentan para el bono de rapidez

export function points(ok, t) {
  if (!ok) return 0;
  return 500 + Math.max(0, Math.round((500 * (MAX_T - t)) / MAX_T));
}

// players: objeto {id: {...}} de Firebase -> lista ordenada por llegada
export function playersList(players) {
  return Object.entries(players || {})
    .map(([id, p]) => ({ id, name: p.name || '?', ready: !!p.ready, charName: p.charName || '', giftee: p.giftee || '', joinedAt: p.joinedAt || 0 }))
    .sort((a, b) => a.joinedAt - b.joinedAt || a.name.localeCompare(b.name));
}

export const orderOf = (meta) => (meta && Array.isArray(meta.order) ? meta.order : (meta && meta.order ? Object.values(meta.order) : []));
export const roundOf = (meta) => (meta && meta.round) || 0;
export const giverOf = (meta) => orderOf(meta)[roundOf(meta)] || null;

// Regalos ya revelados (la ronda actual cuenta solo después de la votación)
export function revealedRounds(meta) {
  const order = orderOf(meta);
  const r = roundOf(meta);
  const upto = !meta || meta.state === 'done' || meta.phase !== 'question' ? r : r - 1;
  return order.slice(0, Math.max(0, upto + 1));
}

export function giftees(players, meta) {
  const map = {};
  for (const g of revealedRounds(meta)) if (players[g]) map[players[g].giftee] = g; // giftee -> quien lo representó
  return map;
}

// Opciones de voto: todos menos quien presenta y quienes ya salieron como regalados
export function optionsFor(plist, meta) {
  const giver = giverOf(meta);
  const done = giftees(Object.fromEntries(plist.map((p) => [p.id, p])), { ...meta, phase: 'question' });
  return plist.filter((p) => p.id !== giver && !done[p.id]);
}

export const votersFor = (plist, meta) => plist.filter((p) => p.id !== giverOf(meta));

export function nextGiver(plist, meta) {
  const order = orderOf(meta);
  const last = order[order.length - 1];
  const byId = Object.fromEntries(plist.map((p) => [p.id, p]));
  const g = last && byId[last] ? byId[last].giftee : null;
  if (g && byId[g] && !order.includes(g)) return g;
  const rest = plist.find((p) => !order.includes(p.id));
  return rest ? rest.id : null;
}

// Resultado de una ronda concreta: [{pid, pick, t, ok, pts}]
export function roundResult(plist, votes, meta, r) {
  const giver = orderOf(meta)[r];
  const byId = Object.fromEntries(plist.map((p) => [p.id, p]));
  const giftee = giver && byId[giver] ? byId[giver].giftee : null;
  const rv = (votes && votes[r]) || {};
  return plist
    .filter((p) => p.id !== giver && rv[p.id])
    .map((p) => {
      const v = rv[p.id];
      const ok = v.pick === giftee;
      return { pid: p.id, pick: v.pick, t: v.t || 0, ok, pts: points(ok, v.t || 0) };
    });
}

// Marcador acumulado hasta la última ronda revelada
export function scoreboard(plist, votes, meta) {
  const rows = Object.fromEntries(plist.map((p) => [p.id, { id: p.id, name: p.name, pts: 0, hits: 0, last: 0, lastOk: false }]));
  const rounds = revealedRounds(meta).length;
  const r0 = Math.max(0, rounds - 1);
  for (let r = 0; r < rounds; r++) {
    for (const x of roundResult(plist, votes, meta, r)) {
      const row = rows[x.pid];
      if (!row) continue;
      row.pts += x.pts;
      if (x.ok) row.hits += 1;
      if (r === r0) { row.last = x.pts; row.lastOk = x.ok; }
    }
  }
  const list = Object.values(rows).sort((a, b) => b.pts - a.pts || b.hits - a.hits || a.name.localeCompare(b.name));
  list.forEach((x, i) => { x.pos = i + 1; });
  return list;
}

// Datos del reveal de la ronda actual
export function revealInfo(plist, votes, meta) {
  const r = roundOf(meta);
  const giver = giverOf(meta);
  const byId = Object.fromEntries(plist.map((p) => [p.id, p]));
  const res = roundResult(plist, votes, meta, r);
  const hits = res.filter((x) => x.ok);
  const fast = hits.slice().sort((a, b) => a.t - b.t)[0];
  return {
    giver: byId[giver],
    giftee: byId[byId[giver]?.giftee],
    results: res,
    correct: hits.length,
    voters: Math.max(0, plist.length - 1),
    fastest: fast ? byId[fast.pid]?.name : '',
  };
}

// Avatares: quien ya salió como regalado usa la foto del personaje que le tocó
export function avatarOwners(players, meta) {
  return giftees(players, meta); // giftee -> giver (dueño de la foto)
}
