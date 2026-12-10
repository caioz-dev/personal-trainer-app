-- ============================================================================
-- REFERENCIA DO ESTADO ATUAL - NAO REAPLICAR
-- Avaliacao fisica e exames: physical_assessments, assessment_measurements,
-- assessment_reports, purge_log, purge_files, assessment_photos, buckets
-- physical-assessments e assessment-photos e RPCs relacionadas.
--
-- Reconstruido em 2026-12-09 a partir de consulta SOMENTE DE LEITURA aos
-- catalogos do Postgres (pg_catalog, information_schema, pg_policies,
-- pg_get_functiondef, pg_get_constraintdef, pg_indexes, storage.buckets),
-- rodada pelo Caio no SQL Editor. Nenhuma linha de dados foi lida.
--
-- Atualizado em 2026-12-09, apos a Fase 1 (registro manual, rascunho/publicar,
-- sexo/idade/objetivo/avaliador, indices e Rikli & Jones), com os mesmos
-- SELECTs de catalogo rodados via MCP (so leitura, nenhuma linha de dado).
-- Passa a incluir purge_log, purge_files e pa_today(), antes so referenciados.
--
-- Atualizado em 2026-12-10, apos a Fase 3 (fotos da avaliacao), com SELECTs de
-- catalogo via MCP (information_schema.columns, pg_constraint, pg_indexes,
-- pg_get_triggerdef, pg_policies, pg_get_functiondef, pg_class.relacl,
-- pg_proc.proacl, storage.buckets; nenhuma linha de dado). Entram: tabela
-- assessment_photos (secao 3c), coluna purge_files.bucket, policies da tabela
-- (7b) e do bucket assessment-photos (8b), funcoes de gatilho e o
-- retention_report com o motivo foto_solta (md5 iguais ao banco). As outras 6
-- funcoes da secao 9 foram conferidas por md5 contra o banco: iguais (o banco
-- guarda o corpo de algumas com CRLF; aqui ficam com LF).
-- Policies 7b e 8b: expressoes copiadas como o pg_policies devolve.
--
-- Este arquivo documenta o banco; ele NAO e uma migration. Nao rodar.
-- A ordem e a forma (CREATE TABLE com constraints separadas) foram montadas a
-- partir dos metadados e podem diferir do DDL original que criou os objetos.
--
-- Fora deste retrato (referenciados, mas nao capturados pela consulta):
--   public.personal_students, public.profiles, bucket avatars (so as policies).
-- purge_log.id: bigint GENERATED ALWAYS AS IDENTITY (pg_attribute.attidentity
-- = 'a', sequencia public.purge_log_id_seq), conferido em 2026-12-09.
-- Privilegio por coluna (secao 4): lido de attacl.
-- ============================================================================


-- ── 1. physical_assessments ─────────────────────────────────────────────────
create table public.physical_assessments (
  id                 uuid        not null default gen_random_uuid(),
  student_id         uuid,
  personal_id        uuid        not null,
  assessed_at        date        not null,
  title              text        not null,
  file_path          text,                                      -- Fase 1: nulo na avaliacao manual
  created_at         timestamptz not null default now(),
  kind               text        not null default 'fisica'::text,
  collected_at       timestamptz,
  lab                text,
  student_name       text,
  published_at       timestamptz,                               -- Fase 1: nulo = rascunho (aluno nao ve)
  entry_source       text        not null default 'pdf'::text,  -- Fase 1: 'pdf' | 'manual'
  sex                text,                                      -- Fase 1
  age_at_assessment  integer,                                   -- Fase 1
  objetivo           text,                                      -- Fase 1
  avaliador          text                                       -- Fase 1
);

alter table public.physical_assessments
  add constraint physical_assessments_pkey primary key (id),
  add constraint physical_assessments_file_path_key unique (file_path),
  add constraint physical_assessments_id_owner_key unique (id, personal_id, student_id),
  add constraint physical_assessments_personal_id_fkey
    foreign key (personal_id) references profiles(id) on delete cascade,
  add constraint physical_assessments_student_id_fkey
    foreign key (student_id) references profiles(id) on delete set null,
  add constraint physical_assessments_age_check
    check (((age_at_assessment is null) or ((age_at_assessment >= 1) and (age_at_assessment <= 120)))),
  add constraint physical_assessments_avaliador_check
    check (((avaliador is null) or (char_length(avaliador) <= 120))),
  add constraint physical_assessments_entry_source_check
    check ((entry_source = any (array['pdf'::text, 'manual'::text]))),
  -- Fase 1: PDF exige caminho no padrao; manual (so fisica) exige caminho nulo.
  add constraint physical_assessments_file_path_check
    check ((((entry_source = 'pdf'::text) and (file_path is not null)
             and (file_path ~ (((('^'::text || personal_id) || '/'::text) || student_id) || '/[0-9a-f-]{36}\.pdf$'::text)))
         or ((entry_source = 'manual'::text) and (kind = 'fisica'::text) and (file_path is null)))),
  add constraint physical_assessments_kind_check
    check ((kind = any (array['fisica'::text, 'exame_sangue'::text]))),
  add constraint physical_assessments_lab_check
    check (((lab is null) or ((char_length(btrim(lab)) >= 1) and (char_length(btrim(lab)) <= 60)))),
  add constraint physical_assessments_objetivo_check
    check (((objetivo is null) or (char_length(objetivo) <= 300))),
  add constraint physical_assessments_sex_check
    check (((sex is null) or (sex = any (array['M'::text, 'F'::text])))),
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
  value          numeric(10,4),                             -- tipo real no banco (conferido 2026-12-09 no ensaio da 2c: 22003 acima de 999999.9999)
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
      'resultados'::text, 'bioimpedancia'::text, 'testes'::text,
      'indices'::text, 'rikli_jones'::text,                       -- Fase 1
      'hemograma'::text,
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
      'kg/m2'::text, 'g/ml'::text, 'nivel'::text, 'un'::text,
      'passos'::text,                                             -- Fase 1
      'mg/dL'::text, 'g/dL'::text,
      'ng/mL'::text, 'pg/mL'::text, 'µg/dL'::text, 'U/L'::text, 'µUI/mL'::text,
      'mUI/mL'::text, 'tera/L'::text, '/µL'::text, 'fL'::text, 'pg'::text,
      'mL/min/1,73m2'::text, 'milhões/mL'::text, 'milhões'::text, 'ml'::text, 'min'::text,
      'pH'::text, 'índice'::text, 'qual'::text]))),
  -- Fase 1: negativo so nos 2 testes de flexibilidade do Rikli & Jones (> -100).
  add constraint assessment_measurements_value_check
    check (((value is null) or ((value < (100000000)::numeric) and ((value >= (0)::numeric)
      or ((grp = 'rikli_jones'::text) and (key = any (array['sentar_alcancar'::text, 'alcancar_costas'::text]))
          and (value > ('-100'::integer)::numeric)))))),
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


-- ── 3a. purge_log (registro do expurgo, sem dado de saude) ──────────────────
create table public.purge_log (
  id           bigint      not null generated always as identity,   -- seq purge_log_id_seq
  personal_id  uuid        not null,
  assessed_at  date        not null,
  kind         text        not null,
  motivo       text        not null,
  purged_at    timestamptz not null default now()
);

alter table public.purge_log
  add constraint purge_log_pkey primary key (id),
  add constraint purge_log_personal_id_fkey
    foreign key (personal_id) references profiles(id) on delete cascade,
  add constraint purge_log_kind_check
    check ((kind = any (array['fisica'::text, 'exame_sangue'::text]))),
  add constraint purge_log_motivo_check
    check ((motivo = any (array['vencido'::text, 'titular'::text])));

create index purge_log_personal_idx on public.purge_log using btree (personal_id, purged_at desc);

alter table public.purge_log enable row level security;   -- force = false


-- ── 3b. purge_files (arquivos a remover do storage depois do expurgo) ───────
create table public.purge_files (
  file_path    text        not null,
  personal_id  uuid        not null,
  purged_at    timestamptz not null default now(),
  bucket       text        not null default 'physical-assessments'::text   -- Fase 3
);

alter table public.purge_files
  add constraint purge_files_pkey primary key (file_path),
  add constraint purge_files_bucket_check
    check ((bucket = any (array['physical-assessments'::text, 'assessment-photos'::text]))),
  add constraint purge_files_personal_id_fkey
    foreign key (personal_id) references profiles(id) on delete cascade,
  add constraint purge_files_owner_check
    check ((split_part(file_path, '/'::text, 1) = (personal_id)::text));

alter table public.purge_files enable row level security;   -- force = false


-- ── 3c. assessment_photos (Fase 3: fotos da avaliacao fisica) ───────────────
create table public.assessment_photos (
  id             uuid        not null default gen_random_uuid(),
  assessment_id  uuid        not null,
  personal_id    uuid        not null,
  student_id     uuid,
  pose           text        not null,
  file_path      text        not null,
  width_px       smallint    not null,
  height_px      smallint    not null,
  bytes          integer     not null,
  autorizado_em  timestamptz not null,
  created_at     timestamptz not null default now()
);

alter table public.assessment_photos
  add constraint assessment_photos_pkey primary key (id),
  add constraint assessment_photos_file_path_key unique (file_path),
  add constraint assessment_photos_assessment_id_fkey
    foreign key (assessment_id) references physical_assessments(id) on delete cascade,
  add constraint assessment_photos_personal_id_fkey
    foreign key (personal_id) references profiles(id) on delete cascade,
  add constraint assessment_photos_student_id_fkey
    foreign key (student_id) references profiles(id) on delete set null,
  add constraint assessment_photos_pose_check
    check ((pose = any (array['frente'::text, 'costas'::text, 'lado_direito'::text, 'lado_esquerdo'::text, 'outra'::text]))),
  add constraint assessment_photos_dims_check
    check ((((width_px >= 1) and (width_px <= 1600)) and ((height_px >= 1) and (height_px <= 1600)))),
  add constraint assessment_photos_bytes_check
    check (((bytes >= 1) and (bytes <= 3145728))),
  add constraint assessment_photos_path_check
    check (((file_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'::text)
      and (split_part(file_path, '/'::text, 1) = (personal_id)::text)
      and ((student_id is null) or (split_part(file_path, '/'::text, 2) = (student_id)::text))
      and (split_part(file_path, '/'::text, 3) = (assessment_id)::text)
      and (split_part(file_path, '/'::text, 4) = ((id)::text || '.jpg'::text))));

create index assessment_photos_assessment_idx on public.assessment_photos using btree (assessment_id);
create index assessment_photos_owner_idx      on public.assessment_photos using btree (personal_id, student_id);

-- BEFORE INSERT: preenche personal_id/student_id da avaliacao, so 'fisica', limite 8,
-- created_at e autorizado_em = now(). AFTER DELETE: anota o arquivo em purge_files.
create trigger assessment_photos_fill
  before insert on public.assessment_photos
  for each row execute function assessment_photos_fill();
create trigger assessment_photos_to_purge
  after delete on public.assessment_photos
  for each row execute function assessment_photos_to_purge();

alter table public.assessment_photos enable row level security;   -- force = false


-- ── 4. Privilegios ──────────────────────────────────────────────────────────
-- Nivel de tabela (relacl):
--   physical_assessments, assessment_measurements, assessment_reports:
--     authenticated = DELETE, INSERT, MAINTAIN, SELECT (sem UPDATE de tabela)
--   purge_log, purge_files: authenticated = SELECT (escrita so pelas RPCs SECURITY DEFINER)
--   assessment_photos: authenticated = SELECT, INSERT, DELETE (relacl authenticated=ard;
--     sem UPDATE e sem MAINTAIN)
--   postgres e service_role: todos (inclui MAINTAIN).
grant select, insert, delete on public.physical_assessments    to authenticated;
grant select, insert, delete on public.assessment_measurements to authenticated;
grant select, insert, delete on public.assessment_reports      to authenticated;
grant select                 on public.purge_log               to authenticated;
grant select                 on public.purge_files             to authenticated;
grant select, insert, delete on public.assessment_photos       to authenticated;
-- Nivel de coluna (attacl {authenticated=w/postgres}): UPDATE so nestas 9 colunas.
-- Fase 1 acrescentou published_at, sex, age_at_assessment, objetivo e avaliador.
-- entry_source NAO tem UPDATE.
grant update (assessed_at, title, collected_at, lab,
              published_at, sex, age_at_assessment, objetivo, avaliador)
  on public.physical_assessments to authenticated;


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

-- Fase 1: aluno so ve avaliacao publicada.
create policy physical_assessments_student_select on public.physical_assessments
  as permissive for select to authenticated
  using (((student_id = ( select auth.uid() as uid)) and (published_at is not null) and (exists ( select 1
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

-- Fase 1: aluno so ve medidas de avaliacao publicada.
create policy assessment_measurements_student_select on public.assessment_measurements
  as permissive for select to authenticated
  using (((student_id = ( select auth.uid() as uid)) and (exists ( select 1
     from personal_students ps
    where ((ps.student_id = ( select auth.uid() as uid)) and (ps.personal_id = assessment_measurements.personal_id)
      and ps.active and (ps.archived_at is null)))) and (exists ( select 1
     from physical_assessments pa
    where ((pa.id = assessment_measurements.assessment_id) and (pa.published_at is not null))))));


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

-- Fase 1: aluno so ve relatorio de avaliacao publicada.
create policy assessment_reports_student_select on public.assessment_reports
  as permissive for select to authenticated
  using (((student_id = ( select auth.uid() as uid)) and (exists ( select 1
     from personal_students ps
    where ((ps.student_id = ( select auth.uid() as uid)) and (ps.personal_id = assessment_reports.personal_id)
      and ps.active and (ps.archived_at is null)))) and (exists ( select 1
     from physical_assessments pa
    where ((pa.id = assessment_reports.assessment_id) and (pa.published_at is not null))))));


-- ── 7a. Policies: purge_log e purge_files (so leitura do proprio personal) ──
create policy purge_log_personal_select on public.purge_log
  as permissive for select to authenticated
  using ((personal_id = ( select auth.uid() as uid)));

create policy purge_files_personal_select on public.purge_files
  as permissive for select to authenticated
  using ((personal_id = ( select auth.uid() as uid)));


-- ── 7b. Policies: assessment_photos (Fase 3) ────────────────────────────────
create policy assessment_photos_personal_select on public.assessment_photos
  as permissive for select to authenticated
  using ((personal_id = ( SELECT auth.uid() AS uid)));

create policy assessment_photos_personal_insert on public.assessment_photos
  as permissive for insert to authenticated
  with check (((personal_id = ( SELECT auth.uid() AS uid)) AND (get_my_role() = 'personal'::text) AND (EXISTS ( SELECT 1
   FROM personal_students ps
  WHERE ((ps.personal_id = ( SELECT auth.uid() AS uid)) AND (ps.student_id = assessment_photos.student_id) AND ps.active)))));

create policy assessment_photos_personal_delete on public.assessment_photos
  as permissive for delete to authenticated
  using ((personal_id = ( SELECT auth.uid() AS uid)));

-- Aluno: so fotos de avaliacao publicada, vinculo ativo e nao arquivado.
create policy assessment_photos_student_select on public.assessment_photos
  as permissive for select to authenticated
  using (((student_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (physical_assessments pa
     JOIN personal_students ps ON (((ps.personal_id = pa.personal_id) AND (ps.student_id = pa.student_id))))
  WHERE ((pa.id = assessment_photos.assessment_id) AND (pa.student_id = ( SELECT auth.uid() AS uid)) AND (pa.published_at IS NOT NULL) AND ps.active AND (ps.archived_at IS NULL))))));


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

-- Fase 1: aluno so abre o PDF de avaliacao publicada.
create policy physical_assessments_obj_student_select on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'physical-assessments'::text)
    and ((storage.foldername(name))[2] = (( select auth.uid() as uid))::text)
    and (exists ( select 1
       from (physical_assessments pa
         join personal_students ps on (((ps.personal_id = pa.personal_id) and (ps.student_id = pa.student_id))))
      where ((pa.file_path = objects.name) and (pa.student_id = ( select auth.uid() as uid))
        and (pa.published_at is not null)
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

-- ── 8b. Storage: bucket assessment-photos (Fase 3) ─────────────────────────
-- public = false | file_size_limit = 3145728 (3 MB) | allowed_mime_types = {image/jpeg}
-- insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- values ('assessment-photos', 'assessment-photos', false, 3145728, array['image/jpeg']);
-- Caminho: <personal>/<aluno>/<avaliacao>/<id da foto>.jpg. Sem policy de UPDATE.
-- O bucket so sai pelo painel do Storage (os gatilhos protect_* barram delete por SQL).

-- Upload so com a linha ja gravada e vinculo ativo.
create policy assessment_photos_obj_insert on storage.objects
  as permissive for insert to authenticated
  with check (((bucket_id = 'assessment-photos'::text) AND (name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (get_my_role() = 'personal'::text) AND (EXISTS ( SELECT 1
   FROM (assessment_photos ap
     JOIN personal_students ps ON (((ps.personal_id = ap.personal_id) AND (ps.student_id = ap.student_id))))
  WHERE ((ap.file_path = objects.name) AND (ap.personal_id = ( SELECT auth.uid() AS uid)) AND ps.active)))));

create policy assessment_photos_obj_personal_select on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'assessment-photos'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM (assessment_photos ap
     JOIN personal_students ps ON (((ps.personal_id = ap.personal_id) AND (ps.student_id = ap.student_id))))
  WHERE ((ap.file_path = objects.name) AND (ap.personal_id = ( SELECT auth.uid() AS uid)) AND ps.active)))));

-- Aluno: so arquivo de avaliacao publicada, vinculo ativo e nao arquivado.
create policy assessment_photos_obj_student_select on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'assessment-photos'::text) AND ((storage.foldername(name))[2] = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM ((assessment_photos ap
     JOIN physical_assessments pa ON ((pa.id = ap.assessment_id)))
     JOIN personal_students ps ON (((ps.personal_id = pa.personal_id) AND (ps.student_id = pa.student_id))))
  WHERE ((ap.file_path = objects.name) AND (ap.student_id = ( SELECT auth.uid() AS uid)) AND (pa.published_at IS NOT NULL) AND ps.active AND (ps.archived_at IS NULL)))));

-- Foto solta (sem linha): mais de 1 h ou anotada em purge_files deste bucket.
create policy assessment_photos_obj_loose_select on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'assessment-photos'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (get_my_role() = 'personal'::text) AND ((created_at < (now() - '01:00:00'::interval)) OR (EXISTS ( SELECT 1
   FROM purge_files pf
  WHERE ((pf.file_path = objects.name) AND (pf.bucket = 'assessment-photos'::text) AND (pf.personal_id = ( SELECT auth.uid() AS uid)))))) AND (NOT (EXISTS ( SELECT 1
   FROM assessment_photos ap
  WHERE (ap.file_path = objects.name))))));

create policy assessment_photos_obj_loose_delete on storage.objects
  as permissive for delete to authenticated
  using (((bucket_id = 'assessment-photos'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (get_my_role() = 'personal'::text) AND ((created_at < (now() - '01:00:00'::interval)) OR (EXISTS ( SELECT 1
   FROM purge_files pf
  WHERE ((pf.file_path = objects.name) AND (pf.bucket = 'assessment-photos'::text) AND (pf.personal_id = ( SELECT auth.uid() AS uid)))))) AND (NOT (EXISTS ( SELECT 1
   FROM assessment_photos ap
  WHERE (ap.file_path = objects.name))))));

-- Outras policies de storage.objects existentes (bucket avatars, publico para leitura):
-- avatars_public_select (select, public), avatars_insert_own, avatars_update_own,
-- avatars_delete_own (authenticated, pasta 1 = auth.uid()). Fora do escopo.
-- Bucket avatars: public = true | file_size_limit = 2097152 (2 MB) |
-- allowed_mime_types = {image/jpeg, image/png, image/webp}.


-- ── 9. Funcoes ──────────────────────────────────────────────────────────────
-- Privilegio EXECUTE (acl):
--   get_my_role, purge_assessment, purge_student_assessments, retention_report,
--   save_assessment_data: postgres, authenticated, service_role
--   pa_fill_student_name (trigger), pa_today: postgres, service_role
--   assessment_photos_fill, assessment_photos_to_purge (gatilhos, Fase 3): postgres, service_role
-- SECURITY DEFINER: todas, exceto save_assessment_data e pa_today (INVOKER).
-- Todas com search_path = public.

CREATE OR REPLACE FUNCTION public.get_my_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select role from public.profiles where id = auth.uid() $function$;

-- Data de hoje no fuso de Sao Paulo (usada no prazo de guarda de 5 anos).
CREATE OR REPLACE FUNCTION public.pa_today()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$ select (now() at time zone 'America/Sao_Paulo')::date $function$;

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
  -- Avaliação manual (sem PDF): nada a registrar para o armazenamento.
  if v_path is not null then
    insert into public.purge_files (file_path, personal_id)
    values (v_path, auth.uid())
    on conflict (file_path) do nothing;
  end if;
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
       where d.file_path is not null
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
  union all
  select null, null, null, null, null, null, 'foto_solta', o.name
    from storage.objects o
   where o.bucket_id = 'assessment-photos'
     and public.get_my_role() = 'personal'
     and (storage.foldername(o.name))[1] = auth.uid()::text
     and (o.created_at < now() - interval '1 hour'
          or exists (
            select 1 from public.purge_files pf
             where pf.file_path = o.name
               and pf.personal_id = auth.uid()
               and pf.bucket = 'assessment-photos'))
     and not exists (
       select 1 from public.assessment_photos ap
        where ap.file_path = o.name)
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
             'resultados', 'bioimpedancia', 'testes',
             'indices', 'rikli_jones'))) then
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

-- Fase 3: funcoes dos gatilhos de assessment_photos (SECURITY DEFINER; EXECUTE so postgres e service_role).
CREATE OR REPLACE FUNCTION public.assessment_photos_fill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_personal uuid; v_student uuid; v_kind text;
begin
  select personal_id, student_id, kind into v_personal, v_student, v_kind
    from public.physical_assessments where id = new.assessment_id;
  if not found or v_kind <> 'fisica' or v_student is null then
    raise exception 'avaliação inválida para foto' using errcode = '22023';
  end if;
  if (select count(*) from public.assessment_photos
       where assessment_id = new.assessment_id) >= 8 then
    raise exception 'limite de 8 fotos por avaliação' using errcode = '22023';
  end if;
  new.personal_id := v_personal;
  new.student_id  := v_student;
  new.created_at  := now();
  -- Caixa marcada (valor enviado nao nulo): vale a hora do banco. Nulo: o NOT NULL recusa.
  if new.autorizado_em is not null then
    new.autorizado_em := now();
  end if;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.assessment_photos_to_purge()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.purge_files (file_path, personal_id, bucket)
  select old.file_path, old.personal_id, 'assessment-photos'
   where exists (select 1 from public.profiles p where p.id = old.personal_id)
  on conflict (file_path) do nothing;
  return old;
end
$function$;

-- ============================================================================
-- FIM - REFERENCIA, NAO REAPLICAR
-- ============================================================================
