-- ─── ZNAJOMI I UDOSTĘPNIANIE TRENINGÓW ───────────────────────────────────────
-- Znajomego dodaje się stałym kodem z profilu (albo QR z nim); druga osoba akceptuje.
-- Treningu nikt nie widzi automatycznie: właściciel wysyła go wybranym znajomym
-- albo tworzy publiczny link. Dostęp sprawdza API (service role); RLS bez polityk.

alter table profiles add column if not exists friend_code text unique;

-- Jedna para = jeden wiersz, zawsze user_a < user_b.
create table if not exists friendships (
  user_a text not null,
  user_b text not null,
  requested_by text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz default now(),
  accepted_at timestamptz,
  primary key (user_a, user_b),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);

create index if not exists friendships_user_b_idx on friendships (user_b);

alter table friendships enable row level security;

-- recipient_id = wysłane znajomemu; token = publiczny link (/w/TOKEN). Dokładnie jedno z nich.
create table if not exists workout_shares (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references workouts(id) on delete cascade,
  owner_id text not null,
  recipient_id text,
  token text unique,
  seen_at timestamptz,
  created_at timestamptz default now(),
  check ((recipient_id is null) <> (token is null))
);

create unique index if not exists workout_shares_recipient_idx
  on workout_shares (workout_id, recipient_id) where recipient_id is not null;
create unique index if not exists workout_shares_link_idx
  on workout_shares (workout_id) where token is not null;
create index if not exists workout_shares_inbox_idx on workout_shares (recipient_id, created_at desc);

alter table workout_shares enable row level security;
