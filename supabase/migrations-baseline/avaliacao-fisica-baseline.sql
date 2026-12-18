-- ============================================================================
-- REFERENCIA DO ESTADO ATUAL - NAO REAPLICAR
-- Avaliacao fisica e exames: physical_assessments, assessment_measurements,
-- assessment_reports, purge_log, purge_files, assessment_photos, buckets
-- physical-assessments e assessment-photos e RPCs relacionadas.
--
-- Reconstruido em 2026-12-09 a partir de consulta SOMENTE DE LEITURA aos
-- catalogos do Postgres (pg_catalog, information_schema, pg_policies,
-- pg_get_functiondef, pg_get_constraintdef, pg_indexes, storage.buckets),
-- rodada pelo dono do projeto no SQL Editor. Nenhuma linha de dados foi lida.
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
-- Atualizado em 2026-12-13 com SELECTs de catalogo via MCP (so leitura:
-- pg_class.relacl, pg_attribute.attacl, information_schema/pg_attribute,
-- pg_constraint, pg_indexes, pg_policies, pg_get_functiondef, pg_proc.proacl,
-- pg_get_triggerdef; nenhuma linha de dado). Entram as secoes 10 a 13:
-- S15 (link_invites, personal_students com ended_at/ended_by, 7 RPCs, etapa 2
-- de grants e policies), L-A (handle_new_user), L-C (export_requests e
-- export_my_data) e lote 2 (avatars_select_own, TRUNCATE revogado nas 3
-- tabelas de template). Funcoes conferidas por md5 contra o banco.
--
-- Atualizado em 2026-12-14: invite_student (convite cancelado pelo personal
-- reabre na hora; limite de 10 por hora alem dos 30 em 24 h; recusado mantem a
-- trava de 7 dias) e my_sent_invites (sem cancelados). Copiadas do
-- pg_get_functiondef e conferidas por md5: invite_student d6cdd50a...1558,
-- my_sent_invites c6bdecd3...b84b. Grants iguais aos de antes (authenticated,
-- postgres e service_role; sem PUBLIC e sem anon).
--
-- Atualizado em 2026-12-15 (limpar "Convites enviados"): coluna
-- link_invites.dismissed_at; RPC nova dismiss_my_invites (EXECUTE so para
-- authenticated: sem PUBLIC, anon e service_role); my_sent_invites sem limpos e
-- sem aceitos ha mais de 7 dias; invite_student zera dismissed_at ao reabrir.
-- Copiadas do pg_get_functiondef e conferidas por md5: dismiss_my_invites
-- 1b0f2de9...0f1f, my_sent_invites fad3a427...87d0, invite_student
-- 80fed761...181d.
--
-- Atualizado em 2026-12-15 (P04): secao 14, signup_notify_targets (destinatarios do
-- aviso de cadastro: personais com convite pendente valido para o e-mail do aluno).
-- Copiada do pg_get_functiondef e conferida por md5: 274b4fb8...f060. EXECUTE so
-- para service_role (sem PUBLIC, anon e authenticated).
--
-- Atualizado em 2026-12-16 (data de nascimento, pedido do Luan): secao 15, coluna
-- student_profiles.birth_date, gatilho student_profiles_check_birth_date e RPC
-- personal_birthdays; export_my_data (secao 12b) ganha 'data_nascimento' na ficha.
-- Aplicado com data-nascimento-run.sql (ensaio com ROLLBACK antes; guardas no run).
-- Copiadas do pg_get_functiondef e conferidas por md5: personal_birthdays
-- 2705b669...cb86, student_profiles_check_birth_date 4c2b4fce...c6e1,
-- export_my_data 3db5e2a9...c149.
--
-- Este arquivo documenta o banco; ele NAO e uma migration. Nao rodar.
-- A ordem e a forma (CREATE TABLE com constraints separadas) foram montadas a
-- partir dos metadados e podem diferir do DDL original que criou os objetos.
--
-- Fora deste retrato (referenciados, mas nao capturados pela consulta):
--   public.profiles, bucket avatars (so as policies), tabelas de template (so
--   os grants, secao 13). public.personal_students entra na secao 10.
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


-- ── 10. S15: vinculo por convite com aceite (2026-12-12/13) ─────────────────

-- 10a. personal_students (estado completo; ended_at e ended_by entraram no S15)
create table public.personal_students (
  id           uuid                     not null default gen_random_uuid(),
  personal_id  uuid                     not null,
  student_id   uuid                     not null,
  created_at   timestamp with time zone          default now(),
  active       boolean                  not null default true,
  archived_at  timestamp with time zone,
  ended_at     timestamp with time zone,
  ended_by     uuid
);

alter table public.personal_students
  add constraint personal_students_pkey PRIMARY KEY (id);
alter table public.personal_students
  add constraint personal_students_personal_id_student_id_key UNIQUE (personal_id, student_id);
alter table public.personal_students
  add constraint personal_students_personal_id_fkey FOREIGN KEY (personal_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.personal_students
  add constraint personal_students_student_id_fkey FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;
-- ended_by: sem FK, sem default. Sem gatilhos na tabela.

alter table public.personal_students enable row level security;   -- force = false

-- 10b. link_invites (RLS ligada, SEM policies, SEM grants para anon/authenticated:
-- so as RPCs SECURITY DEFINER da secao 10d leem e gravam)
create table public.link_invites (
  id            uuid                     not null default gen_random_uuid(),
  personal_id   uuid                     not null,
  email_norm    text                     not null,
  status        text                     not null default 'pending'::text,
  created_at    timestamp with time zone not null default now(),
  expires_at    timestamp with time zone not null default (now() + '14 days'::interval),
  responded_at  timestamp with time zone,
  cancelled_at  timestamp with time zone,
  accepted_by   uuid,
  dismissed_at  timestamp with time zone   -- 2026-12-15: "Limpar" do personal (dismiss_my_invites)
);

alter table public.link_invites
  add constraint link_invites_pkey PRIMARY KEY (id);
alter table public.link_invites
  add constraint link_invites_personal_id_fkey FOREIGN KEY (personal_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public.link_invites
  add constraint link_invites_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.link_invites
  add constraint link_invites_email_check CHECK (((email_norm = lower(btrim(email_norm))) AND ((length(email_norm) >= 6) AND (length(email_norm) <= 254)) AND (email_norm ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text)));
alter table public.link_invites
  add constraint link_invites_expiry_check CHECK ((expires_at > created_at));
alter table public.link_invites
  add constraint link_invites_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text])));

CREATE INDEX link_invites_email_pending ON public.link_invites USING btree (email_norm) WHERE (status = 'pending'::text);
CREATE UNIQUE INDEX link_invites_open_key ON public.link_invites USING btree (personal_id, email_norm) WHERE (status = ANY (ARRAY['pending'::text, 'declined'::text]));
CREATE INDEX link_invites_personal_created ON public.link_invites USING btree (personal_id, created_at);

alter table public.link_invites enable row level security;   -- force = false
-- relacl: {postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}
revoke all on table public.link_invites from public, anon, authenticated;

-- 10c. ETAPA 2 (2026-12-12): personal_students so com leitura e arquivamento
-- relacl: {postgres=arwdDxtm/postgres,anon=m/postgres,authenticated=rm/postgres,service_role=arwdDxtm/postgres}
-- attacl: archived_at = {authenticated=w/postgres}; demais colunas sem attacl.
-- (m = MAINTAIN, padrao do Supabase no PG17.) INSERT, UPDATE(active) e DELETE
-- so pelas RPCs respond_invite e end_link.
revoke insert, update, delete, truncate, references, trigger
  on table public.personal_students from public, anon, authenticated;
grant update (archived_at) on table public.personal_students to authenticated;

-- Policies atuais (2; as de INSERT e DELETE foram removidas na etapa 2)
create policy personal_students_select on public.personal_students
  as permissive for select to public
  using (((personal_id = auth.uid()) OR (student_id = auth.uid())));

create policy "Personal atualiza seus vinculos" on public.personal_students
  as permissive for update to authenticated
  using (((personal_id = auth.uid()) AND active))
  with check (((personal_id = auth.uid()) AND active));

-- 10d. RPCs do S15. Todas SECURITY DEFINER, search_path = '' e dono postgres.
-- Privilegio EXECUTE (proacl): postgres, authenticated, service_role
-- (sem PUBLIC e sem anon), nas 7.
CREATE OR REPLACE FUNCTION public.invite_student(p_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me    uuid := auth.uid();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_n     int;
  v_sid   uuid;
  v_row   public.link_invites%rowtype;
begin
  if v_me is null or coalesce(public.get_my_role(), '') <> 'personal' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if length(v_email) not between 6 and 254
     or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'e-mail inválido' using errcode = '22023';
  end if;

  -- Um convite por vez para o mesmo personal (limite sem corrida)
  perform pg_advisory_xact_lock(hashtextextended('s15_invite:' || v_me::text, 0));

  -- Limites, antes de qualquer consulta ao e-mail: 10 por hora e 30 em 24 horas.
  -- Linha reaberta tem created_at novo e entra na conta.
  select count(*) into v_n
    from public.link_invites
   where personal_id = v_me and created_at > now() - interval '1 hour';
  if v_n >= 10 then
    raise exception 'limite de convites por hora atingido' using errcode = '54000', hint = 'hora';
  end if;
  select count(*) into v_n
    from public.link_invites
   where personal_id = v_me and created_at > now() - interval '24 hours';
  if v_n >= 30 then
    raise exception 'limite diário de convites atingido' using errcode = '54000', hint = 'dia';
  end if;

  -- O proprio e-mail: nada gravado, mesma resposta
  if exists (select 1 from auth.users u where u.id = v_me and lower(btrim(u.email)) = v_email) then
    return jsonb_build_object('ok', true);
  end if;

  -- Ja vinculado (o personal ja tem acesso: nao vaza nada novo)
  select u.id into v_sid from auth.users u where lower(btrim(u.email)) = v_email limit 1;
  if v_sid is not null and exists (
       select 1 from public.personal_students ps
        where ps.personal_id = v_me and ps.student_id = v_sid and ps.active) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  -- Linha aberta (pendente ou recusada). Pendente cancelada pelo personal: reabre na hora.
  -- Pendente nao cancelada ou recusada (cancelada ou nao): reconvite so depois de 7 dias,
  -- com a mesma resposta (nao revela recusa).
  select * into v_row
    from public.link_invites
   where personal_id = v_me and email_norm = v_email and status in ('pending', 'declined')
     for update;
  if found then
    if v_row.created_at > now() - interval '7 days'
       and not (v_row.status = 'pending' and v_row.cancelled_at is not null) then
      return jsonb_build_object('ok', true);
    end if;
    update public.link_invites
       set status = 'pending', created_at = now(), expires_at = now() + interval '14 days',
           responded_at = null, cancelled_at = null, dismissed_at = null
     where id = v_row.id;
    return jsonb_build_object('ok', true);
  end if;

  insert into public.link_invites (personal_id, email_norm) values (v_me, v_email);
  return jsonb_build_object('ok', true);
end
$function$;

CREATE OR REPLACE FUNCTION public.my_sent_invites()
 RETURNS TABLE(id uuid, email text, situacao text, created_at timestamp with time zone, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or coalesce(public.get_my_role(), '') <> 'personal' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  -- Cancelados e limpos (dismissed_at) nao voltam para o app; aceitos so por 7 dias.
  -- As linhas continuam no banco.
  return query
    select i.id, i.email_norm,
           case
             when i.status = 'accepted' then 'aceito'
             when i.expires_at > now()  then 'enviado'
             else 'sem_resposta'
           end,
           i.created_at, i.expires_at
      from public.link_invites i
     where i.personal_id = auth.uid()
       and i.cancelled_at is null
       and i.dismissed_at is null
       and not (i.status = 'accepted'
                and coalesce(i.responded_at, i.created_at) < now() - interval '7 days')
     order by i.created_at desc
     limit 200;
end
$function$;

-- 2026-12-15: "Limpar" da lista do personal. EXECUTE (proacl): postgres, authenticated.
CREATE OR REPLACE FUNCTION public.dismiss_my_invites()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n int;
begin
  if auth.uid() is null or coalesce(public.get_my_role(), '') <> 'personal' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  -- So do proprio personal; aceitos e vencidos. Nunca pendente valido nem recusa com trava
  -- (a trava de 7 dias e sempre anterior ao vencimento de 14, e a regra fica explicita).
  update public.link_invites i
     set dismissed_at = now()
   where i.personal_id = auth.uid()
     and i.dismissed_at is null
     and i.cancelled_at is null
     and (i.status = 'accepted' or i.expires_at < now())
     and not (i.status = 'declined' and i.created_at > now() - interval '7 days');
  get diagnostics n = row_count;
  return n;
end
$function$;

CREATE OR REPLACE FUNCTION public.cancel_invite(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null or coalesce(public.get_my_role(), '') <> 'personal' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  update public.link_invites
     set cancelled_at = now()
   where id = p_id
     and personal_id = auth.uid()
     and status in ('pending', 'declined')
     and cancelled_at is null;
  if not found then
    raise exception 'convite não encontrado' using errcode = 'P0002';
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.my_pending_invites()
 RETURNS TABLE(id uuid, personal_name text, personal_avatar_url text, created_at timestamp with time zone, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me    uuid := auth.uid();
  v_email text;
begin
  if v_me is null or coalesce(public.get_my_role(), '') <> 'student' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  select lower(btrim(u.email)) into v_email
    from auth.users u where u.id = v_me and u.email_confirmed_at is not null;
  if v_email is null then
    return;                                  -- sem e-mail confirmado: nenhum convite
  end if;
  return query
    select i.id, p.name, p.avatar_url, i.created_at, i.expires_at
      from public.link_invites i
      join public.profiles p on p.id = i.personal_id and p.role = 'personal'
     where i.email_norm = v_email
       and i.status = 'pending'
       and i.cancelled_at is null
       and i.expires_at > now()
       and not exists (select 1 from public.personal_students ps
                        where ps.personal_id = i.personal_id
                          and ps.student_id = v_me and ps.active)
     order by i.created_at desc;
end
$function$;

CREATE OR REPLACE FUNCTION public.pending_invites_count()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*)::int from public.my_pending_invites();
$function$;

CREATE OR REPLACE FUNCTION public.respond_invite(p_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me    uuid := auth.uid();
  v_email text;
  v_conf  timestamptz;
  v_inv   public.link_invites%rowtype;
  v_name  text;
begin
  if v_me is null or coalesce(public.get_my_role(), '') <> 'student' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if p_accept is null then
    raise exception 'resposta inválida' using errcode = '22023';
  end if;
  select lower(btrim(u.email)), u.email_confirmed_at into v_email, v_conf
    from auth.users u where u.id = v_me;
  if v_conf is null or v_email is null then
    raise exception 'e-mail não confirmado' using errcode = '42501';
  end if;

  select * into v_inv from public.link_invites where id = p_id for update;
  if not found
     or v_inv.email_norm <> v_email
     or v_inv.status <> 'pending'
     or v_inv.cancelled_at is not null
     or v_inv.expires_at <= now()
     or not exists (select 1 from public.profiles p
                     where p.id = v_inv.personal_id and p.role = 'personal') then
    raise exception 'convite não encontrado ou expirado' using errcode = 'P0002';
  end if;

  if p_accept then
    insert into public.personal_students as ps (personal_id, student_id, active)
    values (v_inv.personal_id, v_me, true)
    on conflict (personal_id, student_id) do update
       set active      = true,
           archived_at = case when ps.active then ps.archived_at else null end,
           ended_at    = null,
           ended_by    = null;
    update public.link_invites
       set status = 'accepted', responded_at = now(), accepted_by = v_me
     where id = p_id;
    select p.name into v_name from public.profiles p where p.id = v_me;
    insert into public.notifications (personal_id, tipo, mensagem)
    values (v_inv.personal_id, 'convite_aceito',
            coalesce(nullif(btrim(v_name), ''), 'Um aluno')
              || ' aceitou seu convite e agora aparece na sua lista de alunos.');
  else
    update public.link_invites
       set status = 'declined', responded_at = now()
     where id = p_id;
  end if;
  return jsonb_build_object('ok', true, 'accepted', p_accept);
end
$function$;

CREATE OR REPLACE FUNCTION public.end_link(p_other uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me   uuid := auth.uid();
  v_role text := coalesce(public.get_my_role(), '');
  v_name text;
begin
  if v_me is null or v_role not in ('personal', 'student') then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  if v_role = 'personal' then
    update public.personal_students
       set active = false, ended_at = now(), ended_by = v_me
     where personal_id = v_me and student_id = p_other and active;
    if not found then
      raise exception 'vínculo ativo não encontrado' using errcode = 'P0002';
    end if;
  else
    update public.personal_students
       set active = false, ended_at = now(), ended_by = v_me
     where student_id = v_me and personal_id = p_other and active;
    if not found then
      raise exception 'vínculo ativo não encontrado' using errcode = 'P0002';
    end if;
    select p.name into v_name from public.profiles p where p.id = v_me;
    insert into public.notifications (personal_id, tipo, mensagem)
    values (p_other, 'vinculo_encerrado',
            coalesce(nullif(btrim(v_name), ''), 'Um aluno')
              || ' encerrou o vínculo com você. Para voltar a acompanhá-lo, envie um novo convite.');
  end if;
  return jsonb_build_object('ok', true);
end
$function$;

revoke execute on function public.invite_student(text)          from public, anon;
revoke execute on function public.my_sent_invites()             from public, anon;
revoke execute on function public.cancel_invite(uuid)           from public, anon;
revoke execute on function public.my_pending_invites()          from public, anon;
revoke execute on function public.pending_invites_count()       from public, anon;
revoke execute on function public.respond_invite(uuid, boolean) from public, anon;
revoke execute on function public.end_link(uuid)                from public, anon;
grant  execute on function public.invite_student(text)          to authenticated;
grant  execute on function public.my_sent_invites()             to authenticated;
grant  execute on function public.cancel_invite(uuid)           to authenticated;
grant  execute on function public.my_pending_invites()          to authenticated;
grant  execute on function public.pending_invites_count()       to authenticated;
grant  execute on function public.respond_invite(uuid, boolean) to authenticated;
grant  execute on function public.end_link(uuid)                to authenticated;
revoke all     on function public.dismiss_my_invites()          from public, anon, service_role;
grant  execute on function public.dismiss_my_invites()          to authenticated;


-- ── 11. L-A: handle_new_user (versao atual, 2026-12-12) ─────────────────────
-- Gatilho: CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
--          FOR EACH ROW EXECUTE FUNCTION handle_new_user()
-- SECURITY DEFINER, search_path = '', dono postgres.
-- Privilegio EXECUTE (proacl): postgres, service_role (sem authenticated/anon).
-- O banco guarda o corpo com CRLF; aqui fica com LF (md5 conferido sem os CR).
-- O app nao manda mais idade, altura e peso no cadastro (ficha nasce vazia);
-- a funcao ainda aceita os campos se vierem, com validacao de faixa.
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m      jsonb;
  v_name text;
  v_user text;
  v_age  int;
  v_h    numeric;
  v_w    numeric;
begin
  m := case when jsonb_typeof(new.raw_user_meta_data) = 'object'
            then new.raw_user_meta_data else '{}'::jsonb end;

  -- Nome: sem caracteres de controle, até 80; vazio vira 'Aluno'.
  v_name := btrim(left(btrim(regexp_replace(
              left(coalesce(m->>'name', ''), 400), '[[:cntrl:]]', '', 'g')), 80));
  if v_name = '' then v_name := 'Aluno'; end if;

  -- Username: opcional, até 40; repetido (sem diferenciar maiúsculas) fica nulo.
  v_user := btrim(regexp_replace(
              left(coalesce(m->>'username', ''), 400), '[[:cntrl:]]', '', 'g'));
  if v_user = '' or char_length(v_user) > 40 then v_user := null; end if;
  if v_user is not null and exists (
       select 1 from public.profiles p
        where p.username is not null
          and lower(btrim(p.username)) = lower(v_user)) then
    v_user := null;
  end if;

  -- Corpo: texto curto, convertido; inválido ou fora da faixa fica nulo.
  begin v_age := left(m->>'age', 20)::int;
  exception when others then v_age := null; end;
  begin v_h := round(left(m->>'height_cm', 20)::numeric, 1);
  exception when others then v_h := null; end;
  begin v_w := round(left(m->>'weight_kg', 20)::numeric, 1);
  exception when others then v_w := null; end;
  if not (v_age between 1 and 120) then v_age := null; end if;
  if not (v_h between 50 and 250)   then v_h := null; end if;
  if not (v_w between 1 and 500)    then v_w := null; end if;

  begin
    insert into public.profiles (id, name, role, email, username)
    values (new.id, v_name, 'student', new.email, v_user)
    on conflict (id) do nothing;
  exception when unique_violation then
    -- Corrida no username entre dois cadastros: grava sem ele.
    insert into public.profiles (id, name, role, email)
    values (new.id, v_name, 'student', new.email)
    on conflict (id) do nothing;
  end;

  -- Ficha física: se falhar, a conta segue válida (o app cobra os dados
  -- na janela "Complete seu perfil" do login).
  begin
    insert into public.student_profiles (student_id, age, height_cm, weight_kg)
    values (new.id, v_age, v_h, v_w)
    on conflict (student_id) do nothing;
  exception when others then
    null;
  end;

  return new;
end $function$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;


-- ── 12. L-C: Baixar meus dados (2026-12-12) ─────────────────────────────────

-- 12a. export_requests: limite de 1 exportacao por minuto por usuario.
-- RLS ligada, SEM policies, SEM grants para anon/authenticated (so a RPC grava).
create table public.export_requests (
  user_id  uuid                     not null,
  last_at  timestamp with time zone not null
);

alter table public.export_requests
  add constraint export_requests_pkey PRIMARY KEY (user_id);
alter table public.export_requests
  add constraint export_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.export_requests enable row level security;   -- force = false
-- relacl: {postgres=arwdDxtm/postgres,service_role=arwdDxtm/postgres}
revoke all on table public.export_requests from public, anon, authenticated;

-- 12b. export_my_data: SECURITY DEFINER, search_path = '', dono postgres.
-- Privilegio EXECUTE (proacl): postgres, authenticated, service_role.
-- So aluno (role = 'student'); 1 vez por minuto (PT429).
-- 2026-12-16: a ficha passou a trazer 'data_nascimento' (secao 15); md5 3db5e2a9...c149.
CREATE OR REPLACE FUNCTION public.export_my_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me    uuid := auth.uid();
  v_role  text;
  v_email text;
  v_out   jsonb;
begin
  if v_me is null then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  select p.role into v_role from public.profiles p where p.id = v_me;
  if coalesce(v_role, '') <> 'student' then
    raise exception 'sem permissão' using errcode = '42501';
  end if;

  -- limite: grava a hora so se a ultima exportacao tiver 1 minuto ou mais (atomico)
  insert into public.export_requests as er (user_id, last_at) values (v_me, now())
  on conflict (user_id) do update set last_at = excluded.last_at
   where er.last_at <= now() - interval '1 minute';
  if not found then
    raise exception 'limite de exportação: aguarde 1 minuto' using errcode = 'PT429';
  end if;

  select lower(btrim(u.email)) into v_email
    from auth.users u where u.id = v_me and u.email_confirmed_at is not null;

  with
  vis as (   -- avaliacoes que o aluno ve hoje (mesma regra das policies *_student_select)
    select pa.*
      from public.physical_assessments pa
     where pa.student_id = v_me
       and pa.published_at is not null
       and exists (select 1 from public.personal_students ps
                    where ps.student_id = v_me and ps.personal_id = pa.personal_id
                      and ps.active and ps.archived_at is null)
  )
  select jsonb_build_object(
    'formato',   'personalpro-meus-dados-v1',
    'gerado_em', now(),
    'observacoes', jsonb_build_array(
      'Avaliações: só as publicadas pelo personal com quem há vínculo ativo, como no app.',
      'Arquivos: só caminho e dados; o app gera links temporários de 10 minutos.',
      'Não inclui dados de outros alunos nem dados internos do personal.'),
    'perfil', (
      select jsonb_build_object(
               'nome', p.name, 'usuario', p.username, 'email', p.email,
               'foto_perfil', p.avatar_url, 'perfil_criado_em', p.created_at,
               'conta_criada_em', u.created_at, 'email_confirmado_em', u.email_confirmed_at)
        from public.profiles p join auth.users u on u.id = p.id
       where p.id = v_me),
    'ficha', (
      select jsonb_build_object('idade', sp.age, 'data_nascimento', sp.birth_date, 'altura_cm', sp.height_cm,
                                'peso_kg', sp.weight_kg, 'atualizada_em', sp.updated_at)
        from public.student_profiles sp where sp.student_id = v_me),
    'vinculos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'personal', pp.name, 'desde', ps.created_at, 'ativo', ps.active,
               'arquivado_em', ps.archived_at, 'encerrado_em', ps.ended_at,
               'encerrado_por', case when ps.ended_by is null then null
                                     when ps.ended_by = v_me then 'aluno' else 'personal' end)
               order by ps.created_at)
        from public.personal_students ps
        left join public.profiles pp on pp.id = ps.personal_id
       where ps.student_id = v_me), '[]'::jsonb),
    'convites', coalesce((
      select jsonb_agg(jsonb_build_object(
               'personal', pp.name, 'status', i.status, 'criado_em', i.created_at,
               'expira_em', i.expires_at, 'respondido_em', i.responded_at,
               'cancelado_em', i.cancelled_at)
               order by i.created_at)
        from public.link_invites i
        left join public.profiles pp on pp.id = i.personal_id
       where v_email is not null and i.email_norm = v_email), '[]'::jsonb),
    'rotinas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'nome', r.name, 'inicio', r.start_date, 'fim', r.end_date,
               'visibilidade', r.show_to_student, 'instrucoes_gerais', r.general_instructions,
               'criada_em', r.created_at, 'personal', pp.name)
               order by r.created_at)
        from public.routines r
        left join public.profiles pp on pp.id = r.personal_id
       where r.student_id = v_me), '[]'::jsonb),
    'treinos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', w.id, 'nome', w.name, 'data', w.date, 'fim', w.end_date,
               'dia_semana', w.day_of_week, 'rotina_id', w.routine_id, 'notas', w.notes,
               'criado_por', case when w.created_by = v_me then 'aluno' else 'personal' end,
               'criado_em', w.created_at,
               'exercicios', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'id', x.id, 'exercise_name', x.exercise_name, 'sets', x.sets,
                           'weight_kg', x.weight_kg, 'reps', x.reps, 'volume', x.volume,
                           'created_at', x.created_at, 'name', x.name, 'cadencia', x.cadencia,
                           'tempo_descanso', x.tempo_descanso, 'exercise_type', x.exercise_type,
                           'duration_min', x.duration_min, 'distance_km', x.distance_km,
                           'speed_kmh', x.speed_kmh, 'pace', x.pace,
                           'recovery_interval_min', x.recovery_interval_min,
                           'recovery_speed_kmh', x.recovery_speed_kmh, 'hr_min', x.hr_min,
                           'hr_max', x.hr_max, 'training_method', x.training_method,
                           'method_description', x.method_description, 'position', x.position,
                           'bodyweight', x.bodyweight, 'measure', x.measure,
                           'hold_seconds', x.hold_seconds)
                         order by x.position, x.created_at)
                    from public.workout_exercises x where x.workout_id = w.id), '[]'::jsonb))
               order by w.created_at)
        from public.workouts w
       where w.student_id = v_me), '[]'::jsonb),
    'execucoes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'workout_id', e.workout_id, 'exercise_id', e.exercise_id,
               'weight_executed', e.weight_executed,
               'reps_executed', e.reps_executed, 'executed_at', e.executed_at,
               'duration_executed_min', e.duration_executed_min,
               'distance_executed_km', e.distance_executed_km,
               'speed_executed_kmh', e.speed_executed_kmh, 'set_number', e.set_number,
               'is_manual', e.is_manual, 'notes', e.notes, 'session_id', e.session_id,
               'seconds_executed', e.seconds_executed,
               'exercise_name_executed', e.exercise_name_executed,
               'exercise_type_executed', e.exercise_type_executed,
               'day_exercise_key', e.day_exercise_key, 'day_sets', e.day_sets,
               'day_reps', e.day_reps, 'day_weight_kg', e.day_weight_kg,
               'day_hold_seconds', e.day_hold_seconds)
             order by e.executed_at, e.id)
        from public.workout_executions e where e.student_id = v_me), '[]'::jsonb),
    'autoavaliacoes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', rv.id, 'workout_id', rv.workout_id, 'feeling', rv.feeling,
               'perceived_effort', rv.perceived_effort,
               'notes', rv.notes, 'created_at', rv.created_at, 'session_id', rv.session_id)
             order by rv.created_at, rv.id)
        from public.workout_reviews rv where rv.student_id = v_me), '[]'::jsonb),
    'avaliacoes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', v.id, 'titulo', v.title, 'tipo', v.kind, 'data', v.assessed_at,
               'coletada_em', v.collected_at, 'laboratorio', v.lab, 'sexo', v.sex,
               'idade_na_avaliacao', v.age_at_assessment, 'objetivo', v.objetivo,
               'avaliador', v.avaliador, 'publicada_em', v.published_at,
               'personal', pp.name,
               'medidas', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'grp', m.grp, 'key', m.key, 'label', m.label, 'value', m.value,
                           'unit', m.unit, 'position', m.position, 'created_at', m.created_at,
                           'value_text', m.value_text, 'qualifier', m.qualifier,
                           'qual_value', m.qual_value, 'ref_low', m.ref_low, 'ref_high', m.ref_high,
                           'ref_text', m.ref_text, 'prev_value', m.prev_value, 'prev_date', m.prev_date)
                         order by m.grp, m.position, m.key)
                    from public.assessment_measurements m
                   where m.assessment_id = v.id and m.student_id = v_me), '[]'::jsonb),
               'relatorio', (
                  select jsonb_build_object('secoes', ar.sections, 'origem', ar.source,
                                            'confirmado_em', ar.confirmed_at)
                    from public.assessment_reports ar
                   where ar.assessment_id = v.id and ar.student_id = v_me))
               order by v.assessed_at, v.created_at)
        from vis v
        left join public.profiles pp on pp.id = v.personal_id), '[]'::jsonb),
    'arquivos', coalesce((
      select jsonb_agg(a.j order by a.ord1, a.ord2)
        from (
          select v.assessed_at ord1, 0 ord2,
                 jsonb_build_object('tipo', 'pdf_avaliacao', 'bucket', 'physical-assessments',
                   'caminho', v.file_path, 'avaliacao_id', v.id, 'titulo', v.title,
                   'pose', null, 'largura_px', null, 'altura_px', null, 'bytes', null,
                   'autorizada_em', null) j
            from vis v where v.file_path is not null
          union all
          select v.assessed_at, 1,
                 jsonb_build_object('tipo', 'foto', 'bucket', 'assessment-photos',
                   'caminho', ap.file_path, 'avaliacao_id', v.id, 'titulo', v.title,
                   'pose', ap.pose, 'largura_px', ap.width_px, 'altura_px', ap.height_px,
                   'bytes', ap.bytes, 'autorizada_em', ap.autorizado_em)
            from vis v
            join public.assessment_photos ap on ap.assessment_id = v.id and ap.student_id = v_me
           where ap.autorizado_em is not null
        ) a), '[]'::jsonb)
  ) into v_out;

  return v_out;
end
$function$;

revoke execute on function public.export_my_data() from public, anon;
grant  execute on function public.export_my_data() to authenticated;


-- ── 13. Lote 2 (2026-12) ────────────────────────────────────────────────────

-- 13a. Bucket avatars: cada usuario le a propria pasta (alem do avatars_public_select).
create policy avatars_select_own on storage.objects
  as permissive for select to authenticated
  using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

-- 13b. TRUNCATE revogado nas 3 tabelas de template (resto dos grants mantido).
-- relacl das 3: {postgres=arwdDxtm/postgres,authenticated=arwdxtm/postgres,service_role=arwdDxtm/postgres}
-- (authenticated sem D = sem TRUNCATE; anon sem grant.)
revoke truncate on table public.template_folders, public.workout_templates, public.template_exercises
  from authenticated;

-- ── 14. P04: destinatarios do aviso de cadastro (2026-12-15) ────────────────
-- Usada pela edge function notify-new-student (modo new_signup) depois do
-- signup_notify_claim. SECURITY DEFINER, search_path = '', dono postgres.
-- Privilegio EXECUTE (proacl): postgres, service_role (sem PUBLIC, anon e authenticated).
CREATE OR REPLACE FUNCTION public.signup_notify_targets(p_student_id uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  -- P04: o aviso de cadastro vai so ao personal que tem convite pendente, valido e nao
  -- cancelado para o e-mail do aluno novo (no maximo 5, do convite mais antigo ao mais novo).
  -- Sem convite: nenhuma linha (a edge function nao avisa ninguem). Uso: so service_role.
  select i.personal_id
    from auth.users u
    join public.link_invites i on i.email_norm = lower(btrim(u.email))
    join public.profiles p     on p.id = i.personal_id and p.role = 'personal'
   where u.id = p_student_id
     and i.status = 'pending'
     and i.cancelled_at is null
     and i.expires_at > now()
     and i.personal_id <> p_student_id
   group by i.personal_id
   order by min(i.created_at)
   limit 5
$function$;

revoke all     on function public.signup_notify_targets(uuid) from public, anon, authenticated;
grant  execute on function public.signup_notify_targets(uuid) to service_role;

-- ── 15. Data de nascimento (2026-12-16) ─────────────────────────────────────
-- Idade sempre calculada da data; a coluna age fica como reserva para quem ainda
-- nao preencheu (o app regrava age com a idade calculada ao salvar a data).
-- Sem grant novo: authenticated ja tem SELECT/INSERT/UPDATE de tabela em
-- student_profiles, sempre sob a RLS (student_profiles_own: o aluno grava a propria
-- linha; student_profiles_personal_select: o personal com vinculo ativo so le).

-- 15a. Coluna (nula; nasce vazia em todas as linhas).
alter table public.student_profiles add column birth_date date;
comment on column public.student_profiles.birth_date is 'Data de nascimento; idade efetiva = calculada desta, senao age (legado)';

-- 15b. Validacao no banco: nada no futuro, idade de 10 a 100 anos (23514). Gatilho
-- (nao CHECK: depende do dia de hoje). Pula quando a data nao mudou.
-- search_path = '', SECURITY INVOKER. EXECUTE (proacl): postgres, service_role.
CREATE OR REPLACE FUNCTION public.student_profiles_check_birth_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_anos int;
begin
  if new.birth_date is null then return new; end if;
  if tg_op = 'UPDATE' and new.birth_date is not distinct from old.birth_date then return new; end if;
  if new.birth_date > v_hoje then
    raise exception 'Data de nascimento no futuro' using errcode = '23514'; end if;
  v_anos := extract(year from age(v_hoje, new.birth_date))::int;
  if v_anos < 10 or v_anos > 100 then
    raise exception 'Data de nascimento fora de 10 a 100 anos' using errcode = '23514'; end if;
  return new;
end $function$;

revoke execute on function public.student_profiles_check_birth_date() from public, anon, authenticated;

CREATE TRIGGER student_profiles_check_birth_date BEFORE INSERT OR UPDATE OF birth_date ON public.student_profiles FOR EACH ROW EXECUTE FUNCTION student_profiles_check_birth_date();

-- 15c. Aniversarios para o sino do personal: so alunos com vinculo ativo, nao
-- arquivado e nao encerrado de quem chama; hoje e os proximos 7 dias, dia/mes sem
-- ano. 29/02 cai em 28/02 nos anos comuns. Aluno ou nao-personal: nenhuma linha.
-- SECURITY DEFINER, search_path = '', dono postgres.
-- Privilegio EXECUTE (proacl): postgres, authenticated, service_role (sem PUBLIC e anon).
CREATE OR REPLACE FUNCTION public.personal_birthdays()
 RETURNS TABLE(student_id uuid, nome text, usuario text, dia integer, mes integer, em_dias integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as d),
  janela as (select (h.d + g)::date as dia, g from hoje h, generate_series(0, 7) g)
  select sp.student_id, p.name, p.username,
         extract(day from sp.birth_date)::int, extract(month from sp.birth_date)::int, j.g
    from public.student_profiles sp
    join public.profiles p on p.id = sp.student_id
    join janela j on to_char(j.dia, 'MM-DD') = case
         when to_char(sp.birth_date, 'MM-DD') = '02-29'
          and extract(day from make_date(extract(year from j.dia)::int, 3, 1) - 1) = 28
         then '02-28' else to_char(sp.birth_date, 'MM-DD') end
   where sp.birth_date is not null
     and exists (select 1 from public.profiles me where me.id = auth.uid() and me.role = 'personal')
     and exists (select 1 from public.personal_students ps
                  where ps.personal_id = auth.uid() and ps.student_id = sp.student_id
                    and ps.active and ps.archived_at is null and ps.ended_at is null)
   order by j.g, p.name
$function$;

revoke execute on function public.personal_birthdays() from public, anon;
grant  execute on function public.personal_birthdays() to authenticated;

-- ── 16. Ultimo treino real por aluno (2026-12-18, fix-ultimo-treino) ─────────
-- Card "Ultimo treino" da tela de Alunos com a mesma regra do Relatorios: execucao
-- com ao menos um valor (o "Nao executado", tudo nulo, nao conta), dia de SP ate
-- hoje (compara o dia, nao o instante: o retroativo de hoje grava 12:00 de SP);
-- retroativo (is_manual) conta igual. Mais de 500 ids: nenhuma linha.
-- SECURITY INVOKER: valem as RLS de workout_executions e workouts (o join em
-- workouts repete o workouts!inner() do app). search_path = '', dono postgres.
-- Privilegio EXECUTE (proacl): postgres, authenticated, service_role (sem PUBLIC e anon).
-- Aplicada em 2026-12-18 02:32 UTC, depois do ensaio com rollback (E1: 18/18 linhas,
-- 0 divergencias da consulta direta; zzp ve so o proprio aluno).
-- md5 de pg_get_functiondef: b80e44539cc11037bf6cc1a837bb5a4f.
-- Sem trigger de data futura (decisao do dono): a trava fica so no app.
CREATE OR REPLACE FUNCTION public.personal_last_trained_days(p_student_ids uuid[])
 RETURNS TABLE(student_id uuid, last_day date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
      select e.student_id,
             max((e.executed_at at time zone 'America/Sao_Paulo')::date) as last_day
      from public.workout_executions e
      join public.workouts w on w.id = e.workout_id
      where cardinality(p_student_ids) <= 500
        and e.student_id = any (p_student_ids)
        and (e.executed_at at time zone 'America/Sao_Paulo')::date
            <= (now() at time zone 'America/Sao_Paulo')::date
        and (e.weight_executed is not null or e.reps_executed is not null
             or e.seconds_executed is not null or e.distance_executed_km is not null
             or e.speed_executed_kmh is not null or e.duration_executed_min is not null)
      group by e.student_id
    $function$;

revoke execute on function public.personal_last_trained_days(uuid[]) from public, anon;
grant  execute on function public.personal_last_trained_days(uuid[]) to authenticated;

-- ============================================================================
-- FIM - REFERENCIA, NAO REAPLICAR
-- ============================================================================
