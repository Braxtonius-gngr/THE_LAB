-- Wishes: things wished for in the Wish Room (lab/wish.html) and made by Meshy text-to-3D through the
-- `wish` edge function. A wish is a preview task, then a refine (texture) task, then a GLB kept in the
-- public `wishes` storage bucket. prop_id/size_cm are set when the wish is one of the props in
-- tools/props/bar-brief.md, so tools/props/fetch-wishes.mjs can bake it into the catalog at its real size.
create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  prompt text not null,
  prop_id text,                 -- e.g. 'b-barstool' (bar brief); null for a free wish
  size_cm jsonb,                -- target size [w, h, d] in cm, when known
  status text not null default 'preview' check (status in ('preview', 'refine', 'done', 'failed')),
  preview_task text,
  refine_task text,
  progress int not null default 0,
  glb_path text,                -- path in the wishes bucket once done
  thumbnail text,
  error text,
  test boolean not null default false,   -- made with Meshy's test-mode key (sample model, no credits)
  kept boolean not null default false    -- the owner chose to keep it as a prop
);
create index if not exists wishes_created_at on public.wishes (created_at desc);
alter table public.wishes enable row level security;   -- no policies: only the function (service role) reads or writes

-- the finished models, readable by the page and the bake script
insert into storage.buckets (id, name, public) values ('wishes', 'wishes', true) on conflict (id) do nothing;
