import { OK, fail, newSeed, placesBy, rng, shuffle, type BotLevel, type FinalSeat, type LogLine, type PlayerInfo, type Result } from './kit.js';
import type { LadderId, Rules } from './modes.js';
import { TILES, checkSet, orderSet, penalty } from './tiles.js';

export type Phase =
  | { k: 'turn' }
  | { k: 'roundEnd'; winner: number; points: number[]; ready: boolean[] }
  | { k: 'over'; reason: string };

export type Action = { t: 'play'; sets: number[][] } | { t: 'draw' } | { t: 'next' };

export interface Stats { tilesPlayed: number; draws: number; rebuilt: number; roundsWon: number; jokersPlayed: number }

export interface GameState {
  rules: Rules;
  ladder: LadderId | null;
  players: (PlayerInfo & { score: number })[];
  racks: number[][];
  table: number[][];
  pool: number[];
  melded: boolean[];
  cur: number;
  starter: number;
  phase: Phase;
  round: number;
  /** Turns in a row where nobody could play and the pool was empty. */
  stuck: number;
  turns: number;
  /** The last play, for the highlight: tile ids that came from a rack. */
  lastPlay: { seat: number; tiles: number[]; n: number } | null;
  stats: Stats[];
  log: LogLine[];
  final: FinalSeat[] | null;
  seed: number;
  startedAt: number;
  endedAt: number | null;
}

export interface NewGame { rules: Rules; ladder?: LadderId | null; players: { id: string; name: string; bot: boolean; level: BotLevel }[]; seed?: number }
export const MAX_TURNS = 600;

export function createGame(o: NewGame, now = Date.now()): GameState {
  const seed = o.seed ?? newSeed();
  const s: GameState = {
    rules: o.rules, ladder: o.ladder ?? null, players: o.players.map(p => ({ ...p, score: 0 })),
    racks: [], table: [], pool: [], melded: [], cur: 0, starter: (seed % o.players.length + o.players.length - 1) % o.players.length,
    phase: { k: 'turn' }, round: 0, stuck: 0, turns: 0, lastPlay: null,
    stats: o.players.map(() => ({ tilesPlayed: 0, draws: 0, rebuilt: 0, roundsWon: 0, jokersPlayed: 0 })),
    log: [], final: null, seed, startedAt: now, endedAt: null,
  };
  deal(s, now);
  return s;
}

function say(s: GameState, seat: number, text: string, at = Date.now()) {
  s.log.push({ at: Math.max(at, (s.log[s.log.length - 1]?.at ?? 0) + 1), seat, text });
  if (s.log.length > 200) s.log.shift();
}

function deal(s: GameState, now: number) {
  s.round++;
  const r = rng(s.seed + s.round * 104729);
  s.pool = shuffle(TILES.map(t => t.id), r);
  s.racks = s.players.map(() => s.pool.splice(0, 14));
  s.table = [];
  s.melded = s.players.map(() => false);
  s.starter = (s.starter + 1) % s.players.length;
  s.cur = s.starter;
  s.stuck = 0;
  s.lastPlay = null;
  s.phase = { k: 'turn' };
  say(s, -1, `${s.rules.rounds > 1 ? `Round ${s.round}. ` : ''}14 tiles each. ${s.players[s.cur].name} goes first.`, now);
}

export const rackValue = (rack: number[]) => rack.reduce((a, id) => a + penalty(id), 0);

export function canAct(s: GameState, seat: number): boolean {
  if (s.phase.k === 'turn') return s.cur === seat;
  if (s.phase.k === 'roundEnd') return !s.phase.ready[seat];
  return false;
}

const key = (set: number[]) => set.slice().sort((a, b) => a - b).join(',');

/** Check a whole new table for this seat. Returns the rack tiles it uses, or an error. */
export function checkPlay(s: GameState, seat: number, sets: number[][]): { ok: true; used: number[]; value: number } | { ok: false; error: string } {
  if (!Array.isArray(sets) || sets.length > 60 || !sets.every(x => Array.isArray(x) && x.length <= 13)) return { ok: false, error: 'Bad table' };
  const all = sets.flat().map(Number);
  if (all.some(i => !Number.isInteger(i) || i < 0 || i >= TILES.length)) return { ok: false, error: 'Bad tile' };
  if (new Set(all).size !== all.length) return { ok: false, error: 'A tile is in two places' };
  const onTable = new Set(s.table.flat()), rack = new Set(s.racks[seat]);
  for (const id of onTable) if (!all.includes(id)) return { ok: false, error: 'Tiles on the table must stay on the table' };
  const used = all.filter(i => !onTable.has(i));
  if (used.some(i => !rack.has(i))) return { ok: false, error: 'That tile is not on your rack' };
  if (!used.length) return { ok: false, error: 'Add at least one tile from your rack, or draw' };
  for (const set of sets) { const ch = checkSet(set.map(Number)); if (!ch.ok) return { ok: false, error: ch.why ?? 'Every group on the table must be a run or a set' }; }
  let value = 0;
  if (!s.melded[seat] && s.rules.meld > 0) {
    // First meld: the table stays as it was; new groups come only from your rack.
    const old = new Map<string, number>();
    for (const set of s.table) old.set(key(set), (old.get(key(set)) ?? 0) + 1);
    for (const set of sets) {
      const k = key(set);
      if ((old.get(k) ?? 0) > 0) { old.set(k, old.get(k)! - 1); continue; }
      if (set.some(i => onTable.has(Number(i)))) return { ok: false, error: 'Your first play has to use only tiles from your own rack' };
      value += checkSet(set.map(Number)).value;
    }
    if (value < s.rules.meld) return { ok: false, error: `Your first play needs ${s.rules.meld} points. This is ${value}.` };
  }
  return { ok: true, used, value };
}

export function apply(s: GameState, seat: number, a: Action, now = Date.now()): Result {
  if (!a || typeof a !== 'object') return fail('Bad move');
  const ph = s.phase;
  if (ph.k === 'over') return fail('The game is over');
  if (a.t === 'next') {
    if (ph.k !== 'roundEnd') return fail('Not now');
    ph.ready[seat] = true;
    if (ph.ready.every(Boolean)) deal(s, now);
    return OK;
  }
  if (ph.k !== 'turn') return fail('Wait for the next round');
  if (s.cur !== seat) return fail('It is not your turn');
  const me = s.players[seat];
  if (a.t === 'draw') {
    s.stats[seat].draws++;
    if (s.pool.length) {
      s.racks[seat].push(s.pool.pop()!);
      s.stuck = 0;
      say(s, seat, `${me.name} drew a tile.`, now);
    } else {
      s.stuck++;
      say(s, seat, `${me.name} passed (no tiles left to draw).`, now);
      if (s.stuck >= s.players.length) return endRound(s, null, now);
    }
    return pass(s, now);
  }
  if (a.t !== 'play') return fail('Unknown move');
  const ch = checkPlay(s, seat, a.sets);
  if (!ch.ok) return fail(ch.error);
  const touched = s.melded[seat] && s.table.some(set => !a.sets.some(n => key(n.map(Number)) === key(set)));
  s.table = a.sets.map(x => orderSet(x.map(Number)));
  s.racks[seat] = s.racks[seat].filter(i => !ch.used.includes(i));
  s.stats[seat].tilesPlayed += ch.used.length;
  s.stats[seat].jokersPlayed += ch.used.filter(i => TILES[i].joker).length;
  if (touched) s.stats[seat].rebuilt++;
  s.lastPlay = { seat, tiles: ch.used, n: s.turns + 1 };
  s.stuck = 0;
  const first = !s.melded[seat];
  s.melded[seat] = true;
  const n = `${ch.used.length} tile${ch.used.length === 1 ? '' : 's'}`;
  say(s, seat, first && s.rules.meld ? `${me.name} opened with ${ch.value} points (${n}).` : touched ? `${me.name} reworked the table and played ${n}.` : `${me.name} played ${n}.`, now);
  if (!s.racks[seat].length) return endRound(s, seat, now);
  return pass(s, now);
}

function pass(s: GameState, now: number): Result {
  s.turns++;
  if (s.turns >= MAX_TURNS) return endRound(s, null, now);
  s.cur = (s.cur + 1) % s.players.length;
  return OK;
}

/** Round over: the winner (out, or lowest rack when stuck) takes the total left on the other racks. */
function endRound(s: GameState, out: number | null, now: number): Result {
  const vals = s.racks.map(rackValue);
  const w = out ?? vals.indexOf(Math.min(...vals));
  const points = vals.map((v, i) => (i === w ? 0 : -v));
  points[w] = vals.reduce((a, v, i) => (i === w ? a : a + v), 0) - (out === null ? vals[w] * (s.players.length - 1) : 0);
  s.players.forEach((p, i) => (p.score += points[i]));
  s.stats[w].roundsWon++;
  say(s, w, out !== null ? `${s.players[w].name} emptied their rack!` : `No more moves. ${s.players[w].name} has the fewest points left.`, now);
  if (s.round >= s.rules.rounds) {
    const reason = s.rules.rounds === 1 ? (out !== null ? `${s.players[w].name} went out first` : `${s.players[w].name} had the fewest points left`) : `${s.players[placesBy(s.players.map(p => p.score))[0].seat].name} had the most points after ${s.rules.rounds} rounds`;
    if (s.rules.rounds === 1) {
      // The player who went out is first; the rest by fewest points left on their rack.
      const rest = placesBy(vals.map(v => -v)).filter(f => f.seat !== w);
      s.final = [{ seat: w, place: 1, total: s.players[w].score }];
      rest.forEach((f, i) => s.final!.push({ seat: f.seat, place: i > 0 && vals[rest[i - 1].seat] === vals[f.seat] ? s.final![i].place : i + 2, total: s.players[f.seat].score }));
    } else s.final = placesBy(s.players.map(p => p.score));
    s.phase = { k: 'over', reason };
    s.endedAt = now;
    say(s, -1, reason + '.', now);
    return OK;
  }
  s.phase = { k: 'roundEnd', winner: w, points, ready: s.players.map(() => false) };
  return OK;
}

export function seatStats(s: GameState, seat: number): Record<string, number> {
  const st = s.stats[seat];
  return { tilesPlayed: st.tilesPlayed, draws: st.draws, rebuilt: st.rebuilt, roundsWon: st.roundsWon, jokersPlayed: st.jokersPlayed, tilesLeft: s.racks[seat].length, pointsLeft: rackValue(s.racks[seat]) };
}
