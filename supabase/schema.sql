-- Run this script in the Supabase SQL Editor before starting the app.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role text not null default 'student' check (role in ('teacher', 'student')),
  section text,
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  subject text not null,
  instructions text not null,
  due_at timestamptz,
  attachment_url text,
  published boolean not null default true,
  allow_resubmissions boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  content text,
  attachment_url text,
  submitted_at timestamptz not null default now(),
  score numeric(6, 2) check (score is null or score >= 0),
  feedback text,
  constraint submissions_one_per_student unique (activity_id, student_id)
);

create index if not exists activities_teacher_id_idx on public.activities (teacher_id);
create index if not exists submissions_activity_id_idx on public.submissions (activity_id);
create index if not exists submissions_student_id_idx on public.submissions (student_id);

-- New signups are always students. Promote trusted teachers manually from the
-- Supabase SQL Editor; auth user metadata can never assign the teacher role.
create or replace function public.create_student_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role, section)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'student',
    nullif(new.raw_user_meta_data ->> 'section', '')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.create_student_profile();

create or replace function public.is_teacher_of_activity(target_activity uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.activities a
    join public.profiles p on p.id = a.teacher_id
    where a.id = target_activity
      and a.teacher_id = (select auth.uid())
      and p.role = 'teacher'
  );
$$;

create or replace function public.can_view_student_profile(target_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.submissions s
    join public.activities a on a.id = s.activity_id
    where s.student_id = target_student
      and a.teacher_id = (select auth.uid())
  );
$$;

grant execute on function public.is_teacher_of_activity(uuid) to authenticated;
grant execute on function public.can_view_student_profile(uuid) to authenticated;
revoke all on function public.is_teacher_of_activity(uuid) from public;
revoke all on function public.can_view_student_profile(uuid) from public;

grant select on public.profiles, public.activities, public.submissions to authenticated;
grant insert, update, delete on public.activities to authenticated;
grant insert on public.submissions to authenticated;

alter table public.profiles enable row level security;
alter table public.activities enable row level security;
alter table public.submissions enable row level security;

drop policy if exists "Read own profile and classmates of activities" on public.profiles;
create policy "Read own profile and classmates of activities"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.can_view_student_profile(id));

drop policy if exists "Update own profile details" on public.profiles;
create policy "Update own profile details"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Keep role changes out of the browser-facing API. Service-role/admin SQL can
-- still provision teachers.
revoke update on public.profiles from authenticated;
grant update (full_name, section) on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated;

drop policy if exists "Authenticated users read published activities" on public.activities;
create policy "Authenticated users read published activities"
  on public.activities for select to authenticated
  using (published or teacher_id = (select auth.uid()));

drop policy if exists "Teachers create their activities" on public.activities;
create policy "Teachers create their activities"
  on public.activities for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'
    )
  );

drop policy if exists "Teachers update their activities" on public.activities;
create policy "Teachers update their activities"
  on public.activities for update to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'
    )
  )
  with check (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'
    )
  );

drop policy if exists "Teachers delete their activities" on public.activities;
create policy "Teachers delete their activities"
  on public.activities for delete to authenticated
  using (
    teacher_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'teacher'
    )
  );

drop policy if exists "Students read their submissions and teachers read class submissions" on public.submissions;
create policy "Students read their submissions and teachers read class submissions"
  on public.submissions for select to authenticated
  using (
    student_id = (select auth.uid())
    or public.is_teacher_of_activity(activity_id)
  );

drop policy if exists "Students submit to published activities" on public.submissions;
create policy "Students submit to published activities"
  on public.submissions for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'student'
    )
    and exists (
      select 1 from public.activities a
      where a.id = activity_id and a.published
    )
    and score is null
    and feedback is null
  );

drop policy if exists "Students resubmit ungraded work when allowed" on public.submissions;
create policy "Students resubmit ungraded work when allowed"
  on public.submissions for update to authenticated
  using (
    student_id = (select auth.uid())
    and score is null
    and exists (
      select 1 from public.activities a
      where a.id = activity_id and a.allow_resubmissions and a.published
    )
  )
  with check (
    student_id = (select auth.uid())
    and score is null
    and exists (
      select 1 from public.activities a
      where a.id = activity_id and a.allow_resubmissions and a.published
    )
  );

drop policy if exists "Teachers grade their activity submissions" on public.submissions;
create policy "Teachers grade their activity submissions"
  on public.submissions for update to authenticated
  using (public.is_teacher_of_activity(activity_id))
  with check (public.is_teacher_of_activity(activity_id));

revoke update on public.submissions from authenticated;
grant update (content, attachment_url, submitted_at, score, feedback)
  on public.submissions to authenticated;

create or replace function public.guard_submission_updates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.role() = 'authenticated' and auth.uid() = old.student_id then
    if new.id is distinct from old.id
      or new.activity_id is distinct from old.activity_id
      or new.student_id is distinct from old.student_id
      or new.score is distinct from old.score
      or new.feedback is distinct from old.feedback then
      raise exception 'Students can only edit their ungraded submission content.';
    end if;
  elsif auth.role() = 'authenticated'
    and public.is_teacher_of_activity(old.activity_id) then
    if new.id is distinct from old.id
      or new.activity_id is distinct from old.activity_id
      or new.student_id is distinct from old.student_id
      or new.content is distinct from old.content
      or new.attachment_url is distinct from old.attachment_url
      or new.submitted_at is distinct from old.submitted_at then
      raise exception 'Teachers can only update a submission grade and feedback.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_submission_updates on public.submissions;
create trigger guard_submission_updates
  before update on public.submissions
  for each row execute procedure public.guard_submission_updates();

-- Private buckets: database rows hold object paths, not public URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('activity-attachments', 'activity-attachments', false, 10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']),
  ('student-submissions', 'student-submissions', false, 10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Teachers upload activity attachments" on storage.objects;
create policy "Teachers upload activity attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'activity-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_teacher_of_activity(((storage.foldername(name))[2])::uuid)
  );

drop policy if exists "Read authorized activity attachments" on storage.objects;
create policy "Read authorized activity attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'activity-attachments'
    and exists (
      select 1 from public.activities a
      where a.id = ((storage.foldername(name))[2])::uuid
        and a.teacher_id::text = (storage.foldername(name))[1]
        and (a.published or a.teacher_id = (select auth.uid()))
    )
  );

drop policy if exists "Students upload their own submission attachments" on storage.objects;
create policy "Students upload their own submission attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'student-submissions'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.activities a
      where a.id = ((storage.foldername(name))[2])::uuid and a.published
    )
  );

drop policy if exists "Students and activity teachers read submission attachments" on storage.objects;
create policy "Students and activity teachers read submission attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'student-submissions'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (
        public.is_teacher_of_activity(((storage.foldername(name))[2])::uuid)
        and exists (
          select 1 from public.submissions s
          where s.activity_id = ((storage.foldername(name))[2])::uuid
            and s.student_id::text = (storage.foldername(name))[1]
            and s.attachment_url = name
        )
      )
    )
  );
