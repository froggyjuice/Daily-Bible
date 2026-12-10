/* ────────────────────────────────────────────
   💬 오늘의 나눔 — 그날 말씀 나눔을 다 같이 보는 게시판
   - 닉네임으로 쓰기, 비밀번호(선택)를 정하면 다른 기기에서도 수정·삭제
   - 답글(한 단계), 글마다 이모지 반응(카톡·인스타 DM 처럼 한 사람 한 개), 그날 말씀에 남기는 마음
   app.js 다음에 로드 — currentDate, todayKST, formatDateKo, apiFetch, showToast, pilgrimEarn 사용
   ──────────────────────────────────────────── */

const NANUM_EMOJI = ['❤️', '🙏', '👍', '😊', '😮', '😢'];
const NANUM_FACES = ['🐑', '🕊️', '🌱', '🐟', '🌾', '🍇', '🌿', '⭐', '🐥', '🌻', '🐳', '🍀'];

let nanum = { date: null, comments: [], reactions: {} };
let nanumSort = 'new';        // 'new' 최신순 | 'top' 공감순
let nanumReplyTo = null;      // { id, nickname } — 답글 쓰는 중
let nanumEditing = null;      // 고치는 중인 글 id
let nanumPicker = null;       // 반응 고르기 열린 대상 ('c:12')
let nanumPoll = null;
let nanumPw = '';             // 이번 방문에 한 번 입력한 비밀번호 (저장하지 않음)

try { if (localStorage.getItem('nanumSort') === 'top') nanumSort = 'top'; } catch {}

function commentToken() {
  try {
    let t = localStorage.getItem('commentToken');
    if (!t) {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      t = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      localStorage.setItem('commentToken', t);
    }
    return t;
  } catch { return ''; }
}

function nanumPost(url, body) {
  return apiFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: commentToken(), ...body }),
  }, true);
}

// 날짜를 고를 때(app.js selectDate) · 창을 열 때 · 30초마다(창이 열려 있을 때)
async function loadComments(dateStr, { quiet = false } = {}) {
  if (!dateStr) return;
  if (nanum.date !== dateStr) {
    nanum = { date: dateStr, comments: [], reactions: {} };
    nanumReplyTo = nanumEditing = nanumPicker = null;
  }
  if (!quiet) {
    setCommentCount(null);
    if (nanumIsOpen()) document.getElementById('comment-list').innerHTML = '<li class="comment-empty">불러오는 중…</li>';
  }
  try {
    const data = await apiFetch(`/api/comments?date=${dateStr}`, {
      headers: { 'X-Comment-Token': commentToken() }, cache: 'no-store',
    });
    if (currentDate !== dateStr) return;
    nanum = { date: dateStr, comments: data.comments || [], reactions: data.reactions || {} };
    setCommentCount(nanum.comments.filter(c => !c.deleted).length);
    if (nanumIsOpen()) renderNanum();
  } catch {
    if (!quiet && nanumIsOpen()) document.getElementById('comment-list').innerHTML = '<li class="comment-empty">나눔을 불러오지 못했어요</li>';
  }
}

function setCommentCount(n) {
  const label = n ? String(n) : '';
  document.getElementById('comment-badge').textContent = label;
  document.getElementById('nanum-count').textContent = label;
  document.getElementById('nanum-open').classList.toggle('has', !!n);
}


// ═══════════════════════════════════════════
//  창 열기 / 닫기
// ═══════════════════════════════════════════
function openNanum() {
  if (!currentDate) { showToast('본문을 불러온 뒤에 볼 수 있어요', 'info'); return; }
  const modal = document.getElementById('nanum-modal');
  const backdrop = document.getElementById('nanum-backdrop');
  modal.style.display = 'flex';
  backdrop.style.display = 'block';
  try { document.getElementById('comment-nick').value ||= localStorage.getItem('commentNick') || ''; } catch {}
  renderNanum();
  loadComments(currentDate, { quiet: true });
  clearInterval(nanumPoll);
  nanumPoll = setInterval(() => {
    // 고치는 중 · 반응 고르는 중에는 화면을 갈아엎지 않음
    if (document.visibilityState === 'visible' && !nanumEditing && !nanumPicker) loadComments(currentDate, { quiet: true });
  }, 30000);
  setTimeout(() => { modal.classList.add('active'); backdrop.classList.add('active'); }, 10);
}

function closeNanum() {
  if (!nanumIsOpen()) return;
  clearInterval(nanumPoll);
  nanumEditing = nanumPicker = null;
  const modal = document.getElementById('nanum-modal');
  const backdrop = document.getElementById('nanum-backdrop');
  modal.classList.remove('active');
  backdrop.classList.remove('active');
  document.body.classList.remove('typing');
  setTimeout(() => { modal.style.display = 'none'; backdrop.style.display = 'none'; }, 250);
}

function nanumIsOpen() {
  return document.getElementById('nanum-modal').style.display === 'flex';
}


// ═══════════════════════════════════════════
//  그리기
// ═══════════════════════════════════════════
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function nanumFace(nick) {
  let h = 0;
  for (const ch of nick) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return NANUM_FACES[h % NANUM_FACES.length];
}

function nanumTime(iso) {
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

function reactionTotal(target) {
  const r = nanum.reactions[target];
  return r ? Object.values(r.counts).reduce((a, b) => a + b, 0) : 0;
}

function renderNanum() {
  const date = nanum.date || currentDate;
  document.getElementById('nanum-date').textContent =
    date ? `${formatDateKo(date)}${date === todayKST() ? ' · 오늘' : ''}` : '';

  renderMood();

  document.getElementById('nanum-sort-new').classList.toggle('active', nanumSort === 'new');
  document.getElementById('nanum-sort-top').classList.toggle('active', nanumSort === 'top');

  const roots = nanum.comments.filter(c => !c.parent_id);
  const replies = {};
  for (const c of nanum.comments) if (c.parent_id) (replies[c.parent_id] ||= []).push(c);
  // 지운 글은 답글이 남아 있을 때만 자리 표시
  const visible = roots.filter(c => !c.deleted || replies[c.id]?.length);

  const score = c => reactionTotal(`c:${c.id}`) + (replies[c.id]?.length || 0) * 0.5;
  visible.sort(nanumSort === 'top'
    ? (a, b) => score(b) - score(a) || (b.created_at > a.created_at ? 1 : -1)
    : (a, b) => (b.created_at > a.created_at ? 1 : -1));

  const list = document.getElementById('comment-list');
  list.innerHTML = '';
  const live = nanum.comments.filter(c => !c.deleted);
  const people = new Set(live.map(c => c.nickname)).size;
  document.getElementById('nanum-summary').textContent =
    live.length ? `${people}명이 ${live.length}개의 나눔을 남겼어요` : '';

  if (!visible.length) {
    list.appendChild(el('li', 'comment-empty nn-empty', '아직 나눔이 없어요. 오늘 말씀에서 받은 은혜를 처음으로 나눠 주세요 🙂'));
  } else {
    visible.forEach((c, i) => list.appendChild(nanumItem(c, replies[c.id] || [], nanumSort === 'top' ? i + 1 : 0)));
  }
  renderReplying();
}

// 그날 말씀에 남기는 마음
function renderMood() {
  const box = document.getElementById('nanum-mood-btns');
  box.innerHTML = '';
  const r = nanum.reactions.day || { counts: {}, mine: null };
  for (const e of NANUM_EMOJI) {
    const n = r.counts[e] || 0;
    const b = el('button', 'nn-mood' + (r.mine === e ? ' on' : ''));
    b.type = 'button';
    b.append(el('span', 'nn-mood-emoji', e), el('span', 'nn-mood-n', n ? String(n) : ''));
    b.title = r.mine === e ? '내 마음 취소' : '이 마음 남기기';
    b.onclick = () => react('day', e);
    box.appendChild(b);
  }
  const total = reactionTotal('day');
  document.getElementById('nanum-mood-total').textContent = total ? `${total}명` : '';
}

function nanumItem(c, replies, rank) {
  const li = el('li', 'nn-item' + (c.mine ? ' mine' : '') + (c.deleted ? ' deleted' : '') + (c.parent_id ? ' reply' : ''));
  li.id = `nn-${c.id}`;

  const head = el('div', 'nn-head');
  if (rank && rank <= 3 && reactionTotal(`c:${c.id}`) > 0) head.appendChild(el('span', 'nn-rank', ['🥇', '🥈', '🥉'][rank - 1]));
  head.append(el('span', 'nn-face', c.deleted ? '🍃' : nanumFace(c.nickname)));
  if (!c.deleted) head.append(el('b', 'nn-nick', c.nickname));
  if (c.mine && !c.deleted) head.append(el('span', 'nn-me', '나'));
  head.append(el('span', 'nn-time', nanumTime(c.created_at) + (c.updated_at && !c.deleted ? ' · 수정됨' : '')));
  li.appendChild(head);

  const target = `c:${c.id}`;

  if (nanumEditing === c.id) {
    const ta = el('textarea', 'nanum-input nn-edit');
    ta.value = c.body;
    ta.maxLength = 1000;
    ta.rows = 3;
    const row = el('div', 'nn-edit-row');
    const cancel = el('button', 'chip', '취소');
    cancel.onclick = () => { nanumEditing = null; renderNanum(); };
    const save = el('button', 'login-btn primary', '저장');
    save.onclick = () => saveEdit(c, ta.value, save);
    row.append(cancel, save);
    li.append(ta, row);
    setTimeout(() => ta.focus(), 0);
  } else {
    const body = el('p', 'nn-body', c.body);
    // 인스타처럼 두 번 톡톡 → ❤️
    if (!c.deleted) body.ondblclick = () => react(target, '❤️');
    li.appendChild(body);
  }

  if (!c.deleted && nanumEditing !== c.id) {
    const foot = el('div', 'nn-foot');
    const r = nanum.reactions[target];
    if (r) {
      for (const e of NANUM_EMOJI) {
        if (!r.counts[e]) continue;
        const b = el('button', 'nn-react' + (r.mine === e ? ' on' : ''), `${e} ${r.counts[e]}`);
        b.type = 'button';
        b.onclick = () => react(target, e);
        foot.appendChild(b);
      }
    }
    const add = el('button', 'nn-react nn-react-add' + (nanumPicker === target ? ' on' : ''), '☺︎+');
    add.type = 'button';
    add.title = '마음 남기기';
    add.onclick = () => { nanumPicker = nanumPicker === target ? null : target; renderNanum(); };
    foot.appendChild(add);

    const acts = el('span', 'nn-acts');
    const reply = el('button', 'nn-act', c.parent_id ? '답글' : `💬 답글${replies.length ? ' ' + replies.length : ''}`);
    reply.onclick = () => startReply(c);
    acts.appendChild(reply);
    if (c.mine || c.locked) {
      const key = c.mine ? '' : '🔑';
      const ed = el('button', 'nn-act', `${key}수정`);
      ed.onclick = () => startEdit(c);
      const del = el('button', 'nn-act nn-del', `${key}삭제`);
      del.onclick = () => deleteNanum(c);
      acts.append(ed, del);
    }
    foot.appendChild(acts);
    li.appendChild(foot);

    if (nanumPicker === target) {
      const pick = el('div', 'nn-picker');
      for (const e of NANUM_EMOJI) {
        const b = el('button', 'nn-pick' + (r?.mine === e ? ' on' : ''), e);
        b.type = 'button';
        b.onclick = () => { nanumPicker = null; react(target, e); };
        pick.appendChild(b);
      }
      li.appendChild(pick);
    }
  }

  if (replies.length) {
    const ul = el('ul', 'nn-replies');
    for (const rc of replies) ul.appendChild(nanumItem(rc, [], 0));
    li.appendChild(ul);
  }
  return li;
}

function renderReplying() {
  const bar = document.getElementById('nanum-replying');
  if (!nanumReplyTo) { bar.style.display = 'none'; return; }
  bar.style.display = '';
  document.getElementById('nanum-replying-to').textContent = `${nanumReplyTo.nickname}님에게 답글 쓰는 중`;
}


// ═══════════════════════════════════════════
//  동작
// ═══════════════════════════════════════════
function setNanumSort(s) {
  nanumSort = s;
  try { localStorage.setItem('nanumSort', s); } catch {}
  renderNanum();
}

async function react(target, emoji) {
  if (!nanum.date) return;
  // 바로 반영하고(낙관적 갱신) 서버 결과로 맞춤
  const r = (nanum.reactions[target] ||= { counts: {}, mine: null });
  if (r.mine) r.counts[r.mine] = Math.max(0, (r.counts[r.mine] || 0) - 1) || undefined;
  r.mine = r.mine === emoji ? null : emoji;
  if (r.mine) r.counts[r.mine] = (r.counts[r.mine] || 0) + 1;
  for (const k of Object.keys(r.counts)) if (!r.counts[k]) delete r.counts[k];
  renderNanum();
  try {
    const res = await nanumPost('/api/reactions', { date: nanum.date, target, emoji });
    if (!res.reactions) throw new Error(res.error || '실패');
    nanum.reactions = res.reactions;
  } catch (e) {
    showToast('마음을 남기지 못했어요: ' + e.message, 'error');
    loadComments(nanum.date, { quiet: true });
    return;
  }
  renderNanum();
}

function startReply(c) {
  const root = c.parent_id ? nanum.comments.find(x => x.id === c.parent_id) || c : c;
  nanumReplyTo = { id: root.id, nickname: c.nickname };
  renderReplying();
  const ta = document.getElementById('comment-body');
  if (c.parent_id && !ta.value.startsWith(`@${c.nickname}`)) ta.value = `@${c.nickname} ${ta.value}`;
  ta.focus();
}

function cancelReply() {
  nanumReplyTo = null;
  renderReplying();
}

function askPassword(c) {
  if (c.mine) return '';
  const pw = prompt('글을 쓸 때 정한 비밀번호를 입력하세요', nanumPw);
  if (pw == null) return null;
  nanumPw = pw;
  return pw;
}

function startEdit(c) {
  nanumPicker = null;
  nanumEditing = c.id;
  renderNanum();
}

async function saveEdit(c, text, btn) {
  if (!text.trim()) { showToast('내용을 적어 주세요', 'info'); return; }
  const password = askPassword(c);
  if (password == null) return;
  btn.disabled = true;
  try {
    const res = await nanumPost('/api/comments', { action: 'edit', id: c.id, body: text, password });
    if (!res.comment) { showToast(res.error || '수정하지 못했어요', 'error'); return; }
    nanumEditing = null;
    await loadComments(nanum.date, { quiet: true });
    showToast('✏️ 고쳤어요', 'success', 1500);
  } catch (e) {
    showToast('수정하지 못했어요: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function deleteNanum(c) {
  const password = askPassword(c);
  if (password == null) return;
  if (!confirm(c.parent_id ? '이 답글을 지울까요?' : '이 나눔을 지울까요?')) return;
  try {
    const res = await nanumPost('/api/comments', { action: 'delete', id: c.id, password });
    if (!res.ok) { showToast(res.error || '지우지 못했어요', 'error'); return; }
    if (nanumReplyTo?.id === c.id) nanumReplyTo = null;
    await loadComments(nanum.date, { quiet: true });
  } catch (e) {
    showToast('지우지 못했어요: ' + e.message, 'error');
  }
}

// ✏️ 오늘 내 메모를 나눔 칸으로 가져오기
function nanumFromMemo() {
  let memo = '';
  try { memo = localStorage.getItem(`memo:${currentDate}`) || ''; } catch {}
  if (!memo.trim()) { showToast('이 날짜에 적어 둔 메모가 없어요', 'info'); return; }
  const ta = document.getElementById('comment-body');
  ta.value = ta.value.trim() ? `${ta.value.trim()}\n${memo.trim()}` : memo.trim();
  ta.value = ta.value.slice(0, 1000);
  ta.focus();
}

async function submitComment(event) {
  event.preventDefault();
  if (!currentDate) return;
  const nickEl = document.getElementById('comment-nick');
  const pwEl = document.getElementById('comment-pw');
  const bodyEl = document.getElementById('comment-body');
  const btn = document.getElementById('comment-submit');
  if (pwEl.value && (pwEl.value.length < 4 || pwEl.value.length > 32)) {
    showToast('비밀번호는 4~32자로 정해 주세요', 'info');
    pwEl.focus();
    return;
  }
  btn.disabled = true;
  try {
    const res = await nanumPost('/api/comments', {
      action: 'create',
      date: currentDate,
      nickname: nickEl.value,
      body: bodyEl.value,
      password: pwEl.value || undefined,
      parent_id: nanumReplyTo?.id,
    });
    if (!res.comment) { showToast(res.error || '등록하지 못했어요', 'error'); return; }
    try { localStorage.setItem('commentNick', nickEl.value.trim()); } catch {}
    if (pwEl.value) nanumPw = pwEl.value;
    bodyEl.value = '';
    const wasReply = !!nanumReplyTo;
    nanumReplyTo = null;
    if (!wasReply) { nanumSort = 'new'; }
    await loadComments(currentDate, { quiet: true });
    document.getElementById(`nn-${res.comment.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    showToast(wasReply ? '💬 답글을 달았어요' : '💬 나눔을 올렸어요', 'success', 1800);
    pilgrimEarn('note');   // 순례길 ✏️ 걸음 (하루 한 번)
  } catch (e) {
    showToast('등록하지 못했어요: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

// Ctrl/⌘ + Enter 로 올리기
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.id === 'comment-body') {
    document.getElementById('comment-form').requestSubmit();
  }
});
