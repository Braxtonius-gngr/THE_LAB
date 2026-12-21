-- 0013 · pleasure: server-owned desire + coarse body state + character sex metadata.
-- (Numbered 0013 because 0012_wishes.sql already occupies 0012 in this repo.)
--
-- desire is a need (drifts like hunger, nudged by the mind and by life);
-- the live body state (arousal, strokes, climax) is simulated on the page and
-- only its coarse record is kept here. sex/orientation per character so the
-- mind knows what works for whom. relationships.attraction already exists.

alter table public.characters
  add column if not exists sex jsonb;

alter table public.character_state
  add column if not exists pleasure jsonb not null default
    '{"desire":0.3,"arousal":0.05,"phase":"calm","mode":null,"partner":null,"last_released_at":null}'::jsonb;

-- the men: both male, both can penetrate, both receptive anally
update public.characters
  set sex = '{"gender":"male","orientation":"bi","penetrative":true,"receptive":{"vaginal":false,"anal":true},"openness":0.55}'::jsonb
  where id = '00000000-0000-4000-8000-000000000101'; -- Marco

update public.characters
  set sex = '{"gender":"male","orientation":"gay","penetrative":true,"receptive":{"vaginal":false,"anal":true},"openness":0.75}'::jsonb
  where id = '00000000-0000-4000-8000-000000000102'; -- Dante

-- the visitor (Brax): male, bi - change to suit
update public.characters
  set sex = '{"gender":"male","orientation":"bi","penetrative":true,"receptive":{"vaginal":false,"anal":true},"openness":0.7}'::jsonb
  where id = '00000000-0000-4000-8000-000000000001'; -- Brax

alter table public.characters enable row level security;       -- (idempotent; service role only)
alter table public.character_state enable row level security;
