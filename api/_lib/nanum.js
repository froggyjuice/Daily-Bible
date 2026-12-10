/* ────────────────────────────────────────────
   💬 나눔 게시판 공용 — 본인 확인(브라우저 토큰 · 비밀번호), 입력 검사, 반응 집계
   ──────────────────────────────────────────── */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { listReactions } from './db.js';
import { todayKst } from './scrape.js';

export const EMOJIS = ['❤️', '🙏', '👍', '😊', '😮', '😢'];

// 브라우저마다 localStorage 에 만든 임의 토큰 → 서버에는 해시만 저장
export const tokenHash = token => createHash('sha256').update(`qt-comment-v1:${token}`).digest('hex');
export const validToken = t => typeof t === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(t);
export const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d <= todayKst();
export const validId = id => /^\d{1,15}$/.test(String(id ?? ''));

// 비밀번호 — 정하면 다른 기기에서도 수정·삭제 가능 (scrypt + 소금)
export const validPassword = pw => typeof pw === 'string' && pw.length >= 4 && pw.length <= 32;

export function hashPassword(pw) {
  const salt = randomBytes(12).toString('base64url');
  return `s1$${salt}$${scryptSync(pw, salt, 32).toString('base64url')}`;
}

export function checkPassword(pw, stored) {
  if (!stored || !validPassword(pw)) return false;
  const [, salt, h] = stored.split('$');
  if (!salt || !h) return false;
  const a = scryptSync(pw, salt, 32);
  const b = Buffer.from(h, 'base64url');
  return a.length === b.length && timingSafeEqual(a, b);
}

// 그날 반응 → { day: {counts:{'❤️':3}, mine:'🙏'|null}, 'c:12': {...} }
export async function reactionSummary(date, voter) {
  const rows = await listReactions(date);
  const out = {};
  for (const r of rows) {
    const t = (out[r.target] ||= { counts: {}, mine: null });
    t.counts[r.emoji] = (t.counts[r.emoji] || 0) + 1;
    if (voter && r.voter_hash === voter) t.mine = r.emoji;
  }
  return out;
}
