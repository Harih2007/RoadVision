create table if not exists public.rv_sessions (
id uuid primary key, owner uuid not null default auth.uid() references auth.users on delete cascade,
created_at timestamptz not null default now(), count integer not null check(count>=0)
);
alter table public.rv_sessions enable row level security;
grant select, insert, update, delete on public.rv_sessions to authenticated;
create policy "Own session index" on public.rv_sessions for all to authenticated
using ((select auth.uid())=owner) with check ((select auth.uid())=owner);
insert into storage.buckets (id,name,public,allowed_mime_types)
values ('roadvision','roadvision',false,array['application/json']) on conflict (id) do nothing;
create policy "Private session files" on storage.objects for all to authenticated
using (bucket_id='roadvision' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='roadvision' and (storage.foldername(name))[1]=(select auth.uid())::text);
