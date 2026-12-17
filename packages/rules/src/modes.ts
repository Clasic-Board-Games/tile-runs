import { clamp, cleanName, type BotLevel, type LadderInfo, type RuleField, type RuleSet } from './kit.js';

export const GAME_TITLE = 'Tile Runs';

/** Table rules. Official: first meld of 30 from your own tiles, one round. Only that can be ranked. */
export interface Rules {
  /** Points your first play must add from your own tiles: 30 (official) or 0 (no minimum). */
  meld: 0 | 30;
  /** 1 round (first out wins) or 3 rounds (most points). */
  rounds: 1 | 3;
}
export interface TableSettings extends Rules { name: string; players: number; ranked: boolean }

export const OFFICIAL: Rules = { meld: 30, rounds: 1 };
export const CASUAL_DEFAULT: Rules = { meld: 30, rounds: 3 };
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export type LadderId = 'duel' | 'table';
export const LADDERS: Record<LadderId, LadderInfo> = {
  duel: { label: 'Duel', desc: 'One on one', blurb: 'Two racks, one table.', color: '#15803d', min: 2, max: 2, quick: 2 },
  table: { label: 'Table', desc: '3 or 4 players', blurb: 'The family table.', color: '#b45309', min: 3, max: 4, quick: 4 },
};
export const PRESETS: Record<LadderId, { label: string; desc: string; players: number; rules: Rules }> = {
  duel: { label: 'Duel', desc: 'One on one', players: 2, rules: OFFICIAL },
  table: { label: 'Table', desc: '3 or 4 players', players: 4, rules: OFFICIAL },
};

export const RULE_SETS: RuleSet<Rules>[] = [
  { id: 'official', label: 'Official', blurb: 'First meld of 30 from your own tiles. First out wins. Can be ranked.', color: '#15803d', rules: OFFICIAL },
  { id: 'three', label: 'Three rounds', blurb: 'Points after every round: the winner takes what is left on the other racks.', color: '#b45309', rules: CASUAL_DEFAULT },
  { id: 'easy', label: 'Easy start', blurb: 'No first-meld minimum. Good for younger players.', color: '#0e7490', rules: { meld: 0, rounds: 1 } },
];
export const RULE_FIELDS: RuleField[] = [
  { k: 'rounds', label: 'How long', opts: [[1, 'One round: first out wins'], [3, 'Three rounds, most points']] },
  { k: 'meld', label: 'First meld', opts: [[30, '30 points from your own tiles (official)'], [0, 'No minimum']] },
];

export const BOT_BLURB: Record<BotLevel, string> = {
  0: 'Easy: plays from its own rack only',
  1: 'Normal: also adds tiles to the table',
  2: 'Hard: rebuilds the table to fit more',
  3: 'Expert: rebuilds harder, saves jokers',
};

export function sanitizeRules(i: any): Rules {
  i = i ?? {};
  return { meld: Number(i.meld) === 0 ? 0 : 30, rounds: Number(i.rounds) === 3 ? 3 : 1 };
}
export function sanitizeTable(input: any): TableSettings {
  return { ...sanitizeRules(input), name: cleanName(input?.name, 'My table'), players: clamp(input?.players, MIN_PLAYERS, MAX_PLAYERS, 4), ranked: input?.ranked !== false };
}
export const isOfficial = (r: Rules) => r.meld === 30 && r.rounds === 1;
export const ladderForPlayers = (n: number): LadderId => (n <= 2 ? 'duel' : 'table');
export function ladderFor(r: Rules & { players: number }): LadderId | null { return isOfficial(r) ? ladderForPlayers(r.players) : null; }

export function rulesSummary(r: Rules): string[] {
  return [
    '106 tiles: 1 to 13 in four colours, twice, and two jokers. 14 tiles each.',
    'Runs are 3 or more of one colour in order. Sets are 3 or 4 of one number, all different colours. Jokers stand in for anything.',
    r.meld ? 'Your first play must add at least 30 points of runs and sets from your own rack, without touching the table.' : 'No first-meld minimum: play any run or set from the start.',
    'After that, rework the table however you like, as long as you add at least one tile and every group on the table is valid when you finish.',
    'Can\'t or won\'t play? Draw a tile. First to empty their rack wins.',
    r.rounds === 1 ? 'One round.' : 'Three rounds: the winner of each round scores the tiles left on the other racks (jokers 30), the others lose theirs.',
  ];
}
