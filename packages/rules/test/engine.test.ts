import { describe, expect, it } from 'vitest';
import { CASUAL_DEFAULT, OFFICIAL, TILES, apply, botAction, checkPlay, checkSet, createGame, ladderFor, orderSet, rng, viewFor, type BotLevel, type GameState, type Rules } from '../src/index.js';

const id = (c: number, n: number, copy = 0) => copy * 52 + c * 13 + n - 1;
const JK = [104, 105];
const game = (rules: Partial<Rules> = {}, levels: BotLevel[] = [1, 1, 1, 1], seed = 4) =>
  createGame({ rules: { ...OFFICIAL, ...rules }, players: levels.map((l, i) => ({ id: `p${i}`, name: `P${i}`, bot: true, level: l })), seed });

function playOut(s: GameState, r = rng(1)) {
  const total = () => s.pool.length + s.table.flat().length + s.racks.flat().length;
  for (let i = 0; i < 3000 && s.phase.k !== 'over'; i++) {
    const seat = s.phase.k === 'roundEnd' ? s.phase.ready.findIndex(x => !x) : s.cur;
    const a = botAction(s, s.players[seat].level, seat, r)!;
    expect(apply(s, seat, a), JSON.stringify(a).slice(0, 200)).toEqual({ ok: true });
    if (s.phase.k === 'turn') { expect(total()).toBe(106); expect(s.table.every(x => checkSet(x).ok)).toBe(true); }
  }
  expect(s.phase.k).toBe('over');
  return s;
}

describe('tiles', () => {
  it('has 106 tiles', () => {
    expect(TILES).toHaveLength(106);
    expect(TILES.filter(t => t.joker)).toHaveLength(2);
  });
  it('checks runs and groups, with jokers', () => {
    expect(checkSet([id(0, 3), id(0, 4), id(0, 5)])).toMatchObject({ ok: true, kind: 'run', value: 12 });
    expect(checkSet([id(0, 3), JK[0], id(0, 5)])).toMatchObject({ ok: true, value: 12 });
    expect(checkSet([id(0, 12), id(0, 13), JK[0]])).toMatchObject({ ok: true, value: 36 }); // joker goes below: 11
    expect(checkSet([id(0, 13), id(0, 1), id(0, 2)]).ok).toBe(false); // no wrapping
    expect(checkSet([id(0, 7), id(1, 7), id(2, 7)])).toMatchObject({ ok: true, kind: 'group', value: 21 });
    expect(checkSet([id(0, 7), id(0, 7, 1), id(2, 7)]).ok).toBe(false); // same colour twice
    expect(checkSet([id(0, 7), id(1, 7), id(2, 7), id(3, 7), JK[0]]).ok).toBe(false); // five in a group
    expect(checkSet([id(0, 3), id(1, 4), id(0, 5)]).ok).toBe(false);
    expect(orderSet([id(0, 5), JK[0], id(0, 3)])).toEqual([id(0, 3), JK[0], id(0, 5)]);
  });
});

describe('rules', () => {
  it('ranks only the official rules, by table size', () => {
    expect(ladderFor({ ...OFFICIAL, players: 2 })).toBe('duel');
    expect(ladderFor({ ...OFFICIAL, players: 4 })).toBe('table');
    expect(ladderFor({ ...CASUAL_DEFAULT, players: 4 })).toBeNull();
  });
  it('deals 14 each and the first meld needs 30 from your own rack', () => {
    const s = game({}, [1, 1]);
    expect(s.racks.every(r => r.length === 14)).toBe(true);
    const seat = s.cur;
    s.racks[seat] = [id(0, 3), id(0, 4), id(0, 5), id(1, 10), id(2, 10), id(3, 10), id(1, 1)];
    expect(checkPlay(s, seat, [[id(0, 3), id(0, 4), id(0, 5)]])).toMatchObject({ ok: false });
    expect(checkPlay(s, seat, [[id(0, 3), id(0, 4), id(0, 5)], [id(1, 10), id(2, 10), id(3, 10)]])).toMatchObject({ ok: true, value: 42 });
    expect(apply(s, seat, { t: 'play', sets: [[id(0, 3), id(0, 4), id(0, 5)], [id(1, 10), id(2, 10), id(3, 10)]] })).toEqual({ ok: true });
    expect(s.melded[seat]).toBe(true);
    expect(s.racks[seat]).toEqual([id(1, 1)]);
  });
  it('after melding you may rework the table, but every tile must stay and every group must be valid', () => {
    const s = game({}, [1, 1]);
    const seat = s.cur;
    s.melded[seat] = true;
    s.table = [[id(0, 3), id(0, 4), id(0, 5), id(0, 6)]];
    s.racks[seat] = [id(1, 6), id(2, 6), id(0, 9)];
    // Take the red 6 off the run to make a group of 6s.
    expect(apply(s, seat, { t: 'play', sets: [[id(0, 3), id(0, 4), id(0, 5)], [id(0, 6), id(1, 6), id(2, 6)]] })).toEqual({ ok: true });
    const t = game({}, [1, 1]);
    const b = t.cur; t.melded[b] = true;
    t.table = [[id(0, 3), id(0, 4), id(0, 5)]];
    t.racks[b] = [id(1, 6), id(2, 6)];
    expect(checkPlay(t, b, [[id(1, 6), id(2, 6), id(0, 5)]])).toMatchObject({ ok: false });
    expect(checkPlay(t, b, [[id(0, 3), id(0, 4), id(0, 5)]])).toMatchObject({ ok: false }); // must add a tile
    expect(checkPlay(t, b, [[id(0, 3), id(0, 4), id(0, 5)], [id(1, 6), id(2, 6)]])).toMatchObject({ ok: false });
  });
  it('emptying your rack wins and scores the other racks', () => {
    const s = game({ rounds: 3 }, [1, 1]);
    const seat = s.cur;
    s.melded[seat] = true;
    s.racks[seat] = [id(0, 1), id(0, 2), id(0, 3)];
    s.racks[1 - seat] = [id(1, 9), JK[0]];
    apply(s, seat, { t: 'play', sets: [[id(0, 1), id(0, 2), id(0, 3)]] });
    expect(s.phase.k).toBe('roundEnd');
    expect(s.players[seat].score).toBe(39);
    expect(s.players[1 - seat].score).toBe(-39);
  });
  it('bots finish games at every level, keeping the table valid', { timeout: 60000 }, () => {
    for (const lv of [[0, 1], [2, 3], [0, 1, 2, 3], [3, 3, 3]] as BotLevel[][]) playOut(game({}, lv, 30 + lv.length), rng(lv.length));
    playOut(game({ meld: 0, rounds: 3 }, [1, 2, 3], 9));
  });
  it('the view keeps racks private until the end', () => {
    const s = game({}, [1, 1]);
    const v = viewFor(s, 0);
    expect(v.you!.rack).toHaveLength(14);
    expect(JSON.stringify(viewFor(s, null))).not.toContain('"rack"');
    expect(viewFor(s, null).racks).toBeNull();
  });
});
