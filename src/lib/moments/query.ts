import type { Outcome } from '../chesscom';
import type { Side } from '../types';
import type { IndexedGame, Moment, MomentTag, Who } from './types';

/** What a typed search was understood as. Each part is shown and can be taken out. */
export interface Query {
  moments: MomentQuery[];
  outcome?: Outcome;
  timeClass?: string;
  color?: Side;
  /** Lower case. */
  opponent?: string;
  /** Words of the opening's name. */
  opening?: string;
  /** Played from, up to but not including, `to` (ms). */
  played?: { from: number; to: number; text: string };
  /** Words nothing was made of. Shown, so that results which ignore them don't look like an answer. */
  unknown?: string;
}

/** The parts that are also set with the controls above the results. */
export const FILTER_KEYS = ['outcome', 'color', 'timeClass', 'played'] as const;
export type Filters = Pick<Query, (typeof FILTER_KEYS)[number]>;

export type Sort = 'newest' | 'oldest' | 'striking';
export const SORTS: readonly Sort[] = ['newest', 'oldest', 'striking'];
export const SORT_TEXT: Record<Sort, string> = { newest: 'Newest first', oldest: 'Oldest first', striking: 'Most striking first' };

export interface MomentQuery {
  tag: MomentTag;
  /** Null: either side. */
  who: Who | null;
  kind?: string;
  /** Time scramble: at most this much left. */
  ms?: number;
}

/** Things both players do, or the game itself. */
const SHARED: ReadonlySet<MomentTag> = new Set<MomentTag>(['opposite-castling', 'marathon', 'stalemate', 'endgame']);

export const TAG_TEXT: Record<MomentTag, string> = {
  'king-march': 'King walk',
  'king-hunt': 'King hunt',
  'queen-sac': 'Queen sacrifice',
  'queen-loss': 'Queen lost',
  underpromotion: 'Underpromotion',
  mate: 'Checkmate',
  'opposite-castling': 'Opposite castling',
  'time-scramble': 'Low on time',
  comeback: 'Comeback',
  throw: 'Lost lead',
  'royal-fork': 'King and queen fork',
  'greek-gift': 'Bishop sacrifice on h7',
  'many-queens': 'Two queens',
  miniature: 'Quick win',
  marathon: 'Very long game',
  stalemate: 'Stalemate',
  sacrifice: 'Sacrifice',
  endgame: 'Endgame',
  'discovered-check': 'Discovered check',
  'double-check': 'Double check',
  'en-passant': 'En passant',
  brilliant: 'Brilliant move',
};
export const hasSides = (tag: MomentTag) => !SHARED.has(tag);

export function momentText({ tag, kind, ms }: MomentQuery): string {
  if (tag === 'mate' && kind) return /^(pawn|knight|bishop|rook|queen|king)$/.test(kind) ? `Mate with a ${kind}` : `${kind[0]!.toUpperCase()}${kind.slice(1)} mate`;
  if (tag === 'underpromotion' && kind) return `Promotion to a ${kind}`;
  if ((tag === 'sacrifice' || tag === 'endgame') && kind) return `${kind[0]!.toUpperCase()}${kind.slice(1)} ${tag}`;
  if (tag === 'time-scramble' && ms) return `Under ${Math.round(ms / 1000)} seconds`;
  return TAG_TEXT[tag];
}

const WALK = 'ran|run|runs|running|walk\\w*|march\\w*|wander\\w*|stroll\\w*|travel\\w*|journey|adventure\\w*|escap\\w*';
const SAC = 'sac|sacs|sack\\w*|sacc?ed|sacrific\\w*|gave up|give up|gave away|offered';
const HUNT = 'chas\\w*|hunt\\w*|drag\\w*|drove|dragged';
const LOSE = 'lost|lose|losing|blunder\\w*|hung|hang\\w*|dropped';
const PIECE = 'pawn|knight|bishop|rook|queen|king';

/** Words near each other, in either order. */
const near = (a: string, b: string) => new RegExp(`\\b(?:${a})\\b.{0,30}\\b(?:${b})\\b|\\b(?:${b})\\b.{0,30}\\b(?:${a})\\b`);

interface Rule {
  tag: MomentTag;
  test: RegExp;
  /** Used instead of the general guess at whose moment it is. */
  who?: (text: string) => Who;
}

const THEIRS = "(?:his|her|their|(?:my |the )?opponents?|enemy|enemys)";
const they = /\b(?:he|she|they|opponent)\b/;
/** "he sacked his queen" is theirs, "I chased his king" is mine. */
const subject = (t: string): Who => (they.test(t) && !/\bi\b/.test(t) ? 'them' : 'me');
/** Whose piece it is. */
const owner = (piece: string) => (t: string): Who => (new RegExp(`\\b${THEIRS}\\s+(?:\\w+\\s+)?${piece}`).test(t) || (subject(t) === 'them' && !new RegExp(`\\bmy ${piece}`).test(t)) ? 'them' : 'me');

const RULES: Rule[] = [
  { tag: 'king-hunt', test: near(HUNT, 'king'), who: (t) => (/\bmy king\b/.test(t) ? 'them' : subject(t)) },
  { tag: 'king-march', test: new RegExp(`${near(WALK, 'king').source}|\\bking\\b.{0,30}\\b(?:up|across) the board\\b|\\bactive king\\b`), who: owner('king') },
  { tag: 'queen-sac', test: near(SAC, 'queen'), who: owner('queen') },
  { tag: 'queen-loss', test: new RegExp(`\\b(?:${LOSE}|won|trapped)\\b.{0,12}\\bqueen\\b`), who: (t) => (new RegExp(`\\b${THEIRS} queen`).test(t) ? 'them' : subject(t)) },
  { tag: 'underpromotion', test: new RegExp(`under ?promot\\w*|\\bpromot\\w*\\b.{0,15}\\b(?:knight|rook|bishop)\\b`) },
  { tag: 'greek-gift', test: /greek gift|bishop.{0,15}\bon h[27]\b|bxh[27]/ },
  { tag: 'sacrifice', test: new RegExp(`${near(SAC, 'rook|bishop|knight|exchange|piece|minor').source}|\\b(?:sac|sacs|sack\\w*|sacc?ed|sacrific\\w*)\\b`) },
  { tag: 'endgame', test: /\b(?:(?:king and )?(?:pawn|rook|queen|bishop|knight)s? )?(?:end ?games?|endings?)\b/ },
  { tag: 'discovered-check', test: /discover\w*(?: (?:check|attack)\w*)?/ },
  { tag: 'double-check', test: /double check\w*/ },
  { tag: 'en-passant', test: /en ?passant/ },
  { tag: 'royal-fork', test: /royal fork|fork\w*\b.{0,25}\bqueen|family fork/ },
  { tag: 'many-queens', test: /\b(?:two|2|three|3|second|extra|multiple) queens?\b/ },
  { tag: 'opposite-castling', test: /opposite.{0,12}(?:castl|side)|castl\w*.{0,15}opposite/ },
  { tag: 'stalemate', test: /stalemat/ },
  {
    tag: 'mate',
    test: /\b(?:check ?)?mat(?:e|ed|es|ing)\b|\bcheckmat\w*|smother|back ?-?rank/,
    who: (t) => (/\b(?:got|was|were|get|getting|being)\b.{0,20}(?:mated|smothered)|\bmated me\b|\bi lost\b/.test(t) ? 'them' : subject(t)),
  },
  { tag: 'comeback', test: /come ?back|came back|turn\w* (?:it |the game )?around|\b(?:won|win|winning|saved?)\b.{0,20}\b(?:lost|losing|down)\b(?! to)|swindl/ },
  { tag: 'throw', test: /\bthr[eo]w\b|threw|blew|\b(?:lost|lose|losing)\b.{0,20}\b(?:won|winning|ahead|up)\b|choked/ },
  { tag: 'time-scramble', test: /\bseconds?\b|time (?:scramble|trouble|pressure)|low on time|flagg(?:ed|ing)|almost (?:flagged|out of time)|on the clock/ },
  { tag: 'miniature', test: /miniature|(?:quick|fast|short)(?:est)? (?:win|game|mate|victory)|(?:won|win) (?:quickly|fast)/ },
  { tag: 'marathon', test: /(?:very |really )?long(?:est)? game|marathon|endless game/ },
  { tag: 'brilliant', test: /brilliant|brilliancy|best move|great move|genius/ },
];

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** A time span in the text, and the text without it: "in march" is no king's march. */
function playedIn(text: string, now: number): { played?: Query['played']; rest: string } {
  const d = new Date(now);
  const [y, m, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  const span = (from: Date, to: Date, label: string, match: string) => ({ played: { from: from.getTime(), to: to.getTime(), text: label }, rest: text.replace(match, ' ') });
  const tomorrow = new Date(y, m, day + 1);
  let hit: RegExpExecArray | null;
  if ((hit = /\btoday\b/.exec(text))) return span(new Date(y, m, day), tomorrow, 'Today', hit[0]);
  if ((hit = /\byesterday\b/.exec(text))) return span(new Date(y, m, day - 1), new Date(y, m, day), 'Yesterday', hit[0]);
  if ((hit = /\b(?:this|last|past) week\b/.exec(text))) return span(new Date(y, m, day - 7), tomorrow, 'Past week', hit[0]);
  if ((hit = /\bthis month\b/.exec(text))) return span(new Date(y, m, 1), tomorrow, 'This month', hit[0]);
  if ((hit = /\blast month\b/.exec(text))) return span(new Date(y, m - 1, 1), new Date(y, m, 1), 'Last month', hit[0]);
  if ((hit = /\bthis year\b/.exec(text))) return span(new Date(y, 0, 1), tomorrow, String(y), hit[0]);
  if ((hit = /\blast year\b/.exec(text))) return span(new Date(y - 1, 0, 1), new Date(y, 0, 1), String(y - 1), hit[0]);
  if ((hit = new RegExp(`\\b(?:in|from|during|last) (${MONTHS.join('|')})(?: (20\\d\\d))?\\b`).exec(text))) {
    const month = MONTHS.indexOf(hit[1]!);
    const year = hit[2] ? Number(hit[2]) : month > m ? y - 1 : y;
    return span(new Date(year, month, 1), new Date(year, month + 1, 1), `${hit[1]![0]!.toUpperCase()}${hit[1]!.slice(1)} ${year}`, hit[0]);
  }
  if ((hit = /\b(?:in |from )?(20[0-3]\d)\b/.exec(text))) return span(new Date(Number(hit[1]), 0, 1), new Date(Number(hit[1]) + 1, 0, 1), hit[1]!, hit[0]);
  return { rest: text };
}

/** The dates to choose from: lately, and each year with games. */
export function spans(games: readonly IndexedGame[], now: number): NonNullable<Query['played']>[] {
  const d = new Date(now);
  const day = (back: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
  const years = [...new Set(games.map((g) => new Date(g.endTime * 1000).getFullYear()))].sort((a, b) => b - a);
  return [
    ...[7, 30, 90].map((n) => ({ from: day(n), to: day(-1), text: `Last ${n} days` })),
    ...years.map((y) => ({ from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime(), text: String(y) })),
  ];
}

/** Words of opening names that mean something else on their own. */
const PLAIN = new Set(
  'the and with from game games opening defense defence attack variation line system king kings queen queens knight knights bishop bishops rook pawn pawns white black open closed main exchange center side counterattack accepted declined mate trap double three four two time against find where when that won lost win loss play played move moves'.split(' '),
);

/** Words that add nothing to look for, or that the filters read. */
const FILLER = new Set(
  (
    'the and with from for a an of in on to by at as it its his her him hers their them they she he i me my mine we us our you your was were is are be been being got get getting had has have having did does do done ' +
    'find show give want see look search game games match matches where when which that this those these there then than one ones some any all every time times ever once after before while during into onto over out off down up ' +
    'won win wins winning winner victory victories beat lost lose losing loss losses draw drew drawn draws against versus playing played play plays player opponent opponents enemy ' +
    'bullet blitz rapid daily white black board across whole just really very super actually almost only still even also but not anyway somehow nearly ' +
    'took take taken side sides left clock seconds second move moves piece check checkmate mate mated mating opening defense defence please can could would should like kind sort recent recently latest newest'
  ).split(' '),
);

/** The longest run of words that is part of some opening's name. */
function openingIn(words: readonly string[], openings: Iterable<string>): string | undefined {
  const names = [...new Set(openings)].map((n) => ` ${n} `);
  for (let size = Math.min(5, words.length); size > 0; size--) {
    for (let i = 0; i + size <= words.length; i++) {
      const run = words.slice(i, i + size);
      if (!run.some((w) => w.length >= 4 && !PLAIN.has(w))) continue;
      // So that the run doesn't start or end on a word like "the".
      const text = run.join(' ');
      if (names.some((n) => n.includes(` ${text} `))) return text;
    }
  }
  return undefined;
}

/** `games`: the index searched, which opponents and openings are recognised by. */
export function parseQuery(input: string, games: readonly IndexedGame[], now: number): Query {
  const clean = input
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}_\-.]+/gu, ' ')
    .replace(/\.(?!\d)/g, ' ')
    .trim();
  const { played, rest: undated } = playedIn(clean, now);
  let text = undated;
  const query: Query = { moments: [], ...(played ? { played } : {}) };

  // Names first, and out of the way: an opponent can be called anything.
  const named = /\b(?:against|vs\.?|versus|beat|lost to|beaten by|playing)\s+([\w-]{3,25})/.exec(text);
  if (named) {
    const name = named[1]!;
    const known = [...new Set(games.map((g) => g.opponent.toLowerCase()))];
    const opponent = known.find((o) => o === name) ?? known.find((o) => name.length >= 4 && o.startsWith(name));
    if (opponent) {
      query.opponent = opponent;
      text = text.replace(name, ' ');
    }
  }
  const words = text.replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  const opening = openingIn(words, games.map((g) => g.opening));
  if (opening) {
    query.opening = opening;
    text = ` ${words.join(' ')} `.replace(` ${opening} `, ' ').trim();
  }

  const tokens = [...text.matchAll(/\S+/g)].map((t) => ({ word: t[0], from: t.index, to: t.index + t[0].length }));
  const used = new Set<string>();
  for (const rule of RULES) {
    const match = rule.test.exec(text);
    if (!match) continue;
    // The words it was recognised by are at its ends; what stands between them may mean something else.
    const ends = [match.index, match.index + match[0].trimEnd().length - 1];
    for (const t of tokens) if (ends.some((e) => e >= t.from && e < t.to)) used.add(t.word);
    const has = (tag: MomentTag) => query.moments.some((m) => m.tag === tag);
    // "lost a winning game" is not also a win, nor "sacked and lost my queen" two things.
    if (rule.tag === 'queen-loss' && has('queen-sac')) continue;
    if (rule.tag === 'throw' && has('comeback')) continue;
    // Said more exactly already.
    if (rule.tag === 'sacrifice' && (has('queen-sac') || has('greek-gift'))) continue;
    if (rule.tag === 'en-passant' && /mate/.test(text)) continue;
    if (rule.tag === 'miniature' && has('mate') && !/miniature/.test(text)) query.moments = query.moments.filter((m) => m.tag !== 'mate');
    const m: MomentQuery = { tag: rule.tag, who: SHARED.has(rule.tag) ? null : (rule.who ?? subject)(text) };
    if (rule.tag === 'royal-fork') used.add('king');
    if (rule.tag === 'mate') m.kind = mateKind(text);
    if (rule.tag === 'sacrifice') m.kind = /\b(rook|bishop|knight|exchange)\b/.exec(text)?.[1];
    if (rule.tag === 'endgame') m.kind = /\b(pawn|rook|queen|bishop|knight)s? (?:end)/.exec(text)?.[1];
    if (rule.tag === 'underpromotion') m.kind = /\b(knight|rook|bishop)\b/.exec(text)?.[1];
    if (rule.tag === 'time-scramble') {
      const n = /\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten) seconds?\b/.exec(text)?.[1];
      // "2 seconds left" includes 2.9.
      if (n) m.ms = (Number.isNaN(Number(n)) ? NUMBERS.indexOf(n) : Number(n)) * 1000 + 999;
    }
    if (m.kind === undefined) delete m.kind;
    else for (const w of m.kind.split(/[ -]/)) used.add(w).add(`${w}s`);
    query.moments.push(m);
  }

  const has = (tag: MomentTag) => query.moments.some((m) => m.tag === tag);
  if (!has('comeback') && !has('throw')) {
    if (/\bdr[ae]w(?:n|s)?\b/.test(text)) query.outcome = 'draw';
    else if (/\b(?:lost|losing|lose|loss(?:es)?|lost to)\b/.test(text) && !has('queen-loss')) query.outcome = 'loss';
    else if (/\b(?:won|win|wins|winning|victor\w*|beat)\b/.test(text) && !has('queen-loss') && !has('miniature')) query.outcome = 'win';
  }
  const timeClass = /\b(bullet|blitz|rapid|daily)\b/.exec(text)?.[1];
  if (timeClass) query.timeClass = timeClass;
  const color = /\b(?:as|with|playing|had) (?:the )?(white|black)\b/.exec(text)?.[1];
  if (color) query.color = color === 'white' ? 'w' : 'b';
  const unknown = tokens.map((t) => t.word).filter((w) => w.length > 2 && !/^[\d.]+$/.test(w) && !used.has(w) && !FILLER.has(w));
  if (unknown.length) query.unknown = unknown.join(' ');
  return query;
}

function mateKind(text: string): string | undefined {
  if (/smother/.test(text)) return 'smothered';
  if (/back ?-?rank/.test(text)) return 'back-rank';
  if (/en ?passant/.test(text)) return 'en passant';
  if (/castl/.test(text) && !/opposite/.test(text)) return 'castling';
  if (/scholar/.test(text)) return 'scholar’s';
  return new RegExp(`\\b(?:check)?mat\\w*\\b.{0,12}\\b(?:with|by|using) (?:a |an |the |my |his |her |their )?(${PIECE})\\b|\\b(${PIECE}) (?:check)?mate\\b`).exec(text)?.slice(1).find(Boolean);
}

export const isEmpty = (q: Query) => !q.moments.length && !q.outcome && !q.timeClass && !q.color && !q.opponent && !q.opening && !q.played;

export interface Hit {
  game: IndexedGame;
  /** The moments asked for, or none when only filters were. */
  moments: Moment[];
}

const fits = (m: Moment, q: MomentQuery) =>
  m.tag === q.tag && (!q.who || m.who === q.who) && (!q.kind || !!m.kinds?.includes(q.kind)) && (!q.ms || (m.ms ?? Infinity) <= q.ms);

/** The games with every part of the query. `engine`: moments of analyzed games, by game id. */
export function searchGames(games: readonly IndexedGame[], q: Query, engine: ReadonlyMap<string, readonly Moment[]> = new Map(), sort: Sort = 'newest'): Hit[] {
  if (isEmpty(q)) return [];
  const hits: (Hit & { strength: number })[] = [];
  for (const game of games) {
    if (q.outcome && game.outcome !== q.outcome) continue;
    if (q.timeClass && game.timeClass !== q.timeClass) continue;
    if (q.color && game.color !== q.color) continue;
    if (q.opponent && game.opponent.toLowerCase() !== q.opponent) continue;
    if (q.opening && !` ${game.opening} `.includes(` ${q.opening} `)) continue;
    if (q.played && (game.endTime * 1000 < q.played.from || game.endTime * 1000 >= q.played.to)) continue;
    const all = [...(engine.get(game.id) ?? []), ...game.moments];
    const moments: Moment[] = [];
    for (const want of q.moments) {
      const best = all.filter((m) => fits(m, want)).sort((a, b) => b.strength - a.strength)[0];
      if (!best) break;
      moments.push(best);
    }
    if (moments.length < q.moments.length) continue;
    // A walk the game was lost by is less of a story than one that was survived.
    const lost = moments.some((m) => m.tag === 'king-march' && (m.who === 'me' ? 'loss' : 'win') === game.outcome);
    hits.push({ game, moments, strength: moments.reduce((n, m) => n + m.strength, 0) - (lost ? 25 : 0) });
  }
  const newer = (a: Hit, b: Hit) => b.game.endTime - a.game.endTime;
  hits.sort(sort === 'striking' ? (a, b) => b.strength - a.strength || newer(a, b) : sort === 'oldest' ? (a, b) => newer(b, a) : newer);
  return hits.map(({ game, moments }) => ({ game, moments }));
}
