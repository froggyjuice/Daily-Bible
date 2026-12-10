// 😊 이모지 반응 — 카톡·인스타 DM 처럼 대상마다 한 사람 한 개, 같은 걸 다시 누르면 취소, 다른 걸 누르면 바꿈
//   POST /api/reactions { date, target: 'day' | 'c:<댓글 id>', emoji, token }
//   → { reactions }  (그날 전체 집계 — GET /api/comments 와 같은 모양)
import { getComment, getReaction, upsertReaction, deleteReactions } from './_lib/db.js';
import { EMOJIS, tokenHash, validToken, validDate, reactionSummary } from './_lib/nanum.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

  const { date, target, emoji, token } = req.body || {};
  if (!validDate(date) || !validToken(token) || !/^(day|c:\d{1,15})$/.test(target || '') || !EMOJIS.includes(emoji)) {
    return res.status(400).json({ error: 'invalid params' });
  }

  try {
    if (target !== 'day') {
      const c = await getComment(target.slice(2));
      if (!c || c.qt_date !== date || c.deleted) return res.status(404).json({ error: '글을 찾을 수 없어요' });
    }
    const voter = tokenHash(token);
    const cur = await getReaction(date, target, voter);
    if (cur?.emoji === emoji) await deleteReactions(date, target, voter);
    else await upsertReaction({ qt_date: date, target, emoji, voter_hash: voter, created_at: new Date().toISOString() });

    return res.status(200).json({ reactions: await reactionSummary(date, voter) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'db error' });
  }
}
