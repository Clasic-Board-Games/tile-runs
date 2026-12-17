import { COLORS, TILES, checkPlay, checkSet, orderSet, rackValue, type GameState } from '@tileruns/rules';
import type { Ctx } from './table.js';
import { $, esc } from './ui.js';

export const AV_GAME = 'tileruns';

interface Hooks { get(): Ctx | null; act(a: object): void; render(): void; burst(text: string, delay?: number): void }
let H: Hooks;

/** Your working copy of the table during your turn. Nothing is sent until you press Done. */
let work: number[][] | null = null;
let workKey = '';
let sel = new Set<number>();
let sortBy: 'color' | 'number' = 'color';
let shown = '';

export function reset() { work = null; workKey = ''; sel = new Set(); shown = ''; }

const INK = ['#d62828', '#1d4ed8', '#c77700', '#1f2937'];
const SHAPE = ['<circle cx="6" cy="6" r="4.5"/>', '<rect x="1.5" y="1.5" width="9" height="9"/>', '<path d="M6 1l5.5 10h-11z"/>', '<path d="M6 .5l5.5 5.5-5.5 5.5-5.5-5.5z"/>'];

function tileHtml(id: number, c: Ctx, cls = '') {
  const t = TILES[id];
  const face = t.joker
    ? '<svg class="jk" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#f59e0b"/><circle cx="8.5" cy="10" r="1.6" fill="#1f2937"/><circle cx="15.5" cy="10" r="1.6" fill="#1f2937"/><path d="M7 14.5q5 5 10 0" stroke="#1f2937" stroke-width="2" fill="none" stroke-linecap="round"/></svg>'
    : `<b style="color:${INK[t.c]}">${t.n}</b>${c.help ? `<svg class="sh" viewBox="0 0 12 12" fill="${INK[t.c]}">${SHAPE[t.c]}</svg>` : ''}`;
  return `<button class="tl${sel.has(id) ? ' sel' : ''}${cls}" data-t="${id}" aria-label="${t.joker ? 'Joker' : `${COLORS[t.c]} ${t.n}`}">${face}</button>`;
}

const tableKey = (c: Ctx) => `${c.v.round}:${c.v.table.map(s => s.join('.')).join('|')}:${c.v.you?.rack.join('.')}`;

function rackNow(c: Ctx): number[] {
  const rack = c.v.you?.rack ?? [];
  if (!work) return rack;
  const placed = new Set(work.flat());
  return rack.filter(id => !placed.has(id));
}

function sorted(ids: number[]) {
  const k = (id: number) => { const t = TILES[id]; if (t.joker) return 9999; return sortBy === 'color' ? t.c * 100 + t.n : t.n * 10 + t.c; };
  return ids.slice().sort((a, b) => k(a) - k(b) || a - b);
}

/** Check the working table the same way the server will. */
function localCheck(c: Ctx): { ok: boolean; error?: string } {
  if (!work || c.me === null) return { ok: false };
  const fake = { table: c.v.table, racks: [] as number[][], melded: c.v.players.map(p => p.melded), rules: c.v.rules } as unknown as GameState;
  fake.racks[c.me] = c.v.you!.rack;
  const r = checkPlay(fake, c.me, work.filter(s => s.length));
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

export function renderBoard(c: Ctx) {
  const { v, me } = c;
  const mine = c.myTurn && v.phase.k === 'turn';
  if (!mine) { work = null; sel.clear(); }
  else if (tableKey(c) !== workKey) { work = v.table.map(s => s.slice()); workKey = tableKey(c); sel.clear(); }
  const host = $('#board');
  const box = host.getBoundingClientRect();
  const rack = sorted(rackNow(c));
  const perRow = Math.max(10, Math.ceil(rack.length / 2));
  const tw = Math.floor(Math.max(26, Math.min(56, (box.width - 40) / (perRow + 1), box.height / 9)));
  const sets = work ?? v.table;
  const fresh = new Set(v.lastPlay && v.lastPlay.seat !== me ? v.lastPlay.tiles : []);
  const own = new Set(c.v.you?.rack ?? []);
  const setsHtml = sets.map((s, i) => {
    if (!s.length) return '';
    const ch = checkSet(s);
    const order = ch.ok ? orderSet(s) : s;
    return `<div class="set${ch.ok ? '' : ' bad'}${mine && sel.size ? ' target' : ''}" data-set="${i}">${order.map(id => tileHtml(id, c, (own.has(id) && work ? ' new' : '') + (fresh.has(id) ? ' fresh' : ''))).join('')}</div>`;
  }).join('');
  const newZone = mine ? `<button class="set newset${sel.size ? ' target' : ''}" data-set="new">${sel.size ? 'Make a new group here' : 'Tap tiles, then tap a group or here'}</button>` : '';
  const empty = !sets.some(s => s.length) && !mine ? '<p class="note emptyt">The table is empty. Runs and sets go here.</p>' : '';
  const rackHtml = me === null ? '' : `<div class="rackwrap private"><div class="rack${mine && sel.size && [...sel].some(id => !own.has(id) || !rack.includes(id)) ? ' target' : ''}" data-rack="1">${rack.map(id => tileHtml(id, c)).join('')}</div>
    <div class="racktools"><button data-sort="color" class="${sortBy === 'color' ? 'on' : ''}">Sort by colour</button><button data-sort="number" class="${sortBy === 'number' ? 'on' : ''}">Sort by number</button><span class="note">${rack.length} tiles · ${rackValue(rack)} points</span></div></div>`;
  host.innerHTML = `<div class="trb" style="--tw:${tw}px"><div class="felt">${setsHtml}${newZone}${empty}</div>${rackHtml}</div>`;
  // Buttons
  const acts: string[] = [];
  if (mine) {
    const changed = JSON.stringify(work) !== JSON.stringify(v.table);
    const chk = changed ? localCheck(c) : { ok: false };
    const meldNote = !v.players[me!].melded && v.rules.meld ? `<span class="hint">First play: ${v.rules.meld}+ points from your rack</span>` : '';
    acts.push(meldNote);
    if (changed) acts.push('<button data-a="undo">Put it all back</button>', `<button data-a="done" class="go" ${chk.ok ? '' : 'disabled'} title="${esc(chk.error ?? '')}">Done</button>`);
    else acts.push(`<button data-a="draw" class="go">${v.pool ? 'Draw a tile' : 'Pass'}</button>`);
    if (changed && !chk.ok && chk.error) acts.unshift(`<span class="hint bad">${esc(chk.error)}</span>`);
  }
  $('#acts').innerHTML = acts.join('');
  // Between rounds
  const pop = $('#pop');
  let html = '';
  const ph = v.phase;
  if (ph.k === 'roundEnd') {
    const ready = me !== null && ph.ready[me];
    html = `<div class="box"><b class="t">${esc(c.nameOf(ph.winner))} ${ph.winner === me ? 'win' : 'wins'} round ${v.round}!</b>
      <p>${v.players.map((p, i) => `${esc(c.nameOf(i))} <b>${ph.points[i] >= 0 ? '+' : ''}${ph.points[i]}</b> (${p.score})`).join(' · ')}</p>
      ${me === null ? '' : ready ? '<p class="note">Waiting for the others…</p>' : '<button class="pri" data-next="1">Next round</button>'}</div>`;
    if (shown !== `r${v.round}`) { shown = `r${v.round}`; H.burst('RACK EMPTY!'); }
  }
  if (ph.k === 'over' && shown !== 'over') { shown = 'over'; H.burst(v.final?.find(f => f.place === 1)?.seat === me ? 'YOU WIN!' : 'GOOD GAME'); }
  if (pop.dataset.html !== html) { pop.innerHTML = html; pop.dataset.html = html; }
  pop.hidden = !html;
}

export function turnText(c: Ctx) {
  const { v, me } = c;
  if (v.phase.k === 'roundEnd') return `ROUND ${v.round} OVER`;
  if (me === null || v.cur !== me) return `${v.players[v.cur].name.toUpperCase()}'S TURN`;
  return sel.size ? 'TAP A GROUP TO MOVE THEM' : 'YOUR TURN: PLAY TILES OR DRAW';
}

export function seatNote(c: Ctx, i: number) {
  const p = c.v.players[i];
  return `${p.rackCount} tiles${p.melded ? '' : c.v.rules.meld ? ' · not opened' : ''}`;
}

export function scoreHtml(c: Ctx) {
  const { v } = c;
  return `<span>${v.ladder ? `Ranked · ${v.ladder === 'duel' ? 'Duel' : 'Table'}` : 'Casual'}</span><b>${v.pool} in the pool</b>${v.rules.rounds > 1 ? `<span>Round ${v.round} of ${v.rules.rounds}</span>` : ''}`;
}

export function resultCols(c: Ctx) {
  const { v } = c;
  return {
    head: v.rules.rounds > 1 ? ['Points', 'Tiles left'] : ['Tiles left', 'Points left'],
    cells: (seat: number) => {
      const r = v.racks?.[seat] ?? [];
      return v.rules.rounds > 1 ? [String(v.players[seat].score), String(r.length)] : [String(r.length), String(rackValue(r))];
    },
  };
}

function moveSelected(c: Ctx, to: number | 'new' | 'rack') {
  if (!work) return;
  const own = new Set(c.v.you?.rack ?? []);
  const ids = [...sel];
  if (to === 'rack') {
    // Only tiles from your own rack can go back to it.
    const back = ids.filter(id => own.has(id));
    if (back.length < ids.length) H.burst('TABLE TILES STAY ON THE TABLE');
    work = work.map(s => s.filter(id => !back.includes(id)));
    back.forEach(id => sel.delete(id));
  } else {
    work = work.map(s => s.filter(id => !ids.includes(id)));
    if (to === 'new') work.push(ids);
    else work[to].push(...ids);
    sel.clear();
  }
  work = work.filter(s => s.length);
  H.render();
}

export function initBoard(h: Hooks) {
  H = h;
  const host = $('#board');
  host.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const c = H.get();
    if (!c) return;
    const sb = t.closest<HTMLElement>('[data-sort]');
    if (sb) { sortBy = sb.dataset.sort as any; H.render(); return; }
    if (!work || !c.myTurn) return;
    const tl = t.closest<HTMLElement>('[data-t]');
    const zone = t.closest<HTMLElement>('[data-set],[data-rack]');
    if (tl) {
      const id = +tl.dataset.t!;
      const inSet = tl.closest<HTMLElement>('[data-set]');
      // Tapping a tile in a group while you hold a selection from elsewhere moves the selection there.
      if (sel.size && !sel.has(id) && inSet && ![...sel].some(x => work!.some((s, i) => String(i) === inSet.dataset.set && s.includes(x)))) { moveSelected(c, +inSet.dataset.set!); return; }
      if (sel.has(id)) sel.delete(id); else sel.add(id);
      H.render();
      return;
    }
    if (zone && sel.size) {
      if (zone.dataset.rack) moveSelected(c, 'rack');
      else moveSelected(c, zone.dataset.set === 'new' ? 'new' : +zone.dataset.set!);
    }
  });
  $('#acts').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    const c = H.get();
    if (!b || !c) return;
    if (b.dataset.a === 'undo') { work = c.v.table.map(s => s.slice()); sel.clear(); H.render(); }
    else if (b.dataset.a === 'draw') H.act({ t: 'draw' });
    else if (b.dataset.a === 'done' && work) H.act({ t: 'play', sets: work.filter(s => s.length) });
  });
  $('#pop').addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-next]')) H.act({ t: 'next' }); });
}
