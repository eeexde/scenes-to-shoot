-- Per-user daily call counter for the draft-card spend cap.
create table public.usage (
  user_id uuid not null,
  day date not null,
  count int not null default 0,
  primary key (user_id, day)
);

-- RLS on with no policies: clients can't touch it; the edge function uses the service role.
alter table public.usage enable row level security;
