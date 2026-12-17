import type { BotLevel } from './kit.js';
import { checkPlay, type Action, type GameState } from './engine.js';
import { TILES, checkSet } from './tiles.js';

/**
 * The bots think in tile types (colour and number; 52 types plus jokers), which keeps the search small, then turn
 * the answer back into tile ids. -1 in a set is a joker.
 */
type TSet = number[];
const J = -1;
const typeOf = (id: number) => (TILES[id].joker ? J : TILES[id].c * 13 + TILES[id].n - 1);

function setValue(set: TSet): number {
  const real = set.filter(t => t !== J);
  if (!real.length) return 0;
  const isGroup = real.every(t => t % 13 === real[0] % 13) && set.length <= 4 && new Set(real.map(t => Math.floor(t / 13))).size === real.length;
  if (isGroup) return (real[0] % 13 + 1) * set.length;
  // Runs are generated in order, so position k stands for the first real number minus its index, plus k.
  const i = set.findIndex(t => t !== J), lo = (set[i] % 13 + 1) - i;
  return set.reduce((a, _, k) => a + lo + k, 0);
}

/** Every run or group that uses type t, given what is still available. Jokers only fill gaps. */
function candidates(t: number, avail: number[], jokers: number, maxLen: number): TSet[] {
  const out: TSet[] = [];
  const c = Math.floor(t / 13), n = t % 13 + 1;
  // Runs of colour c through n.
  for (let lo = Math.max(1, n - maxLen + 1); lo <= n; lo++) {
    for (let hi = Math.max(n, lo + 2); hi <= Math.min(13, lo + maxLen - 1); hi++) {
      const set: TSet = []; let need = 0, ok = true;
      const used = new Map<number, number>();
      for (let k = lo; k <= hi; k++) {
        const ty = c * 13 + k - 1;
        const left = avail[ty] - (used.get(ty) ?? 0);
        if (left > 0) { set.push(ty); used.set(ty, (used.get(ty) ?? 0) + 1); } else { set.push(J); need++; }
        if (need > jokers) { ok = false; break; }
      }
      if (ok && set.includes(t)) out.push(set);
    }
  }
  // Groups of number n with colour c.
  const others = [0, 1, 2, 3].filter(x => x !== c && avail[x * 13 + n - 1] > 0);
  const subsets: number[][] = [[]];
  for (const o of others) for (const s of subsets.slice()) subsets.push([...s, o]);
  for (const sub of subsets) {
    const real = [c, ...sub];
    if (real.length > 4) continue;
    for (const size of [3, 4]) {
      const jk = size - real.length;
      if (jk < 0 || jk > jokers) continue;
      out.push([...real.map(x => x * 13 + n - 1), ...Array(jk).fill(J)]);
    }
  }
  return out.sort((a, b) => b.length - a.length);
}

interface Best { sets: TSet[]; score: number }

/**
 * Find sets covering every required type (the table must stay whole), then as many extra tiles as possible.
 * score: tiles from the rack (or points, for a first meld). Stops after `budget` steps.
 */
function solve(avail: number[], jokers: number, required: number[], budget: number, byValue: boolean, maxLen: number, jokerReq = 0): Best | null {
  const reqTotal = required.reduce((x, y) => x + y, 0);
  const req = required.slice();
  let best: Best | null = null, steps = 0;
  const chosen: TSet[] = [];
  const skip = new Array(52).fill(0);
  const rec = (jk: number) => {
    if (++steps > budget) return;
    let t = req.findIndex(x => x > 0);
    const mustCover = t >= 0;
    if (!mustCover) {
      // The whole table is placed: score this, then try to place more rack tiles.
      const placed = chosen.reduce((x, st) => x + st.length, 0) - reqTotal;
      const score = byValue ? chosen.reduce((x, st) => x + setValue(st), 0) : placed;
      if ((jokers - jk >= jokerReq) && (!best || score > best.score)) best = { sets: chosen.map(st => st.slice()), score };
      t = avail.findIndex((x, i) => x - skip[i] > 0);
      if (t < 0) return;
    }
    const view = mustCover ? avail : avail.map((x, i) => x - skip[i]);
    for (const set of candidates(t, view, jk, maxLen)) {
      if (steps > budget) return;
      const took: number[] = [], reqd: number[] = [];
      for (const ty of set) if (ty !== J) { avail[ty]--; took.push(ty); if (req[ty] > 0) { req[ty]--; reqd.push(ty); } }
      chosen.push(set);
      rec(jk - (set.length - took.length));
      chosen.pop();
      for (const ty of took) avail[ty]++;
      for (const ty of reqd) req[ty]++;
    }
    if (!mustCover) { skip[t]++; rec(jk); skip[t]--; }
  };
  rec(jokers);
  return best;
}

/** Turn type sets back into tile ids: table tiles of a type go first, so the whole table is used. */
function toIds(sets: TSet[], tableIds: number[], rackIds: number[]): number[][] | null {
  const pools = new Map<number, number[]>();
  for (const id of [...tableIds, ...rackIds]) { const t = typeOf(id); if (!pools.has(t)) pools.set(t, []); pools.get(t)!.push(id); }
  const out = sets.map(s => s.map(t => pools.get(t)?.shift()));
  if (out.some(s => s.some(x => x === undefined))) return null;
  return out as number[][];
}

/** Simple adds: put single rack tiles on the end of table runs or into 3-tile groups. */
function addSingles(table: number[][], rack: number[]): { table: number[][]; used: number[] } {
  const t = table.map(s => s.slice()), used: number[] = [];
  let again = true;
  while (again) {
    again = false;
    for (const id of rack) {
      if (used.includes(id) || TILES[id].joker) continue;
      const k = t.findIndex(s => checkSet([...s, id]).ok);
      if (k >= 0) { t[k].push(id); used.push(id); again = true; }
    }
  }
  return { table: t, used };
}

const counts = (ids: number[]) => { const a = new Array(52).fill(0); let j = 0; for (const id of ids) { const t = typeOf(id); if (t === J) j++; else a[t]++; } return { a, j }; };

/** The bot's move for this seat, or null if it has nothing to do. */
export function botAction(s: GameState, level: BotLevel, seat = s.cur, rnd: () => number = Math.random): Action | null {
  const ph = s.phase;
  if (ph.k === 'roundEnd') return ph.ready[seat] ? null : { t: 'next' };
  if (ph.k !== 'turn' || s.cur !== seat) return null;
  void rnd;
  const rack = s.racks[seat], tableIds = s.table.flat();
  const tryPlay = (sets: number[][] | null): Action | null => (sets && checkPlay(s, seat, sets).ok ? { t: 'play', sets } : null);
  const budget = [400, 1500, 6000, 20000][level], maxLen = [5, 6, 8, 13][level];
  // Before the first meld: only rack tiles, and enough points.
  if (!s.melded[seat] && s.rules.meld > 0) {
    const { a, j } = counts(rack);
    const b = solve(a, level >= 3 ? j : level >= 1 ? j : 0, new Array(52).fill(0), budget, true, maxLen);
    if (b && b.score >= s.rules.meld) { const p = tryPlay([...s.table, ...(toIds(b.sets, [], rack) ?? [])]); if (p) return p; }
    return { t: 'draw' };
  }
  const options: { sets: number[][]; n: number }[] = [];
  // 1. Rack-only groups (every level).
  {
    const { a, j } = counts(rack);
    const b = solve(a, level === 0 ? 0 : j, new Array(52).fill(0), budget, false, maxLen);
    if (b && b.sets.length) {
      const ids = toIds(b.sets, [], rack);
      if (ids) {
        const left = rack.filter(i => !ids.flat().includes(i));
        const base = [...s.table.map(x => x.slice()), ...ids];
        const add = level >= 1 ? addSingles(base, left) : { table: base, used: [] };
        options.push({ sets: add.table, n: ids.flat().length + add.used.length });
      }
    }
  }
  // 2. Singles onto the table (Normal and up).
  if (level >= 1) { const add = addSingles(s.table, rack); if (add.used.length) options.push({ sets: add.table, n: add.used.length }); }
  // 3. Rebuild the whole table with the rack (Hard and Expert). Jokers on the table have to stay on it.
  if (level >= 2 && tableIds.length) {
    const all = counts([...tableIds, ...rack]);
    const tab = counts(tableIds);
    const rackJ = rack.filter(i => TILES[i].joker).length;
    // Expert keeps its own jokers back unless it is close to going out.
    const b = solve(all.a, tab.j + (level === 3 && rack.length > 4 ? 0 : rackJ), tab.a, budget, false, maxLen, tab.j);
    if (b && b.score > 0) { const ids = toIds(b.sets, tableIds, rack); if (ids) options.push({ sets: ids, n: b.score }); }
  }
  options.sort((x, y) => y.n - x.n);
  for (const o of options) { const p = tryPlay(o.sets); if (p) return p; }
  return { t: 'draw' };
}
