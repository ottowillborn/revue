import { Chess, DEFAULT_POSITION, validateFen } from 'chess.js';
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

const RESULT_RE = /^(1-0|0-1|1\/2-1\/2|\*)$/;

/**
 * Splits a PGN file into games. A new game starts at a tag line that follows
 * movetext. Files without any tags are treated as a single game.
 */
export function splitPgnGames(text: string): string[] {
  const lines = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const games: string[] = [];
  let cur: string[] = [];
  let hasMoves = false;
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('[') && hasMoves) {
      games.push(cur.join('\n'));
      cur = [];
      hasMoves = false;
    }
    if (t && !t.startsWith('[') && !t.startsWith('%')) hasMoves = true;
    cur.push(line);
  }
  if (cur.some((l) => l.trim())) games.push(cur.join('\n'));
  return games.filter((g) => g.trim().length > 0);
}

export function parseHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const re = /^\s*\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) headers[m[1]!] = m[2]!.replace(/\\(.)/g, '$1');
  return headers;
}

export function summarizeGames(text: string): GameSummary[] {
  return splitPgnGames(text).map((g, index) => {
    const h = parseHeaders(g);
    return {
      index,
      white: h.White ?? '?',
      black: h.Black ?? '?',
      // Fall back to the movetext's termination marker when there is no Result tag.
      result: h.Result ?? /(1-0|0-1|1\/2-1\/2|\*)\s*$/.exec(g.trim())?.[1] ?? '*',
      event: h.Event,
      date: h.Date,
      text: g,
    };
  });
}

interface Token {
  san: string;
  comments: string[];
}

/** Strips tags, comments, variations and NAGs; returns main-line SAN tokens. */
function tokenizeMovetext(text: string): { tokens: Token[]; result?: string } {
  // Drop tag pairs and escape lines.
  const body = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => !/^\s*\[.*\]\s*$/.test(l) && !l.startsWith('%'))
    .join('\n');

  const tokens: Token[] = [];
  let result: string | undefined;
  let depth = 0;
  let i = 0;
  const n = body.length;
  while (i < n) {
    const c = body[i]!;
    if (c === '{') {
      const end = body.indexOf('}', i + 1);
      if (end < 0) throw new PgnError('A comment opened with "{" is never closed.');
      if (depth === 0 && tokens.length) tokens[tokens.length - 1]!.comments.push(body.slice(i + 1, end));
      i = end + 1;
      continue;
    }
    if (c === ';') {
      const end = body.indexOf('\n', i);
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (c === '(') {
      depth++;
      i++;
      continue;
    }
    if (c === ')') {
      if (depth === 0) throw new PgnError('Unbalanced ")" in the move text.');
      depth--;
      i++;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && !/[\s{}();]/.test(body[j]!)) j++;
    const word = body.slice(i, j);
    i = j;
    if (depth > 0) continue;
    if (RESULT_RE.test(word)) {
      result = word;
      continue;
    }
    if (/^\$\d+$/.test(word) || word === 'e.p.') continue;
    // Move numbers, possibly glued to the move: "12." "12..." "12.Nf3"
    const num = /^\d+\.+(.*)$/.exec(word);
    const san = (num ? num[1]! : word).replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
    if (!san || /^\d+$/.test(san)) continue;
    tokens.push({ san, comments: [] });
  }
  if (depth !== 0) throw new PgnError('A variation opened with "(" is never closed.');
  return { tokens, result };
}

export function parseClock(comment: string): number | undefined {
  const m = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/.exec(comment);
  if (!m) return undefined;
  return Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000);
}

/** Parses one game. Throws PgnError with a message meant for the user. */
export function parsePgn(text: string): Game {
  if (!text.trim()) throw new PgnError('Nothing to read: the PGN is empty.');
  const headers = parseHeaders(text);
  let startFen = DEFAULT_POSITION;
  if (headers.FEN) {
    const v = validateFen(headers.FEN);
    if (!v.ok) throw new PgnError(`The FEN tag is not a valid position: ${v.error ?? headers.FEN}`);
    startFen = headers.FEN;
  }
  const { tokens, result } = tokenizeMovetext(text);
  const chess = new Chess(startFen);
  const plies: Ply[] = [];
  for (const tok of tokens) {
    const before = chess.fen();
    const moveNumber = Number(before.split(' ')[5]);
    const color = chess.turn();
    let mv;
    try {
      mv = chess.move(tok.san, { strict: false });
    } catch {
      mv = null;
    }
    if (!mv) {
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
  const res = headers.Result && RESULT_RE.test(headers.Result) ? headers.Result : (result ?? '*');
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
