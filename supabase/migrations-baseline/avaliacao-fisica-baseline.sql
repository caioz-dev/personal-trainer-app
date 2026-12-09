-- ============================================================================
-- REFERENCIA DO ESTADO ATUAL - NAO REAPLICAR
-- Avaliacao fisica e exames: physical_assessments, assessment_measurements,
-- assessment_reports, bucket physical-assessments e RPCs relacionadas.
--
-- Reconstruido em 2026-12-09 a partir de consulta SOMENTE DE LEITURA aos
-- catalogos do Postgres (pg_catalog, information_schema, pg_policies,
-- pg_get_functiondef, pg_get_constraintdef, pg_indexes, storage.buckets),
-- rodada pelo Caio no SQL Editor. Nenhuma linha de dados foi lida.
--
-- Este arquivo documenta o banco; ele NAO e uma migration. Nao rodar.
-- A ordem e a forma (CREATE TABLE com constraints separadas) foram montadas a
-- partir dos metadados e podem diferir do DDL original que criou os objetos.
--
-- Fora deste retrato (referenciados, mas nao capturados pela consulta):
--   public.personal_students, public.profiles, public.purge_log,
--   public.purge_files, public.pa_today(), bucket avatars (so as policies).
-- Privilegio por coluna (secao 4): informado pelo Caio a partir de attacl.
-- ============================================================================


-- ── 1. physical_assessments ─────────────────────────────────────────────────
create table public.physical_assessments (
  id            uuid        not null default gen_random_uuid(),
  student_id    uuid,
  personal_id   uuid        not null,
  assessed_at   date        not null,
  title         text        not null,
  file_path     text        not null,
  created_at    timestamptz not null default now(),
  kind          text        not null default 'fisica'::text,
  collected_at  timestamptz,
  lab           text,
  student_name  text
);

alter table public.physical_assessments
  add constraint physical_assessments_pkey primary key (id),
  add constraint physical_assessments_file_path_key unique (file_path),
  add constraint physical_assessments_id_owner_key unique (id, personal_id, student_id),
  add constraint physical_assessments_personal_id_fkey
    foreign key (personal_id) references profiles(id) on delete cascade,
  add constraint physical_assessments_student_id_fkey
    foreign key (student_id) references profiles(id) on delete set null,
  add constraint physical_assessments_file_path_check
    check ((file_path ~ (((('^'::text || personal_id) || '/'::text) || student_id) || '/[0-9a-f-]{36}\.pdf$'::text))),
  add constraint physical_assessments_kind_check
    check ((kind = any (array['fisica'::text, 'exame_sangue'::text]))),
  add constraint physical_assessments_lab_check
    check (((lab is null) or ((char_length(btrim(lab)) >= 1) and (char_length(btrim(lab)) <= 60)))),
  add constraint physical_assessments_student_name_check
    check (((student_name is null) or (char_length(student_name) <= 120))),
  add constraint physical_assessments_title_check
    check (((char_length(btrim(title)) >= 1) and (char_length(btrim(title)) <= 120)));

create index physical_assessments_personal_idx on public.physical_assessments using btree (personal_id);
create index physical_assessments_student_idx  on public.physical_assessments using btree (student_id, assessed_at desc);
-- (unicos physical_assessments_pkey, _file_path_key e _id_owner_key vem das constraints acima)

create trigger physical_assessments_student_name
  before insert on public.physical_assessments
  for each row execute function pa_fill_student_name();

alter table public.physical_assessments enable row level security;   -- force = false


-- ── 2. assessment_measurements ──────────────────────────────────────────────
create table public.assessment_measurements (
  id             uuid        not null default gen_random_uuid(),
  assessment_id  uuid        not null,
  personal_id    uuid        not null,
  student_id     uuid,
  grp            text        not null,
  key            text        not null,
  label          text        not null,
  value          numeric,
  unit           text        not null,
  position       integer     not null default 0,
  created_at     timestamptz not null default now(),
  value_text     text,
  qualifier      text,
  qual_value     text,
  ref_low        numeric,
  ref_high       numeric,
  ref_text       text,
  prev_value     numeric,
  prev_date      date
);

alter table public.assessment_measurements
  add constraint assessment_measurements_pkey primary key (id),
  add constraint assessment_measurements_key unique (assessment_id, grp, key),
  add constraint assessment_measurements_assessment_fkey
    foreign key (assessment_id, personal_id, student_id)
    references physical_assessments(id, personal_id, student_id)
    on update cascade on delete cascade,
  add constraint assessment_measurements_grp_check
    check ((grp = any (array['antropometria'::text, 'perimetria'::text, 'adipometria'::text,
      'resultados'::text, 'bioimpedancia'::text, 'testes'::text, 'hemograma'::text,
      'leucograma'::text, 'bioquimica'::text, 'hepatica'::text, 'eletroforese'::text,
      'hormonios'::text, 'vitaminas'::text, 'sorologias'::text, 'espermograma'::text,
      'outros'::text]))),
  add constraint assessment_measurements_has_value
    check (((value is not null) or (qual_value is not null))),
  add constraint assessment_measurements_key_check
    check ((key ~ '^[a-z][a-z0-9_]{0,39}$'::text)),
  add constraint assessment_measurements_label_check
    check (((char_length(btrim(label)) >= 1) and (char_length(btrim(label)) <= 60))),
  add constraint assessment_measurements_position_check
    check ((("position" >= 0) and ("position" <= 299))),
  add constraint assessment_measurements_prev_check
    check (((prev_value is null) or ((prev_value >= (0)::numeric) and (prev_value < (100000000)::numeric)))),
  add constraint assessment_measurements_qual_value_check
    check (((qual_value is null) or ((char_length(btrim(qual_value)) >= 1) and (char_length(btrim(qual_value)) <= 80)))),
  add constraint assessment_measurements_qualifier_check
    check (((qualifier is null) or (qualifier = any (array['<'::text, '<='::text, '>'::text, '>='::text])))),
  add constraint assessment_measurements_qualifier_value
    check (((qualifier is null) or (value is not null))),
  add constraint assessment_measurements_ref_order
    check (((ref_low is null) or (ref_high is null) or (ref_low <= ref_high))),
  add constraint assessment_measurements_ref_text_check
    check (((ref_text is null) or (char_length(ref_text) <= 120))),
  add constraint assessment_measurements_unit_check
    check ((unit = any (array['cm'::text, 'mm'::text, 'kg'::text, '%'::text, 'kcal'::text,
      'anos'::text, 'l'::text, 'ml/kg/min'::text, 'kgf'::text, 'm'::text, 'km'::text,
      'reps'::text, 's'::text, 'bpm'::text, 'mmHg'::text, 'ohm'::text, 'graus'::text,
      'kg/m2'::text, 'g/ml'::text, 'nivel'::text, 'un'::text, 'mg/dL'::text, 'g/dL'::text,
      'ng/mL'::text, 'pg/mL'::text, 'µg/dL'::text, 'U/L'::text, 'µUI/mL'::text,
      'mUI/mL'::text, 'tera/L'::text, '/µL'::text, 'fL'::text, 'pg'::text,
      'mL/min/1,73m2'::text, 'milhões/mL'::text, 'milhões'::text, 'ml'::text, 'min'::text,
      'pH'::text, 'índice'::text, 'qual'::text]))),
  add constraint assessment_measurements_value_check
    check (((value is null) or ((value >= (0)::numeric) and (value < (100000000)::numeric)))),
  add constraint assessment_measurements_value_text_check
    check (((value_text is null) or (char_length(value_text) <= 40)));

create index assessment_measurements_student_idx
  on public.assessment_measurements using btree (student_id, grp, key);

alter table public.assessment_measurements enable row level security;   -- force = false


-- ── 3. assessment_reports ───────────────────────────────────────────────────
create table public.assessment_reports (
  assessment_id  uuid        not null,
  personal_id    uuid        not null,
  student_id     uuid,
  sections       jsonb       not null,
  source         text        not null default 'pdf_regras'::text,
  confirmed_at   timestamptz not null default now()
);

alter table public.assessment_reports
  add constraint assessment_reports_pkey primary key (assessment_id),
  add constraint assessment_reports_assessment_fkey
    foreign key (assessment_id, personal_id, student_id)
    references physical_assessments(id, personal_id, student_id)
    on update cascade on delete cascade,
  add constraint assessment_reports_sections_check
    check (((jsonb_typeof(sections) = 'array'::text)
      and ((jsonb_array_length(sections) >= 1) and (jsonb_array_length(sections) <= 40))
      and (pg_column_size(sections) <= 65536))),
  add constraint assessment_reports_source_check
    check ((source = any (array['pdf_regras'::text, 'manual'::text])));

create index assessment_reports_student_idx on public.assessment_reports using btree (student_id);

alter table public.assessment_reports enable row level security;   -- force = false


-- ── 4. Privilegios ──────────────────────────────────────────────────────────
-- Nivel de tabela: authenticated tem DELETE, INSERT, SELECT (sem UPDATE de tabela);
-- postgres e service_role: todos.
grant select, insert, delete on public.physical_assessments    to authenticated;
grant select, insert, delete on public.assessment_measurements to authenticated;
grant select, insert, delete on public.assessment_reports      to authenticated;
-- Nivel de coluna (attacl {authenticated=w/postgres}): UPDATE so nestas 4 colunas.
-- Usado pela edicao de titulo/data e de coleta/laboratorio no app.
grant update (assessed_at, title, collected_at, lab) on public.physical_assessments to authenticated;


-- ── 5. Policies: physical_assessments ───────────────────────────────────────
create policy physical_assessments_personal_select on public.physical_assessments
  as permissive for select to authenticated
  using ((personal_id = ( select auth.uid() as uid)));

create policy physical_assessments_personal_insert on public.physical_assessments
  as permissive for insert to authenticated
  with check (((personal_id = auth.uid()) and (get_my_role() = 'personal'::text) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = physical_assessments.student_id) and ps.active)))));

create policy physical_assessments_personal_update on public.physical_assessments
  as permissive for update to authenticated
  using (((personal_id = auth.uid()) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = physical_assessments.student_id) and ps.active)))))
  with check (((personal_id = auth.uid()) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = physical_assessments.student_id) and ps.active)))));

create policy physical_assessments_personal_delete on public.physical_assessments
  as permissive for delete to authenticated
  using (((personal_id = auth.uid()) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = physical_assessments.student_id) and ps.active)))));

create policy physical_assessments_student_select on public.physical_assessments
  as permissive for select to authenticated
  using (((student_id = ( select auth.uid() as uid)) and (exists ( select 1
     from personal_students ps
    where ((ps.student_id = ( select auth.uid() as uid)) and (ps.personal_id = physical_assessments.personal_id)
      and ps.active and (ps.archived_at is null))))));


-- ── 6. Policies: assessment_measurements ────────────────────────────────────
create policy assessment_measurements_personal_select on public.assessment_measurements
  as permissive for select to authenticated
  using ((personal_id = ( select auth.uid() as uid)));

create policy assessment_measurements_personal_insert on public.assessment_measurements
  as permissive for insert to authenticated
  with check (((personal_id = auth.uid()) and (get_my_role() = 'personal'::text) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = assessment_measurements.student_id) and ps.active)))));

create policy assessment_measurements_personal_delete on public.assessment_measurements
  as permissive for delete to authenticated
  using (((personal_id = auth.uid()) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = assessment_measurements.student_id) and ps.active)))));

create policy assessment_measurements_student_select on public.assessment_measurements
  as permissive for select to authenticated
  using (((student_id = ( select auth.uid() as uid)) and (exists ( select 1
     from personal_students ps
    where ((ps.student_id = ( select auth.uid() as uid)) and (ps.personal_id = assessment_measurements.personal_id)
      and ps.active and (ps.archived_at is null))))));


-- ── 7. Policies: assessment_reports ─────────────────────────────────────────
create policy assessment_reports_personal_select on public.assessment_reports
  as permissive for select to authenticated
  using ((personal_id = ( select auth.uid() as uid)));

create policy assessment_reports_personal_insert on public.assessment_reports
  as permissive for insert to authenticated
  with check (((personal_id = auth.uid()) and (get_my_role() = 'personal'::text) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = assessment_reports.student_id) and ps.active)))));

create policy assessment_reports_personal_delete on public.assessment_reports
  as permissive for delete to authenticated
  using (((personal_id = auth.uid()) and (exists ( select 1
     from personal_students ps
    where ((ps.personal_id = auth.uid()) and (ps.student_id = assessment_reports.student_id) and ps.active)))));

create policy assessment_reports_student_select on public.assessment_reports
  as permissive for select to authenticated
  using (((student_id = ( select auth.uid() as uid)) and (exists ( select 1
     from personal_students ps
    where ((ps.student_id = ( select auth.uid() as uid)) and (ps.personal_id = assessment_reports.personal_id)
      and ps.active and (ps.archived_at is null))))));


-- ── 8. Storage: bucket physical-assessments ─────────────────────────────────
-- public = false | file_size_limit = 10485760 (10 MB) | allowed_mime_types = {application/pdf}
-- insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- values ('physical-assessments', 'physical-assessments', false, 10485760, array['application/pdf']);

create policy physical_assessments_obj_insert on storage.objects
  as permissive for insert to authenticated
  with check (((bucket_id = 'physical-assessments'::text)
    and (name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$'::text)
    and ((storage.foldername(name))[1] = (auth.uid())::text)
    and (get_my_role() = 'personal'::text)
    and (exists ( select 1
       from personal_students ps
      where ((ps.personal_id = auth.uid()) and ((ps.student_id)::text = (storage.foldername(objects.name))[2]) and ps.active)))));

create policy physical_assessments_obj_select on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[1] = (auth.uid())::text)
    and (exists ( select 1
       from personal_students ps
      where ((ps.personal_id = auth.uid()) and ((ps.student_id)::text = (storage.foldername(objects.name))[2]) and ps.active)))));

create policy physical_assessments_obj_personal_own_select on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[1] = (( select auth.uid() as uid))::text)
    and (exists ( select 1
       from physical_assessments pa
      where ((pa.file_path = objects.name) and (pa.personal_id = ( select auth.uid() as uid)))))));

create policy physical_assessments_obj_student_select on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[2] = (( select auth.uid() as uid))::text)
    and (exists ( select 1
       from (physical_assessments pa
         join personal_students ps on (((ps.personal_id = pa.personal_id) and (ps.student_id = pa.student_id))))
      where ((pa.file_path = objects.name) and (pa.student_id = ( select auth.uid() as uid))
        and ps.active and (ps.archived_at is null))))));

create policy physical_assessments_obj_select_orphan on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[1] = (( select auth.uid() as uid))::text)
    and (get_my_role() = 'personal'::text)
    and (created_at < (now() - '01:00:00'::interval))
    and (not (exists ( select 1
       from physical_assessments pa
      where (pa.file_path = objects.name))))));

create policy physical_assessments_obj_select_purged on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[1] = (( select auth.uid() as uid))::text)
    and (exists ( select 1
       from purge_files pf
      where ((pf.file_path = objects.name) and (pf.personal_id = ( select auth.uid() as uid)))))
    and (not (exists ( select 1
       from physical_assessments pa
      where (pa.file_path = objects.name))))));

create policy physical_assessments_obj_delete on storage.objects
  as permissive for delete to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[1] = (auth.uid())::text)
    and (exists ( select 1
       from personal_students ps
      where ((ps.personal_id = auth.uid()) and ((ps.student_id)::text = (storage.foldername(objects.name))[2]) and ps.active)))));

create policy physical_assessments_obj_delete_orphan on storage.objects
  as permissive for delete to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[1] = (( select auth.uid() as uid))::text)
    and (get_my_role() = 'personal'::text)
    and (created_at < (now() - '01:00:00'::interval))
    and (not (exists ( select 1
       from physical_assessments pa
      where (pa.file_path = objects.name))))));

create policy physical_assessments_obj_delete_purged on storage.objects
  as permissive for delete to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[1] = (( select auth.uid() as uid))::text)
    and (exists ( select 1
       from purge_files pf
      where ((pf.file_path = objects.name) and (pf.personal_id = ( select auth.uid() as uid)))))
    and (not (exists ( select 1
       from physical_assessments pa
      where (pa.file_path = objects.name))))));

-- Outras policies de storage.objects existentes (bucket avatars, publico para leitura):
-- avatars_public_select (select, public), avatars_insert_own, avatars_update_own,
-- avatars_delete_own (authenticated, pasta 1 = auth.uid()). Fora do escopo.


-- ── 9. Funcoes ──────────────────────────────────────────────────────────────
-- Privilegio EXECUTE (acl):
--   get_my_role, purge_assessment, purge_student_assessments, retention_report,
--   save_assessment_data: postgres, authenticated, service_role
--   pa_fill_student_name (trigger): postgres, service_role
-- SECURITY DEFINER: todas, exceto save_assessment_data (INVOKER).
-- Todas com search_path = public.

CREATE OR REPLACE FUNCTION public.get_my_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select role from public.profiles where id = auth.uid() $function$;

CREATE OR REPLACE FUNCTION public.pa_fill_student_name()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.student_name := null;
  if new.student_id is not null then
    select left(name, 120) into new.student_name
      from public.profiles where id = new.student_id;
  end if;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.purge_assessment(p_id uuid, p_motivo text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_path text;
  v_date date;
  v_kind text;
begin
  if auth.uid() is null
     or coalesce(public.get_my_role(), '') <> 'personal' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if p_motivo is null or p_motivo not in ('vencido', 'titular') then
    raise exception 'motivo inválido' using errcode = '22023';
  end if;
  select file_path, assessed_at, kind
    into v_path, v_date, v_kind
    from public.physical_assessments
   where id = p_id and personal_id = auth.uid()
     for update;
  if not found then
    raise exception 'exame não encontrado' using errcode = 'P0002';
  end if;
  if p_motivo = 'vencido'
     and v_date + interval '5 years' > public.pa_today() then
    raise exception 'ainda dentro do prazo de guarda'
      using errcode = '22023';
  end if;
  insert into public.purge_log (personal_id, assessed_at, kind,
                                motivo)
  values (auth.uid(), v_date, v_kind, p_motivo);
  delete from public.physical_assessments where id = p_id;
  insert into public.purge_files (file_path, personal_id)
  values (v_path, auth.uid())
  on conflict (file_path) do nothing;
  return v_path;
end
$function$;

CREATE OR REPLACE FUNCTION public.purge_student_assessments(p_student uuid)
 RETURNS SETOF text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null
     or coalesce(public.get_my_role(), '') <> 'personal' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if p_student is null then
    raise exception 'aluno inválido' using errcode = '22023';
  end if;
  insert into public.purge_log (personal_id, assessed_at, kind,
                                motivo)
  select auth.uid(), assessed_at, kind, 'titular'
    from public.physical_assessments
   where personal_id = auth.uid() and student_id = p_student;
  return query
    with d as (
      delete from public.physical_assessments
       where personal_id = auth.uid() and student_id = p_student
      returning file_path
    ), i as (
      insert into public.purge_files (file_path, personal_id)
      select d.file_path, auth.uid() from d
      on conflict (file_path) do nothing
    )
    select d.file_path from d;
end
$function$;

CREATE OR REPLACE FUNCTION public.retention_report()
 RETURNS TABLE(assessment_id uuid, kind text, title text, assessed_at date, expires_on date, student_label text, reason text, file_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select pa.id, pa.kind, pa.title, pa.assessed_at,
         (pa.assessed_at + interval '5 years')::date,
         coalesce(pa.student_name, 'Aluno'),
         case
           when pa.assessed_at + interval '5 years'
                <= public.pa_today() then 'vencido'
           when pa.student_id is null then 'aluno_excluido'
           else 'sem_vinculo'
         end,
         pa.file_path
    from public.physical_assessments pa
   where pa.personal_id = auth.uid()
     and public.get_my_role() = 'personal'
     and (pa.assessed_at + interval '5 years' <= public.pa_today()
          or pa.student_id is null
          or not exists (
            select 1 from public.personal_students ps
             where ps.personal_id = pa.personal_id
               and ps.student_id = pa.student_id
               and ps.active))
  union all
  select null, null, null, null, null, null, 'arquivo_orfao', o.name
    from storage.objects o
   where o.bucket_id = 'physical-assessments'
     and public.get_my_role() = 'personal'
     and (storage.foldername(o.name))[1] = auth.uid()::text
     and (o.created_at < now() - interval '1 hour'
          or exists (
            select 1 from public.purge_files pf
             where pf.file_path = o.name
               and pf.personal_id = auth.uid()))
     and not exists (
       select 1 from public.physical_assessments pa
        where pa.file_path = o.name)
$function$;

CREATE OR REPLACE FUNCTION public.save_assessment_data(p_assessment_id uuid, p_measurements jsonb, p_report jsonb, p_source text DEFAULT 'pdf_regras'::text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_personal uuid;
  v_student  uuid;
  v_kind     text;
  v_n        integer;
begin
  if auth.uid() is null then
    raise exception 'sem usuário' using errcode = '28000';
  end if;
  if p_source is null or p_source not in ('pdf_regras', 'manual') then
    raise exception 'origem inválida' using errcode = '22023';
  end if;
  select personal_id, student_id, kind
    into v_personal, v_student, v_kind
    from public.physical_assessments
   where id = p_assessment_id and personal_id = auth.uid();
  if not found then
    raise exception 'avaliação não encontrada' using errcode = 'P0002';
  end if;
  if jsonb_typeof(coalesce(p_measurements, '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_measurements, '[]')) > 200 then
    raise exception 'medidas inválidas' using errcode = '22023';
  end if;
  if p_report is not null
     and jsonb_typeof(p_report -> 'sections') <> 'array' then
    raise exception 'relatório inválido' using errcode = '22023';
  end if;
  -- Grupo da avaliação física só em kind 'fisica'; de exame só em exame.
  if exists (
    select 1
      from jsonb_to_recordset(coalesce(p_measurements, '[]'))
        as x(grp text)
     where (v_kind = 'fisica') is distinct from (x.grp in (
             'antropometria', 'perimetria', 'adipometria',
             'resultados', 'bioimpedancia', 'testes'))) then
    raise exception 'grupo incompatível com o tipo'
      using errcode = '22023';
  end if;

  delete from public.assessment_measurements
   where assessment_id = p_assessment_id;
  delete from public.assessment_reports
   where assessment_id = p_assessment_id;

  insert into public.assessment_measurements
    (assessment_id, personal_id, student_id, grp, key, label, value,
     unit, position, value_text, qualifier, qual_value, ref_low,
     ref_high, ref_text, prev_value, prev_date)
  select p_assessment_id, v_personal, v_student,
         x.grp, x.key, x.label, x.value, x.unit,
         coalesce(x.position, 0), x.value_text, x.qualifier,
         x.qual_value, x.ref_low, x.ref_high, x.ref_text,
         x.prev_value, x.prev_date
    from jsonb_to_recordset(coalesce(p_measurements, '[]'))
      as x(grp text, key text, label text, value numeric,
           unit text, position integer, value_text text,
           qualifier text, qual_value text, ref_low numeric,
           ref_high numeric, ref_text text, prev_value numeric,
           prev_date date);
  get diagnostics v_n = row_count;

  if p_report is not null then
    insert into public.assessment_reports
      (assessment_id, personal_id, student_id, sections, source)
    values (p_assessment_id, v_personal, v_student,
            p_report -> 'sections', p_source);
  end if;
  return v_n;
end
$function$;

-- ============================================================================
-- FIM - REFERENCIA, NAO REAPLICAR
-- ============================================================================
