-- 💬 오늘의 나눔 게시판 확장 — 대댓글 · 비밀번호(다른 기기에서 수정/삭제) · 수정 표시 · 이모지 반응
-- Supabase 대시보드 → SQL Editor 에 붙여넣고 Run. (여러 번 실행해도 안전)

alter table public.qt_comments
  add column if not exists parent_id  bigint references public.qt_comments(id) on delete cascade,  -- 답글이면 원글 id (한 단계만)
  add column if not exists pw_hash    text,                                  -- scrypt(비밀번호) — 없으면 이 브라우저에서만 수정/삭제
  add column if not exists updated_at timestamptz,                          -- 수정한 시각
  add column if not exists deleted    boolean not null default false;       -- 답글이 달린 글을 지우면 자리만 남김

create index if not exists qt_comments_parent on public.qt_comments (parent_id);

-- 나눔 글자 수 500 → 1000
alter table public.qt_comments drop constraint if exists qt_comments_body_check;
alter table public.qt_comments add constraint qt_comments_body_check check (char_length(body) between 1 and 1000);

-- 이모지 반응 (카톡·인스타 DM 처럼 글마다 한 사람 한 개, 같은 걸 다시 누르면 취소)
--   target: 'day' = 그날 말씀 자체에 남기는 마음, 'c:<댓글 id>' = 나눔 글/답글
create table if not exists public.qt_reactions (
  id         bigserial   primary key,
  qt_date    date        not null,
  target     text        not null check (target ~ '^(day|c:[0-9]+)$'),
  emoji      text        not null check (emoji in ('❤️', '🙏', '👍', '😊', '😮', '😢')),
  voter_hash text        not null,          -- sha256(브라우저 토큰)
  created_at timestamptz not null default now(),
  unique (qt_date, target, voter_hash)
);
create index if not exists qt_reactions_date on public.qt_reactions (qt_date);

-- 이모지 목록 (이미 이 파일을 실행했던 경우에도 최신 목록으로 맞춤)
alter table public.qt_reactions drop constraint if exists qt_reactions_emoji_check;
alter table public.qt_reactions add constraint qt_reactions_emoji_check check (emoji in ('❤️', '🙏', '👍', '😊', '😮', '😢'));

alter table public.qt_reactions enable row level security;
revoke all on public.qt_reactions from anon, authenticated;
