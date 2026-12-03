-- Study Material v2: every file belongs to a syllabus topic and a level (Basic / Brain Teaser).
-- Run after supabase/study_materials.sql. Safe to rerun.
alter table public.study_materials
  add column if not exists level text not null default 'basic';

alter table public.study_materials drop constraint if exists study_materials_level_check;
alter table public.study_materials
  add constraint study_materials_level_check check (level in ('basic', 'brain_teaser'));

update public.study_materials set chapter = 'General' where btrim(chapter) = '';

create index if not exists study_materials_topic_idx
  on public.study_materials(class_level, subject, chapter, level);
