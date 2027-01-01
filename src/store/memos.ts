import type { EngineSettings } from '../engine/types';
import { settingsTag } from '../lib/analyzed';
import type { ReviewMemo } from '../lib/review/review';

/** Labelled moves of the games reviewed last, so that opening one the background queue has just reviewed doesn't label it again. */
const memos = new Map<string, ReviewMemo>();
/** A full list: a quick pass and a full review each, and a few more. */
const KEEP = 48;

export function memoFor(gameKey: string, settings: EngineSettings): ReviewMemo {
  const key = `${settingsTag(settings)}|${gameKey}`;
  const memo = memos.get(key) ?? new Map();
  memos.delete(key);
  memos.set(key, memo);
  if (memos.size > KEEP) memos.delete(memos.keys().next().value!);
  return memo;
}
