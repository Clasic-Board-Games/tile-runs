/** Tiles: 1 to 13 in four colours, twice, plus two jokers. 106 in all. */
export const COLORS = ['red', 'blue', 'amber', 'black'] as const;
export interface Tile { id: number; c: number; n: number; joker: boolean }

export const TILES: Tile[] = (() => {
  const out: Tile[] = [];
  for (let copy = 0; copy < 2; copy++) for (let c = 0; c < 4; c++) for (let n = 1; n <= 13; n++) out.push({ id: out.length, c, n, joker: false });
  out.push({ id: out.length, c: -1, n: 0, joker: true }, { id: out.length + 1, c: -1, n: 0, joker: true });
  return out;
})();
export const tile = (id: number) => TILES[id];
/** A tile left on your rack at the end: its number, or 30 for a joker. */
export const penalty = (id: number) => (TILES[id].joker ? 30 : TILES[id].n);

export type SetKind = 'run' | 'group';
export interface Checked { ok: boolean; kind?: SetKind; value: number; why?: string; /** numbers for each tile in order, jokers included */ nums?: number[] }

/**
 * Is this a valid set? A group: 3 or 4 tiles, same number, all different colours. A run: 3 or more of one colour in
 * a row (13 is the top, no wrapping). Jokers stand in for any tile. Returns the points it is worth (for the first meld).
 */
export function checkSet(ids: number[]): Checked {
  if (ids.length < 3) return { ok: false, value: 0, why: 'A group needs at least 3 tiles' };
  const ts = ids.map(tile), real = ts.filter(t => !t.joker), jokers = ts.length - real.length;
  if (!real.length) return { ok: true, kind: 'run', value: 0, nums: ids.map((_, i) => i + 1) };
  // Group
  const sameN = real.every(t => t.n === real[0].n);
  if (sameN && ts.length <= 4 && new Set(real.map(t => t.c)).size === real.length) return { ok: true, kind: 'group', value: real[0].n * ts.length, nums: ts.map(() => real[0].n) };
  // Run
  const c = real[0].c;
  if (real.every(t => t.c === c) && ts.length <= 13) {
    const ns = real.map(t => t.n).sort((a, b) => a - b);
    if (new Set(ns).size === ns.length) {
      const span = ns[ns.length - 1] - ns[0] + 1, gaps = span - ns.length;
      if (gaps <= jokers) {
        // Spare jokers extend the top first, then the bottom.
        let lo = ns[0], hi = ns[ns.length - 1], spare = jokers - gaps;
        while (spare > 0 && hi < 13) { hi++; spare--; }
        while (spare > 0 && lo > 1) { lo--; spare--; }
        if (spare === 0) {
          const nums = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
          return { ok: true, kind: 'run', value: nums.reduce((a, b) => a + b, 0), nums };
        }
      }
    }
  }
  return { ok: false, value: 0, why: sameN ? 'A group has one tile of each colour, at most 4' : 'A run is one colour, in order, with no repeats' };
}

/** Put a valid set's tiles in reading order: runs low to high with jokers in their places, groups by colour. */
export function orderSet(ids: number[]): number[] {
  const ch = checkSet(ids);
  if (!ch.ok) return ids.slice().sort((a, b) => (tile(a).joker ? 99 : tile(a).n * 4 + tile(a).c) - (tile(b).joker ? 99 : tile(b).n * 4 + tile(b).c));
  if (ch.kind === 'group') return ids.slice().sort((a, b) => (tile(a).joker ? 9 : tile(a).c) - (tile(b).joker ? 9 : tile(b).c));
  const jokers = ids.filter(i => tile(i).joker), out: number[] = [];
  for (const n of ch.nums!) { const t = ids.find(i => !tile(i).joker && tile(i).n === n); out.push(t ?? jokers.shift()!); }
  return out;
}
