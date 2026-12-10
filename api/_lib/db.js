/* ────────────────────────────────────────────
   Supabase PostgREST 최소 클라이언트 (의존성 없음)
   - SUPABASE_URL, SUPABASE_SECRET_KEY 환경변수 사용 (서버 전용)
   ──────────────────────────────────────────── */

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY 환경변수가 없습니다');
  return { url: url.replace(/\/+$/, ''), key };
}

async function rest(path, { method = 'GET', body, prefer } = {}) {
  const { url, key } = config();
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  // 레거시 service_role 키(JWT)는 Authorization 헤더도 필요, 새 sb_secret_ 키는 apikey 만으로 충분
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]} → ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// 날짜 목록 (트랙별, 내림차순, maxDate 이하만)
export async function listDates(track, maxDate) {
  const cap = maxDate ? `&qt_date=lte.${encodeURIComponent(maxDate)}` : '';
  const rows = await rest(`qt_entries?select=qt_date&track=eq.${encodeURIComponent(track)}${cap}&order=qt_date.desc&limit=5000`);
  return rows.map(r => r.qt_date);
}

export async function getEntry(date, track) {
  const rows = await rest(
    `qt_entries?select=qt_date,track,content_md,bible_ref,media_url,speaker&qt_date=eq.${encodeURIComponent(date)}&track=eq.${encodeURIComponent(track)}&limit=1`
  );
  return rows[0] || null;
}

// 이미 있는 (날짜, 트랙) 집합 — 'YYYY-MM-DD:track'
export async function existingKeys(fromDate, toDate) {
  const rows = await rest(
    `qt_entries?select=qt_date,track&qt_date=gte.${fromDate}&qt_date=lte.${toDate}&limit=10000`
  );
  return new Set(rows.map(r => `${r.qt_date}:${r.track}`));
}

export async function oldestDate() {
  const rows = await rest('qt_entries?select=qt_date&order=qt_date.asc&limit=1');
  return rows[0]?.qt_date || null;
}

export async function upsertEntries(rows) {
  if (rows.length === 0) return;
  await rest('qt_entries?on_conflict=qt_date,track', {
    method: 'POST',
    body: rows,
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
}

export async function logRun(run) {
  try {
    await rest('scrape_runs', { method: 'POST', body: run, prefer: 'return=minimal' });
  } catch (e) {
    console.error('[scrape_runs 기록 실패]', e.message);
  }
}

// ── 나눔 (댓글 · 답글) ──
const COMMENT_COLS = 'id,parent_id,nickname,body,created_at,updated_at,deleted';
const enc = encodeURIComponent;

// 그날 나눔 전부 (본인 확인용 delete_hash / 비밀번호 여부 판단용 pw_hash 포함 — 응답 전에 API 에서 걷어냄)
export async function listComments(date) {
  return rest(
    `qt_comments?select=${COMMENT_COLS},delete_hash,pw_hash&qt_date=eq.${enc(date)}` +
    `&order=created_at.asc&limit=1000`
  );
}

export async function getComment(id) {
  const rows = await rest(`qt_comments?select=id,qt_date,parent_id,deleted,delete_hash,pw_hash&id=eq.${enc(id)}&limit=1`);
  return rows[0] || null;
}

export async function hasReplies(id) {
  const rows = await rest(`qt_comments?select=id&parent_id=eq.${enc(id)}&limit=1`);
  return rows.length > 0;
}

export async function insertComment(row) {
  const rows = await rest(`qt_comments?select=${COMMENT_COLS}`, {
    method: 'POST',
    body: row,
    prefer: 'return=representation',
  });
  return rows[0];
}

export async function updateComment(id, patch) {
  const rows = await rest(`qt_comments?id=eq.${enc(id)}&select=${COMMENT_COLS}`, {
    method: 'PATCH',
    body: patch,
    prefer: 'return=representation',
  });
  return rows[0] || null;
}

export async function removeComment(id) {
  await rest(`qt_comments?id=eq.${enc(id)}`, { method: 'DELETE', prefer: 'return=minimal' });
}

// ── 이모지 반응 ──
export async function listReactions(date) {
  return rest(`qt_reactions?select=target,emoji,voter_hash&qt_date=eq.${enc(date)}&limit=20000`);
}

export async function getReaction(date, target, voter) {
  const rows = await rest(
    `qt_reactions?select=emoji&qt_date=eq.${enc(date)}&target=eq.${enc(target)}&voter_hash=eq.${enc(voter)}&limit=1`
  );
  return rows[0] || null;
}

export async function upsertReaction(row) {
  await rest('qt_reactions?on_conflict=qt_date,target,voter_hash', {
    method: 'POST',
    body: row,
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
}

export async function deleteReactions(date, target, voter) {
  const who = voter ? `&voter_hash=eq.${enc(voter)}` : '';
  await rest(`qt_reactions?qt_date=eq.${enc(date)}&target=eq.${enc(target)}${who}`, {
    method: 'DELETE',
    prefer: 'return=minimal',
  });
}

// 기존 행에 오디오 정보만 채우기 (1회용 백필)
export async function setMedia(date, mediaUrl, speaker) {
  await rest(`qt_entries?qt_date=eq.${encodeURIComponent(date)}`, {
    method: 'PATCH',
    body: { media_url: mediaUrl, speaker },
    prefer: 'return=minimal',
  });
}
