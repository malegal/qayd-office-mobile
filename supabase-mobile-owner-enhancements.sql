-- ============================================================================
-- ترقية تطبيق الهاتف للمالك (قيد):
-- 1) جدول منظم المواعيد والمقابلات (office_appointments) + سياسات الأمان
-- 2) صلاحيات قراءة والرد على رسائل بوابة العميل (portal_submissions)
-- 3) اعتماد ترحيل الجلسات المرسل من هاتف المالك تلقائياً (إن استُخدم approval_requests)
-- نفّذ هذا الملف مرة واحدة داخل Supabase SQL Editor
-- ============================================================================

-- 1) جدول المواعيد والمقابلات
create table if not exists public.office_appointments (
  id text primary key,
  office_id text not null,
  title text not null,
  appointment_date text not null,
  appointment_time text,
  client_name text,
  client_phone text,
  case_id text,
  location text,
  notes text,
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_office_appointments_office_date
  on public.office_appointments (office_id, appointment_date);

alter table public.office_appointments enable row level security;

drop policy if exists "qayd_members_manage_appointments" on public.office_appointments;
create policy "qayd_members_manage_appointments"
  on public.office_appointments
  for all
  to authenticated
  using (
    exists (
      select 1 from public.office_members m
      where m.user_id = auth.uid()
        and m.office_id::text = office_appointments.office_id::text
    )
  )
  with check (
    exists (
      select 1 from public.office_members m
      where m.user_id = auth.uid()
        and m.office_id::text = office_appointments.office_id::text
    )
  );

-- 2) صلاحيات رسائل بوابة العميل (portal_submissions) + مرفقات البوابة
drop policy if exists "qayd_authenticated_select_portal_submissions" on public.portal_submissions;
create policy "qayd_authenticated_select_portal_submissions"
  on public.portal_submissions
  for select
  to authenticated
  using (true);

drop policy if exists "qayd_authenticated_update_portal_submissions" on public.portal_submissions;
create policy "qayd_authenticated_update_portal_submissions"
  on public.portal_submissions
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "qayd_authenticated_read_portal_attachments" on storage.objects;
create policy "qayd_authenticated_read_portal_attachments"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'portal-attachments');

-- 3) اعتماد طلبات الجلسات المرسلة من المالك تلقائياً (طبقة أمان إضافية)
create or replace function public.auto_approve_owner_mobile_session()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payload jsonb := coalesce(new.payload, '{}'::jsonb);
  v_case record;
begin
  if new.entity_type = 'session'
     and auth.uid() is not null
     and public.has_office_role(new.office_id::text, array['manager']::text[]) then

    if new.action = 'update' then
      update public.sessions
      set
        decision = coalesce(v_payload->>'decision', decision),
        case_status = coalesce(v_payload->>'case_status', case_status),
        required_action = coalesce(v_payload->>'required_action', required_action),
        updated_at = now()
      where id = new.entity_id;

    elsif new.action = 'create' then
      select legal_file_id, court_name, circuit into v_case
      from public.cases
      where id = (v_payload->>'case_id')
      limit 1;

      insert into public.sessions (
        id, office_id, case_id, legal_file_id, session_date, case_status,
        court_name, circuit, decision, required_action, notes, created_at, updated_at
      ) values (
        new.entity_id,
        new.office_id,
        coalesce(v_payload->>'case_id', ''),
        coalesce(nullif(v_payload->>'legal_file_id', ''), v_case.legal_file_id),
        coalesce(nullif(v_payload->>'session_date', ''), current_date::text),
        coalesce(nullif(v_payload->>'case_status', ''), 'مؤجلة'),
        coalesce(nullif(v_payload->>'court_name', ''), v_case.court_name, ''),
        coalesce(nullif(v_payload->>'circuit', ''), v_case.circuit),
        coalesce(v_payload->>'decision', ''),
        nullif(v_payload->>'required_action', ''),
        nullif(v_payload->>'reason', ''),
        now(),
        now()
      )
      on conflict (id) do update set
        session_date = excluded.session_date,
        case_status = excluded.case_status,
        decision = excluded.decision,
        required_action = excluded.required_action,
        updated_at = now();
    end if;

    new.status := 'approved';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_auto_approve_owner_mobile_session on public.approval_requests;
create trigger trg_auto_approve_owner_mobile_session
  before insert on public.approval_requests
  for each row
  execute function public.auto_approve_owner_mobile_session();
