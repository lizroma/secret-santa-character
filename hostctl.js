// Acciones del host: las usan la pantalla grande (host.js) y el celular del host (app.js).
import * as G from './game.js';

export function checkCards(pl) {
  if (pl.length < 3) return 'Se necesitan al menos 3 participantes.';
  const missing = pl.filter((p) => !p.ready);
  if (missing.length) return 'Falta la tarjeta de: ' + missing.map((p) => p.name).join(', ') + '.';
  const gifts = pl.map((p) => p.giftee);
  if (new Set(gifts).size !== pl.length || pl.some((p) => p.giftee === p.id)) return 'Hay elecciones repetidas: pide a todos que revisen a quién le toca su regalo.';
  return '';
}

export function hostActions(S, path) {
  const setMeta = (patch) => S.db.set(path('meta'), { ...(S.meta || {}), ...patch });
  return {
    start: (starter) => setMeta({ state: 'play', order: [starter], round: 0, phase: 'question', startedAt: Date.now() }),
    reveal: () => setMeta({ phase: 'reveal' }),
    board: () => setMeta({ phase: 'board' }),
    next() {
      const pl = G.playersList(S.players);
      const n = G.nextGiver(pl, S.meta);
      const order = G.orderOf(S.meta);
      if (!n || order.length >= pl.length) return setMeta({ state: 'done', phase: 'board' });
      return setMeta({ order: [...order, n], round: order.length, phase: 'question' });
    },
    async restart() {
      const { pinHash, hostPid = null, date = null, budget = null } = S.meta;
      await S.db.remove(path('votes'));
      await S.db.set(path('meta'), { pinHash, hostPid, date, budget, state: 'lobby' });
    },
  };
}
