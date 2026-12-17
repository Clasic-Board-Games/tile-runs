import type { FinalSeat, LogLine } from './kit.js';
import { canAct, type GameState, type Phase } from './engine.js';
import type { LadderId, Rules } from './modes.js';

export interface SeatView { id: string; name: string; bot: boolean; level: number; score: number; rackCount: number; melded: boolean }
export interface YourView { seat: number; canAct: boolean; rack: number[] }

export interface GameView {
  rules: Rules;
  ladder: LadderId | null;
  players: SeatView[];
  you: YourView | null;
  table: number[][];
  pool: number;
  cur: number;
  phase: Phase;
  round: number;
  lastPlay: GameState['lastPlay'];
  log: LogLine[];
  final: FinalSeat[] | null;
  /** Everyone's racks, once the game is over. */
  racks: number[][] | null;
}

/** Racks are private: you see your own, everyone sees the table and how many tiles each rack holds. */
export function viewFor(s: GameState, seat: number | null): GameView {
  return {
    rules: s.rules, ladder: s.ladder,
    players: s.players.map((p, i) => ({ id: p.id, name: p.name, bot: p.bot, level: p.level, score: p.score, rackCount: s.racks[i].length, melded: s.melded[i] })),
    you: seat === null ? null : { seat, canAct: canAct(s, seat), rack: s.racks[seat].slice() },
    table: s.table.map(x => x.slice()), pool: s.pool.length, cur: s.cur, phase: s.phase, round: s.round, lastPlay: s.lastPlay,
    log: s.log.slice(-60), final: s.final, racks: s.phase.k === 'over' ? s.racks.map(r => r.slice()) : null,
  };
}
