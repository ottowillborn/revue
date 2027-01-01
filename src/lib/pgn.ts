import { Chess, DEFAULT_POSITION, validateFen, type Move } from 'chess.js';
import type { Game, Ply } from './types';

export class PgnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PgnError';
  }
}

/** Summary used by the multi-game picker. */
export interface GameSummary {
  index: number;
  white: string;
  black: string;
  result: string;
  event?: string;
  date?: string;
  text: string;
}

/** Termination markers, also as typeset ones ("½-½", "1–0"). */
const RESULT_RE = /^(?:1[-–]0|0[-–]1|(?:1\/2|½)(?:[-–](?:1\/2|½))?|\*)$/;
const resultOf = (word: string): string => (/^(?:1\/2|½)/.test(word) ? '1/2-1/2' : word.replace('–', '-'));

const TAG = /\[\s*([A-Za-z0-9_]+)\s+"(.*?)"\s*\]/y;
const COMMENT = /\{([^}]*)(\}?)/y;
/** To the end of the line: a ";" comment or a "%" escape line. */
const REST = /[^\n]*/y;
const BRACKETS = /\[[^\]\n]*\]?/y;
const WORD = /[^\s{}();[]+/y;

interface Part {
  type: 'tag' | 'comment' | '(' | ')' | 'word';
  start: number;
  /** The comment's or word's text, or the tag's name. */
  text: string;
  /** The tag's value. */
  value?: string;
}

/** The parts of PGN text in order. One scan for everything, so that brackets and results inside comments are never taken for real ones. */
function* scan(text: string): Generator<Part> {
  let i = 0;
  const take = (re: RegExp) => {
    re.lastIndex = i;
    const m = re.exec(text);
    if (m) i = re.lastIndex;
    return m;
  };
  while (i < text.length) {
    const start = i;
    const c = text[i]!;
    if (c === '{') {
      const m = take(COMMENT)!;
      if (!m[2]) throw new PgnError('A comment opened with "{" is never closed.');
      yield { type: 'comment', start, text: m[1]! };
    } else if (c === '[') {
      const m = take(TAG);
      if (m) yield { type: 'tag', start, text: m[1]!, value: m[2]!.replace(/\\(.)/g, '$1') };
      else take(BRACKETS);
    } else if (c === ';' || (c === '%' && (i === 0 || text[i - 1] === '\n'))) {
      take(REST);
    } else if (c === '(' || c === ')') {
      i++;
      yield { type: c, start, text: c };
    } else if (c === '}') {
      throw new PgnError('Unbalanced "}" in the move text.');
    } else {
      const m = take(WORD);
      if (m) yield { type: 'word', start, text: m[0] };
      else i++;
    }
  }
}

const normalize = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

/**
 * Splits a PGN file into games. A new game starts at a tag that follows
 * movetext, at a move that follows a result, or where the tags start over
 * after a blank line (a game without moves).
 */
export function splitPgnGames(input: string): string[] {
  const text = normalize(input);
  const games: string[] = [];
  let from = 0;
  let hasMoves = false;
  let ended = false;
  let depth = 0;
  let tags = new Set<string>();
  const startsGame = (p: Part): boolean => {
    if (p.type === 'tag') return hasMoves || (tags.has(p.text) && /\n[ \t]*\n\s*$/.test(text.slice(Math.max(0, p.start - 20), p.start)));
    return p.type === 'word' && ended && depth === 0 && /^(?:\d+\.|[a-hKQRBNO])/.test(p.text);
  };
  try {
    for (const p of scan(text)) {
      if (p.type === '(') depth++;
      else if (p.type === ')') depth = Math.max(0, depth - 1);
      else if (startsGame(p)) {
        games.push(text.slice(from, p.start));
        from = p.start;
        hasMoves = ended = false;
        depth = 0;
        tags = new Set();
      }
      if (p.type === 'tag') tags.add(p.text);
      if (p.type === 'word') {
        hasMoves = true;
        if (depth === 0) ended = RESULT_RE.test(p.text);
      }
    }
  } catch (e) {
    // Parsing the game it is in reports the problem.
    if (!(e instanceof PgnError)) throw e;
  }
  games.push(text.slice(from));
  return games.filter((g) => g.trim().length > 0);
}

/** The tags before the moves. */
export function parseHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const p of scan(text)) {
    if (p.type === 'word') break;
    if (p.type === 'tag') headers[p.text] = p.value!;
  }
  return headers;
}

export function summarizeGames(text: string): GameSummary[] {
  return splitPgnGames(text).map((g, index) => {
    const h = headersOf(g);
    // Fall back to the movetext's termination marker when there is no Result tag.
    const last = /(?:^|\s)(\S{1,7})$/.exec(g.slice(-500).replace(/\{[^}]*\}\s*$/, '').trimEnd())?.[1] ?? '';
    return {
      index,
      white: h.White ?? '?',
      black: h.Black ?? '?',
      result: h.Result ?? (RESULT_RE.test(last) ? resultOf(last) : '*'),
      event: h.Event,
      date: h.Date,
      text: g,
    };
  });
}

/** For listing a game that may not parse. */
function headersOf(text: string): Record<string, string> {
  try {
    return parseHeaders(text);
  } catch {
    return {};
  }
}

interface Token {
  san: string;
  comments: string[];
}

const FIGURINES: Record<string, string> = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' };

/** A written move without its number, annotations and typesetting; '' when nothing is left. */
function cleanMove(word: string): string {
  return word
    .replace(/^\d+[.…]+/, '')
    .replace(/[♔-♟]\uFE0E?/g, (c) => FIGURINES[c[0]!]!)
    .replace(/(?:[!?±∓⩲⩱∞=]|\+-|-\+|\+\/-|-\/\+)+$/, '')
    .replace(/e\.?p\.?$/, '')
    .replace(/\++$/, '+')
    .replace(/^(?:0-0-0|o-o-o)/, 'O-O-O')
    .replace(/^(?:0-0|o-o)/, 'O-O');
}

/** Main-line moves with their comments; skips variations, NAGs, move numbers and novelty signs. */
function tokenizeMovetext(text: string): { tokens: Token[]; result?: string } {
  const tokens: Token[] = [];
  let depth = 0;
  for (const p of scan(text)) {
    if (p.type === '(') depth++;
    else if (p.type === ')') {
      if (depth === 0) throw new PgnError('Unbalanced ")" in the move text.');
      depth--;
    } else if (depth > 0) continue;
    else if (p.type === 'comment') tokens.at(-1)?.comments.push(p.text);
    else if (p.type === 'word') {
      if (RESULT_RE.test(p.text)) return { tokens, result: resultOf(p.text) };
      if (/^(?:--|Z0|null)$/.test(cleanMove(p.text))) throw new PgnError('This game skips a turn (a "null move"), so it can’t be reviewed.');
      if (/^(?:\$\d+|e\.?p\.?|[ND])$/.test(p.text)) continue;
      const san = cleanMove(p.text);
      // Stray numbers, dots and evaluation signs aren't moves.
      if (/[A-Za-z]/.test(san)) tokens.push({ san, comments: [] });
    }
  }
  if (depth !== 0) throw new PgnError('A variation opened with "(" is never closed.');
  return { tokens };
}

/** Time left from a [%clk] comment: h:mm:ss, with days before or without hours. */
export function parseClock(comment: string): number | undefined {
  const m = /\[%clk\s+(?:(?:(\d+):)?(\d+):)?(\d+):(\d{1,2}(?:[.,]\d+)?)\s*\]/.exec(comment);
  if (!m) return undefined;
  const [d, h, min] = [m[1], m[2], m[3]].map((x) => Number(x ?? 0)) as [number, number, number];
  return Math.round((((d * 24 + h) * 60 + min) * 60 + Number(m[4]!.replace(',', '.'))) * 1000);
}

/** The variant named in the tags, unless it is standard chess. */
function variantOf(headers: Record<string, string>): string | null {
  const v = headers.Variant?.trim();
  return v && !/^(?:standard|chess|normal|regular|from position)$/i.test(v) ? v : null;
}

/** FENs are often written without the move counters, or only the board and the turn. */
const fullFen = (fen: string) => {
  const parts = fen.trim().split(/\s+/);
  return [...parts, ...['', 'w', '-', '-', '0', '1'].slice(parts.length)].join(' ');
};

/** Parses one game. Throws PgnError with a message meant for the user. */
export function parsePgn(input: string): Game {
  const text = normalize(input);
  if (!text.trim()) throw new PgnError('Nothing to read: the PGN is empty.');
  const headers = parseHeaders(text);
  let startFen = DEFAULT_POSITION;
  const variant = variantOf(headers);
  const notStandard = () => new PgnError(`This is a ${variant} game. ReVue reviews standard chess only.`);
  if (headers.FEN) {
    startFen = fullFen(headers.FEN);
    const v = validateFen(startFen);
    if (!v.ok) throw variant ? notStandard() : new PgnError(`The FEN tag is not a valid position: ${v.error ?? headers.FEN}`);
  }
  const { tokens, result } = tokenizeMovetext(text);
  const chess = new Chess(startFen);
  const plies: Ply[] = [];
  for (const tok of tokens) {
    const moveNumber = chess.moveNumber();
    const color = chess.turn();
    const mv = playSan(chess, tok.san);
    if (!mv) {
      if (variant) throw notStandard();
      const where = `${moveNumber}${color === 'w' ? '.' : '...'} ${tok.san}`;
      throw new PgnError(`Illegal or unreadable move ${where} (${color === 'w' ? 'White' : 'Black'} to move).`);
    }
    const clocks = tok.comments.map(parseClock).filter((c): c is number => c !== undefined);
    plies.push({
      ply: plies.length + 1,
      moveNumber,
      color,
      san: mv.san,
      uci: mv.from + mv.to + (mv.promotion ?? ''),
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      captured: mv.captured,
      promotion: mv.promotion,
      before: mv.before,
      after: mv.after,
      clockMs: clocks[0],
    });
  }
  if (plies.length === 0 && tokens.length === 0 && !headers.FEN) {
    throw new PgnError('No moves found. Paste a PGN with move text such as "1. e4 e5 2. Nf3".');
  }
  const res = headers.Result && RESULT_RE.test(headers.Result) ? resultOf(headers.Result) : (result ?? '*');
  return {
    headers,
    startFen,
    plies,
    result: res,
    white: headers.White || 'White',
    black: headers.Black || 'Black',
    key: startFen + '|' + plies.map((p) => p.uci).join(' '),
  };
}

/** Plays a written move, also one with a lower-case piece letter ("nf3"); null if illegal. */
function playSan(chess: Chess, san: string): Move | null {
  for (const s of /^[nbrqk]/.test(san) ? [san, san[0]!.toUpperCase() + san.slice(1)] : [san]) {
    try {
      return chess.move(s, { strict: false });
    } catch {
      /* try the next reading */
    }
  }
  return null;
}
