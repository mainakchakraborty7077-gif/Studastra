-- Study Material library: Class 9, 10, 11, 12 × Physics, Chemistry, Mathematics, Biology.
-- Run once in Supabase SQL Editor (after supabase/schema.sql, which creates public.is_admin()).
-- Safe to rerun.
--
-- Files live in a PRIVATE storage bucket "study-materials" that accepts ANY file type
-- (JPG, JPEG, PNG, PDF, DOCX, PPTX, XLSX, MP4, MP3, ZIP …). Students only get short-lived
-- signed links for files that are published.

create table if not exists public.study_materials (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  class_level text not null check (class_level in ('9', '10', '11', '12')),
  subject text not null check (subject in ('Physics', 'Chemistry', 'Mathematics', 'Biology')),
  chapter text not null default '' check (char_length(chapter) <= 200),
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 300),
  file_type text not null default 'application/octet-stream',
  file_size bigint not null default 0,
  published boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists study_materials_class_subject_idx
  on public.study_materials(class_level, subject, created_at desc);

alter table public.study_materials enable row level security;

revoke all on table public.study_materials from anon, authenticated;
grant select, insert, update, delete on table public.study_materials to authenticated;

drop policy if exists "students read published study materials" on public.study_materials;
create policy "students read published study materials" on public.study_materials
  for select to authenticated
  using (published or (select public.is_admin()));

drop policy if exists "admins insert study materials" on public.study_materials;
create policy "admins insert study materials" on public.study_materials
  for insert to authenticated
  with check ((select public.is_admin()) and created_by = (select auth.uid()));

drop policy if exists "admins update study materials" on public.study_materials;
create policy "admins update study materials" on public.study_materials
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "admins delete study materials" on public.study_materials;
create policy "admins delete study materials" on public.study_materials
  for delete to authenticated
  using ((select public.is_admin()));

-- Private bucket, every file type allowed (allowed_mime_types = null), up to 500 MB per file.
-- Note: Supabase also has a project-wide upload cap (Free plan: 50 MB). Raise it under
-- Project Settings → Storage if you are on a paid plan and need bigger files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-materials', 'study-materials', false, 524288000, null)
on conflict (id) do update set
  public = false,
  file_size_limit = 524288000,
  allowed_mime_types = null;

drop policy if exists "students read published study files" on storage.objects;
create policy "students read published study files" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'study-materials'
    and (
      (select public.is_admin())
      or exists (
        select 1 from public.study_materials m
        where m.file_path = storage.objects.name and m.published
      )
    )
  );

drop policy if exists "admins upload study files" on storage.objects;
create policy "admins upload study files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'study-materials' and (select public.is_admin()));

drop policy if exists "admins update study files" on storage.objects;
create policy "admins update study files" on storage.objects
  for update to authenticated
  using (bucket_id = 'study-materials' and (select public.is_admin()))
  with check (bucket_id = 'study-materials' and (select public.is_admin()));

drop policy if exists "admins delete study files" on storage.objects;
create policy "admins delete study files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'study-materials' and (select public.is_admin()));
alter table public.study_materials
  add column if not exists level text not null default 'basic';

alter table public.study_materials drop constraint if exists study_materials_level_check;
alter table public.study_materials
  add constraint study_materials_level_check check (level in ('basic', 'brain_teaser'));

update public.study_materials set chapter = 'General' where btrim(chapter) = '';

create index if not exists study_materials_topic_idx
  on public.study_materials(class_level, subject, chapter, level);
