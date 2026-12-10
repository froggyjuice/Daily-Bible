// 💬 오늘의 나눔 — 날짜별 (매일성경/순 공통 — 같은 성경 본문). 계정 없이 닉네임으로 쓰고, 답글은 한 단계까지
//   GET  /api/comments?date=          (헤더 X-Comment-Token: 내 글 표시 · 내 반응 표시용)
//        → { comments: [{id, parent_id, nickname, body, created_at, updated_at, deleted, mine, locked}], reactions }
//   POST /api/comments  { action: 'create', date, nickname, body, token, password?, parent_id? }
//                       { action: 'edit',   id, body, token, password? }
//                       { action: 'delete', id, token, password? }
//   DELETE /api/comments?id=&token=   (예전 화면 호환)
// 본인 확인: 쓴 브라우저의 토큰이 맞거나, 글을 쓸 때 정한 비밀번호가 맞으면 수정·삭제 가능
import { listComments, getComment, hasReplies, insertComment, updateComment, removeComment, deleteReactions } from './_lib/db.js';
import {
  tokenHash, validToken, validDate, validId, validPassword, hashPassword, checkPassword, reactionSummary,
} from './_lib/nanum.js';

const DELETED_BODY = '(삭제된 나눔이에요)';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  try {
    if (req.method === 'GET') {
      const { date } = req.query;
      if (!validDate(date)) return res.status(400).json({ error: 'invalid params' });
      const token = req.headers['x-comment-token'];
      const mine = validToken(token) ? tokenHash(token) : null;
      const [rows, reactions] = await Promise.all([listComments(date), reactionSummary(date, mine)]);
      return res.status(200).json({
        comments: rows.map(({ delete_hash, pw_hash, ...c }) => ({
          ...c, mine: !!mine && delete_hash === mine, locked: !!pw_hash,
        })),
        reactions,
      });
    }

    if (req.method === 'DELETE') {   // 예전 화면(캐시된 app.js) 호환
      const { id, token } = req.query;
      return await remove(res, id, token, null);
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });

    const b = req.body || {};
    const action = b.action || 'create';
    if (action === 'create') return await create(res, b);
    if (action === 'edit') return await edit(res, b);
    if (action === 'delete') return await remove(res, b.id, b.token, b.password);
    return res.status(400).json({ error: 'invalid action' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'db error' });
  }
}

function cleanBody(body) {
  const text = String(body || '').trim();
  return text.length >= 1 && text.length <= 1000 ? text : null;
}

async function create(res, { date, nickname, body, token, password, parent_id }) {
  const nick = String(nickname || '').trim();
  const text = cleanBody(body);
  if (!validDate(date) || !validToken(token)) return res.status(400).json({ error: 'invalid params' });
  if (nick.length < 1 || nick.length > 20) return res.status(400).json({ error: '닉네임은 1~20자예요' });
  if (!text) return res.status(400).json({ error: '나눔은 1~1000자예요' });
  if (password && !validPassword(password)) return res.status(400).json({ error: '비밀번호는 4~32자예요' });

  // 답글은 한 단계만 — 답글에 답하면 원글 아래로
  let parentId = null;
  if (parent_id != null && parent_id !== '') {
    if (!validId(parent_id)) return res.status(400).json({ error: 'invalid params' });
    const parent = await getComment(parent_id);
    if (!parent || parent.qt_date !== date) return res.status(404).json({ error: '원글을 찾을 수 없어요' });
    parentId = parent.parent_id || parent.id;
  }

  const row = await insertComment({
    qt_date: date,
    parent_id: parentId,
    nickname: nick,
    body: text,
    delete_hash: tokenHash(token),
    pw_hash: password ? hashPassword(password) : null,
  });
  return res.status(201).json({ comment: { ...row, mine: true, locked: !!password } });
}

// 쓴 브라우저이거나 비밀번호가 맞으면 통과 — 아니면 응답을 보내고 null
async function authorize(res, id, token, password) {
  if (!validId(id)) { res.status(400).json({ error: 'invalid params' }); return null; }
  const row = await getComment(id);
  if (!row) { res.status(404).json({ error: '이미 지워진 글이에요' }); return null; }
  if (validToken(token) && row.delete_hash === tokenHash(token)) return row;
  if (password && checkPassword(password, row.pw_hash)) return row;
  res.status(403).json({
    error: password ? '비밀번호가 맞지 않아요' : row.pw_hash ? '비밀번호를 입력해 주세요' : '이 글을 쓴 브라우저에서만 고칠 수 있어요',
  });
  return null;
}

async function edit(res, { id, body, token, password }) {
  const text = cleanBody(body);
  if (!text) return res.status(400).json({ error: '나눔은 1~1000자예요' });
  const row = await authorize(res, id, token, password);
  if (!row) return;
  if (row.deleted) return res.status(400).json({ error: '삭제된 글은 고칠 수 없어요' });
  const updated = await updateComment(id, { body: text, updated_at: new Date().toISOString() });
  return res.status(200).json({ comment: updated });
}

async function remove(res, id, token, password) {
  const row = await authorize(res, id, token, password);
  if (!row) return;
  await deleteReactions(row.qt_date, `c:${row.id}`);
  // 다른 사람의 답글이 달려 있으면 답글은 두고 자리만 남김
  if (!row.parent_id && await hasReplies(row.id)) {
    await updateComment(row.id, { body: DELETED_BODY, deleted: true, updated_at: new Date().toISOString() });
  } else {
    await removeComment(row.id);
  }
  return res.status(200).json({ ok: true });
}
