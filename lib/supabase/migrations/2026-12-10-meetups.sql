-- ─── WSPÓLNE TRENINGI (umawianie się ze znajomymi) ───────────────────────────
-- Organizator zaprasza znajomych na dzień, godzinę i siłownię (z mapy OpenStreetMap).
-- Siłownia jest zapisana w spotkaniu; „Moje siłownie” to te z poprzednich spotkań.
-- Dostęp sprawdza API (service role); RLS bez polityk.

create table if not exists meetups (
  id uuid primary key default gen_random_uuid(),
  organizer_id text not null,
  starts_at timestamptz not null,
  gym_name text not null check (char_length(gym_name) between 1 and 120),
  gym_address text,
  gym_lat double precision,
  gym_lon double precision,
  -- Kopia planu z szablonu organizatora: { name, exercises: [{ name, sets, reps }] }.
  plan jsonb,
  note text check (char_length(note) <= 500),
  status text not null default 'planned' check (status in ('planned', 'cancelled')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists meetups_organizer_idx on meetups (organizer_id, starts_at desc);

create table if not exists meetup_participants (
  meetup_id uuid not null references meetups(id) on delete cascade,
  user_id text not null,
  response text not null default 'invited' check (response in ('invited', 'going', 'declined')),
  responded_at timestamptz,
  seen_at timestamptz,
  primary key (meetup_id, user_id)
);

create index if not exists meetup_participants_user_idx on meetup_participants (user_id);

alter table meetups enable row level security;
alter table meetup_participants enable row level security;
