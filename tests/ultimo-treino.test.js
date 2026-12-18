// "Ultimo treino" do card de Alunos e "treinou no periodo" do Relatorios com a mesma regra.
// Funcoes puras dos blocos @@ultimo-treino-pure e @@reports-pure rodam num contexto vm (sem
// navegador e sem banco); o resto e conferido no texto do index.html. Somente dados ficticios.
// Uso, na raiz do repositorio: node tests/ultimo-treino.test.js
process.env.TZ = 'America/Sao_Paulo'
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
const code = html.replace(/^\s*\/\/.*$/gm, '')
function block(name) {
  const m = html.match(new RegExp(`// @@${name}:begin\\n([\\s\\S]*?)// @@${name}:end`))
  if (!m) throw new Error('bloco nao achado: ' + name)
  return m[1]
}
function grab(re, what) { const m = code.match(re); if (!m) throw new Error('nao achado: ' + what); return m[0] }
// Ate a primeira "}" na coluna 0 (aceita parametro padrao com parenteses, como `date = new Date()`).
const fn = name => grab(new RegExp(`(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`), name)
const src = [
  "const APP_TZ = 'America/Sao_Paulo'",
  fn('localDateStr'), fn('parseLocalDate'), fn('addDaysStr'), fn('fmtDate'), fn('fmtKg'),
  fn('getWorkoutVolume'), fn('progressExecHasData'), fn('progressExecWithDay'), fn('progressDayOnly'),
  // Stubs simples: o teste do relatorio so confere sessoes e dias, nao o tipo do exercicio.
  "const isTimedEx = we => we?.measure === 'tempo'",
  'const isBodyweightEx = we => !!we?.bodyweight',
  "const cleanDayName = s => String(s || '').trim() || null",
  block('ultimo-treino-pure'),
  block('reports-pure'),
  `;({ execTrainedDay, lastTrainedDay, isFutureDay, studentCardMetaHTML, buildStudentReport, reportRange,
     WORKOUT_FUTURE_START_MSG, MANUAL_EXEC_FUTURE_MSG })`,
].join('\n')
const T = vm.runInNewContext(src, { Date, Number, String, Array, Math, JSON, Object, Map, Set, parseInt, parseFloat, isNaN })

let n = 0, fail = 0
function t(name, f) { n++; try { f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

const HOJE = '2026-12-17'
const at = (day, hh = '12:00') => new Date(`${day}T${hh}:00-03:00`).toISOString()
const real   = (day, extra = {}) => ({ executed_at: at(day), weight_executed: 20, reps_executed: 10, session_id: 's-' + day, ...extra })
const naoExe = (day) => ({ executed_at: at(day), weight_executed: null, reps_executed: null, session_id: 'n-' + day })

// ── regra unica ──
t('so "Nao executado" (tudo nulo) nao conta: null', () => {
  assert.strictEqual(T.lastTrainedDay([naoExe('2026-12-14'), naoExe('2026-11-10')], HOJE), null)
})
t('sem execucao nenhuma: null', () => {
  assert.strictEqual(T.lastTrainedDay([], HOJE), null)
  assert.strictEqual(T.lastTrainedDay(null, HOJE), null)
})
t('pega o maior dia com valor, ignorando "Nao executado" mais novo', () => {
  assert.strictEqual(T.lastTrainedDay([real('2026-12-01'), naoExe('2026-12-14'), real('2026-11-20')], HOJE), '2026-12-01')
})
t('retroativo (is_manual, sem session_id) conta igual', () => {
  assert.strictEqual(T.lastTrainedDay([real('2026-12-15', { is_manual: true, session_id: null })], HOJE), '2026-12-15')
})
t('execucao em dia futuro e ignorada', () => {
  assert.strictEqual(T.lastTrainedDay([real('2026-12-10'), real('2026-12-19'), real('2027-01-09')], HOJE), '2026-12-10')
})
t('retroativo de hoje (12:00 SP) conta mesmo antes do meio-dia', () => {
  assert.strictEqual(T.execTrainedDay(real(HOJE), HOJE), HOJE)
})
t('fuso: 23h30 de SP fica no dia de SP (UTC ja e o dia seguinte)', () => {
  const ex = { executed_at: '2026-12-16T02:30:00Z', reps_executed: 8 }   // 15/12 23:30 em SP
  assert.strictEqual(T.execTrainedDay(ex, HOJE), '2026-12-15')
})
t('aerobico so com minutos e por tempo so com segundos contam', () => {
  assert.strictEqual(T.execTrainedDay({ executed_at: at('2026-12-12'), duration_executed_min: 30 }, HOJE), '2026-12-12')
  assert.strictEqual(T.execTrainedDay({ executed_at: at('2026-12-11'), seconds_executed: 45 }, HOJE), '2026-12-11')
})
t('carga 0 com reps conta (valor registrado, nao nulo)', () => {
  assert.strictEqual(T.execTrainedDay({ executed_at: at('2026-12-13'), weight_executed: 0, reps_executed: 12 }, HOJE), '2026-12-13')
})
t('executed_at invalido ou ausente: null', () => {
  assert.strictEqual(T.execTrainedDay({ executed_at: 'xx', reps_executed: 1 }, HOJE), null)
  assert.strictEqual(T.execTrainedDay({ reps_executed: 1 }, HOJE), null)
})

// ── relatorio com a mesma regra ──
t('relatorio: lastDay igual ao lastTrainedDay no mesmo periodo', () => {
  const execs = [real('2026-11-20'), real('2026-12-05'), naoExe('2026-12-14'), real('2026-12-16', { is_manual: true, session_id: null })]
  const range = T.reportRange(30, HOJE)
  const rep = T.buildStudentReport(execs, range, HOJE)
  assert.strictEqual(rep.lastDay, T.lastTrainedDay(execs, HOJE))
  assert.strictEqual(rep.sessions, 3)
})
t('relatorio: aluno so com "Nao executado" = 0 sessoes e card "—"', () => {
  const execs = [naoExe('2026-12-14')]
  assert.strictEqual(T.buildStudentReport(execs, T.reportRange(30, HOJE), HOJE).sessions, 0)
  assert.match(T.studentCardMetaHTML(T.lastTrainedDay(execs, HOJE), null), /Último treino: —/)
})
t('relatorio sem periodo tambem ignora execucao futura', () => {
  const rep = T.buildStudentReport([real('2026-12-10'), real('2026-12-20')], null, HOJE)
  assert.strictEqual(rep.sessions, 1)
  assert.strictEqual(rep.lastDay, '2026-12-10')
})

// ── data futura ──
t('isFutureDay: so depois de hoje; formato invalido nao e futuro', () => {
  assert.strictEqual(T.isFutureDay('2026-12-18', HOJE), true)
  assert.strictEqual(T.isFutureDay('2027-01-09', HOJE), true)
  assert.strictEqual(T.isFutureDay(HOJE, HOJE), false)
  assert.strictEqual(T.isFutureDay('2026-12-16', HOJE), false)
  for (const v of ['', null, undefined, '18/12/2026', '2026-1-1']) assert.strictEqual(T.isFutureDay(v, HOJE), false, String(v))
})
t('textos dos avisos', () => {
  assert.strictEqual(T.WORKOUT_FUTURE_START_MSG, 'Data de início no futuro. Confirmar?')
  assert.match(T.MANUAL_EXEC_FUTURE_MSG, /futuro/)
})

// ── card ──
t('card: ultimo treino da execucao, ficha e volume da ficha separados', () => {
  const h = T.studentCardMetaHTML('2026-11-13', { date: '2026-12-14', total_volume: 1500 })
  assert.match(h, /Último treino: 13\/11\/2026/)
  assert.match(h, /Ficha desde: 14\/12\/2026/)
  assert.match(h, /Volume da ficha: 1\.500 kg/)
  assert.doesNotMatch(h, /Último treino: 14\/12/)
})
t('card: ficha com inicio futuro nao vira ultimo treino', () => {
  const h = T.studentCardMetaHTML('2026-12-17', { date: '2027-01-09', total_volume: 0 })
  assert.match(h, /Último treino: 17\/12\/2026/)
  assert.match(h, /Ficha desde: 09\/01\/2027/)
})
t('card: sem ficha e sem treino = tracos; falha ao carregar = "indisponível"', () => {
  const h = T.studentCardMetaHTML(null, null)
  assert.match(h, /Último treino: —/); assert.match(h, /Ficha desde: —/); assert.match(h, /Volume da ficha: —/)
  assert.match(T.studentCardMetaHTML(undefined, null), /Último treino: indisponível/)
})

// ── fiacao no index.html ──
t('card usa studentCardMetaHTML e fetchLastTrainedDays; rotulo antigo "Volume:" saiu', () => {
  assert.match(code, /studentCardMetaHTML\(s\.lastDay, s\.last\)/)
  assert.match(code, /trainedById = await fetchLastTrainedDays\(/)
  assert.doesNotMatch(code, /Último treino: \$\{s\.last \?/)
  assert.doesNotMatch(code, /Volume: \$\{vol/)
})
t('contador do topo: "Com ficha" (conta alunos com ficha, nao com treino feito)', () => {
  assert.match(html, /<div class="stat-label">Com ficha<\/div>/)
  assert.doesNotMatch(html, /Com treinos registrados/)
})
t('RPC personal_last_trained_days com p_student_ids; fallback so em PGRST202', () => {
  const f = fn('fetchLastTrainedDays')
  assert.match(f, /sb\.rpc\('personal_last_trained_days', \{ p_student_ids: part \}\)/)
  assert.match(f, /error\.code === 'PGRST202'\) return _fetchLastTrainedDaysOneByOne/)
  assert.match(f, /throw error/)
})
t('fallback: mesmo filtro (com valor, ate o fim de hoje em SP, RLS de workouts)', () => {
  const f = fn('_fetchLastTrainedDaysOneByOne')
  assert.match(f, /workouts!inner\(\)/)
  assert.match(f, /\.lte\('executed_at', untilISO\)/)
  assert.match(f, /T23:59:59\.999\$\{APP_TZ_OFFSET\}/)
  assert.match(f, /\.not\.is\.null/)
  assert.match(f, /\.limit\(1\)/)
})
t('relatorio usa execTrainedDay', () => {
  assert.match(block('reports-pure'), /const day = execTrainedDay\(raw, todayStr\)/)
})
t('ficha: confirm com o aviso antes de gravar e botao solto no cancelar', () => {
  const f = fn('saveWorkout')
  const i = f.indexOf('isFutureDay(date) && !confirm(WORKOUT_FUTURE_START_MSG)')
  assert.ok(i > 0, 'confirm ausente')
  assert.ok(i < f.indexOf("from('workouts').update"), 'confirm depois do update')
  assert.ok(i < f.indexOf("from('workouts').insert"), 'confirm depois do insert')
  assert.match(f.slice(i, i + 300), /btn\.disabled = false/)
})
t('retroativo: max = hoje ao abrir, rascunho futuro volta a hoje e checagem no salvar', () => {
  assert.match(fn('openManualExecutionModal'), /getElementById\('manual-exec-date'\)\.max\s+= today\(\)/)
  assert.match(fn('_restoreManualExecutionDraftIfAny'), /state\.date && !isFutureDay\(state\.date\) \? state\.date : today\(\)/)
  const f = fn('confirmManualExecution')
  const i = f.indexOf('isFutureDay(dateVal)')
  assert.ok(i > 0 && i < f.indexOf('const executedAt'), 'checagem ausente ou depois do executedAt')
  assert.match(f.slice(i, i + 120), /toast\(MANUAL_EXEC_FUTURE_MSG, 'error'\)/)
})
t('sem trigger novo: o app nao depende de erro 23514 em workout_executions', () => {
  assert.doesNotMatch(fn('confirmManualExecution'), /23514/)
})

console.log(`${n - fail}/${n} testes OK`)
if (fail) process.exit(1)
