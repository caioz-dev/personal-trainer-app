// Testes do "Salvando..." travado: avaliacao do treino (submitReview), "Nao executado"
// (saveWorkoutExecutions, checagem e gravacao) e registro retroativo (insertWorkoutExecutions).
// Em falha o botao volta ao normal na hora, sem depender do aviso; com o aviso expirado ainda
// da para tentar pelo botao; o sucesso segue igual. Banco e DOM falsos, dados ficticios.
// Uso, na raiz: node tests/salvando-travado.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
function fn(name) {
  const r = html.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))
  if (!r) throw new Error('funcao nao achada: ' + name)
  return r[0]
}
const SRC = ['submitReview', 'saveReview', 'finishAndCloseComparison', 'saveWorkoutExecutions',
  '_retryExecutionsSave', 'insertWorkoutExecutions'].map(fn).join('\n')

const SESSAO = '11111111-2222-4333-8444-555555555555'
const tick = () => new Promise(r => setImmediate(r))
async function flush() { for (let i = 0; i < 20; i++) await tick() }

function setup() {
  const el = id => ({ id, style: { display: 'none' }, disabled: false, textContent: '', innerHTML: '', value: '' })
  const els = {}
  for (const id of ['review-modal', 'review-modal-notes', 'review-submit-btn', 'comparison-modal', 'comparison-close-btn'])
    els[id] = el(id)
  els['review-submit-btn'].innerHTML = 'Continuar <svg data-n="arrow-right"></svg>'
  els['comparison-close-btn'].textContent = 'Fechar'
  const toasts = []
  // Banco falso: cada chamada consome o proximo resultado da fila ('ok', 'erro' ou 'rede').
  const fila = []
  const calls = []
  const resultado = () => {
    const r = fila.length ? fila.shift() : 'ok'
    if (r === 'rede') return Promise.reject(new Error('Failed to fetch'))
    return Promise.resolve(r === 'ok' ? { data: [], error: null } : { data: null, error: { message: 'falha simulada' } })
  }
  const sb = {
    from: tabela => {
      const q = {
        select: () => q, eq: () => q,
        in: () => { calls.push([tabela, 'select']); return resultado() },
        insert: () => { calls.push([tabela, 'insert']); return resultado() },
        upsert: () => { calls.push([tabela, 'upsert']); return resultado() },
      }
      return q
    }
  }
  const ctx = {
    document: { getElementById: id => els[id] || null },
    console: { error() {}, warn() {}, log() {} },
    sb, UUID_V4_RE: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    toast: (msg, type, opts = {}) => { const t = { msg, type, opts }; toasts.push(t); return t },
    currentWorkoutData: { id: 'w1', workout_exercises: [{ id: 'e1' }, { id: 'e2' }] },
    profile: { id: 'aluno-ficticio', role: 'student' },
    _execSessionId: SESSAO, _selectedFeeling: 4, _selectedEffort: 7, _pendingReviewFinalTime: '00:10:00',
    exerciseExecutions: {}, _execNameColReady: false, _execDayColsReady: false, _execDayOverrides: {},
    _execFinishedAt: 0, _pendingExecutionsSave: null, _reviewSaving: false,
    cleanDayName: () => '', dayPlanFields: () => ({}), effectiveExecEx: e => e, LIVE_DAY_PLAN_KEYS: [],
    currentView: 'outra', navGen: 0, renderHistory() {},
    comparativos: 0, dismissed: 0,
  }
  ctx.showComparisonModal = () => { ctx.comparativos++; els['comparison-modal'].style.display = 'flex' }
  ctx.dismissComparison = () => { ctx.dismissed++; els['comparison-modal'].style.display = 'none'; ctx.currentWorkoutData = null; ctx._pendingExecutionsSave = null }
  vm.createContext(ctx)
  vm.runInContext(SRC, ctx)
  return { ctx, els, toasts, fila, calls }
}

let n = 0, fail = 0
const tests = []
function t(name, f) { tests.push([name, f]) }

// ── Avaliacao do treino ──
t('avaliacao: falha -> "Continuar" volta ao normal na hora e o modal segue aberto', async () => {
  const { ctx, els, toasts, fila } = setup()
  els['review-modal'].style.display = 'flex'
  fila.push('erro')
  const p = ctx.submitReview()
  assert.strictEqual(els['review-submit-btn'].textContent, 'Salvando…')
  assert.strictEqual(els['review-submit-btn'].disabled, true)
  await p
  assert.strictEqual(els['review-submit-btn'].disabled, false)
  assert.strictEqual(els['review-submit-btn'].innerHTML, 'Continuar <svg data-n="arrow-right"></svg>')
  assert.strictEqual(els['review-modal'].style.display, 'flex')
  assert.strictEqual(ctx.comparativos, 0)
  assert.strictEqual(toasts.length, 1)
  assert.strictEqual(toasts[0].opts.actionLabel, 'Tentar novamente') })

t('avaliacao: erro de rede (Promise rejeitada) tambem solta o botao', async () => {
  const { ctx, els, fila } = setup()
  els['review-modal'].style.display = 'flex'
  fila.push('rede')
  await ctx.submitReview()
  assert.strictEqual(els['review-submit-btn'].disabled, false)
  assert.strictEqual(ctx._reviewSaving, false) })

t('avaliacao: aviso expirado (sem tocar) -> "Continuar" de novo grava e segue', async () => {
  const { ctx, els, fila, calls } = setup()
  els['review-modal'].style.display = 'flex'
  fila.push('erro')
  await ctx.submitReview()
  await ctx.submitReview()   // o aviso sumiu; o aluno toca o botao
  assert.strictEqual(calls.filter(c => c[0] === 'workout_reviews').length, 2)
  assert.strictEqual(els['review-modal'].style.display, 'none')
  assert.strictEqual(ctx.comparativos, 1) })

t('avaliacao: "Tentar novamente" do aviso faz o mesmo que "Continuar"', async () => {
  const { ctx, els, toasts, fila } = setup()
  els['review-modal'].style.display = 'flex'
  fila.push('erro')
  await ctx.submitReview()
  await toasts[0].opts.onAction()
  assert.strictEqual(ctx.comparativos, 1)
  assert.strictEqual(els['review-modal'].style.display, 'none') })

t('avaliacao: clique duplo e aviso durante o envio nao gravam duas vezes', async () => {
  const { ctx, els, calls } = setup()
  els['review-modal'].style.display = 'flex'
  const p = ctx.submitReview()
  await ctx.submitReview()
  await p
  assert.strictEqual(calls.filter(c => c[0] === 'workout_reviews').length, 1)
  assert.strictEqual(ctx.comparativos, 1) })

t('avaliacao: aviso antigo depois do sucesso (modal fechado) nao faz nada', async () => {
  const { ctx, els, toasts, fila, calls } = setup()
  els['review-modal'].style.display = 'flex'
  fila.push('erro')
  await ctx.submitReview()
  await ctx.submitReview()
  await toasts[0].opts.onAction()
  assert.strictEqual(calls.length, 2)
  assert.strictEqual(ctx.comparativos, 1) })

t('avaliacao: sucesso igual a antes (upsert por sessao, fecha modal, abre comparativo)', async () => {
  const { ctx, els, toasts, calls } = setup()
  els['review-modal'].style.display = 'flex'
  await ctx.submitReview()
  assert.deepStrictEqual(calls, [['workout_reviews', 'upsert']])
  assert.strictEqual(els['review-modal'].style.display, 'none')
  assert.strictEqual(ctx.comparativos, 1)
  assert.strictEqual(toasts.length, 0) })

t('avaliacao: sem nada preenchido segue direto, sem gravar', async () => {
  const { ctx, els, calls } = setup()
  els['review-modal'].style.display = 'flex'
  ctx._selectedFeeling = null; ctx._selectedEffort = null
  await ctx.submitReview()
  assert.strictEqual(calls.length, 0)
  assert.strictEqual(ctx.comparativos, 1) })

// ── "Nao executado" e o "Fechar" do comparativo ──
async function comparativoAberto(falhas) {
  const s = setup()
  s.fila.push(...falhas)
  s.ctx._pendingExecutionsSave = s.ctx.saveWorkoutExecutions('w1')
  s.els['comparison-modal'].style.display = 'flex'
  return s
}

t('fechar: falha na checagem -> "Fechar" volta ao normal e o comparativo segue', async () => {
  const { ctx, els, toasts } = await comparativoAberto(['erro'])
  await ctx.finishAndCloseComparison()
  assert.strictEqual(els['comparison-close-btn'].disabled, false)
  assert.strictEqual(els['comparison-close-btn'].textContent, 'Fechar')
  assert.strictEqual(ctx.dismissed, 0)
  assert.strictEqual(toasts.length, 1)
  assert.ok(/conferir/.test(toasts[0].msg))
  assert.strictEqual(toasts[0].opts.actionLabel, 'Tentar novamente') })

t('fechar: falha na gravacao -> "Fechar" volta ao normal', async () => {
  const { ctx, els, toasts } = await comparativoAberto(['ok', 'erro'])
  await ctx.finishAndCloseComparison()
  assert.strictEqual(els['comparison-close-btn'].disabled, false)
  assert.strictEqual(els['comparison-close-btn'].textContent, 'Fechar')
  assert.strictEqual(ctx.dismissed, 0)
  assert.ok(/salvar os dados/.test(toasts[0].msg))
  assert.strictEqual(toasts[0].opts.actionLabel, 'Tentar novamente') })

t('fechar: aviso expirado -> tocar "Fechar" de novo grava e encerra', async () => {
  const { ctx, calls } = await comparativoAberto(['ok', 'erro'])
  await ctx.finishAndCloseComparison()
  await ctx.finishAndCloseComparison()
  assert.strictEqual(ctx.dismissed, 1)
  assert.strictEqual(calls.filter(c => c[1] === 'upsert').length, 2) })

t('fechar: falha ainda na avaliacao -> primeiro toque em "Fechar" ja tenta de novo', async () => {
  const { ctx, calls } = await comparativoAberto(['erro'])
  await flush()                      // falhou antes de o aluno chegar ao comparativo
  assert.strictEqual(ctx._pendingExecutionsSave.result, false)
  await ctx.finishAndCloseComparison()
  assert.strictEqual(ctx.dismissed, 1)
  assert.strictEqual(calls.filter(c => c[1] === 'select').length, 2) })

t('fechar: "Tentar novamente" do aviso com o comparativo aberto = tocar "Fechar"', async () => {
  const { ctx, toasts } = await comparativoAberto(['ok', 'erro'])
  await ctx.finishAndCloseComparison()
  await toasts[0].opts.onAction()
  assert.strictEqual(ctx.dismissed, 1) })

t('fechar: "Tentar novamente" ainda na avaliacao so refaz a gravacao', async () => {
  const s = setup()
  s.fila.push('rede')
  s.ctx._pendingExecutionsSave = s.ctx.saveWorkoutExecutions('w1')
  await flush()
  await s.toasts[0].opts.onAction()
  await s.ctx._pendingExecutionsSave
  assert.strictEqual(s.ctx._pendingExecutionsSave.result, true)
  assert.strictEqual(s.ctx.dismissed, 0) })

t('fechar: clique duplo durante o envio nao dispara outra tentativa', async () => {
  const { ctx, calls } = await comparativoAberto([])
  const p = ctx.finishAndCloseComparison()
  await ctx.finishAndCloseComparison()
  await p
  assert.strictEqual(ctx.dismissed, 1)
  assert.strictEqual(calls.filter(c => c[1] === 'select').length, 1) })

t('fechar: sucesso igual a antes (checa, grava com upsert e encerra)', async () => {
  const { ctx, els, toasts, calls } = await comparativoAberto([])
  await ctx.finishAndCloseComparison()
  assert.deepStrictEqual(calls, [['workout_executions', 'select'], ['workout_executions', 'upsert']])
  assert.strictEqual(ctx.dismissed, 1)
  assert.strictEqual(els['comparison-close-btn'].textContent, 'Fechar')
  assert.strictEqual(toasts.length, 0) })

// ── Registro retroativo (insert puro) ──
t('registro: falha resolve false (nao fica pendurado) e o aviso chama onRetry', async () => {
  const { ctx, toasts, fila } = setup()
  fila.push('erro')
  let retries = 0
  const ok = await ctx.insertWorkoutExecutions([{ a: 1 }], { onRetry: () => retries++ })
  assert.strictEqual(ok, false)
  assert.strictEqual(toasts[0].opts.actionLabel, 'Tentar novamente')
  toasts[0].opts.onAction()
  assert.strictEqual(retries, 1) })

t('registro: sucesso resolve true com insert puro', async () => {
  const { ctx, calls, toasts } = setup()
  assert.strictEqual(await ctx.insertWorkoutExecutions([{ a: 1 }]), true)
  assert.deepStrictEqual(calls, [['workout_executions', 'insert']])
  assert.strictEqual(toasts.length, 0) })

// ── Conferencias no index.html ──
t('index: "Registrar treino" solta o botao no finally e o aviso repete a mesma acao', () => {
  const f = fn('confirmManualExecution')
  assert.ok(/manual-exec-save-btn'\)\?\.disabled \|\| !_manualExecStudentId\) return/.test(f), 'sem trava de reentrada')
  assert.ok(/insertWorkoutExecutions\(records, \{ onRetry: confirmManualExecution \}\)/.test(f))
  assert.ok(/finally \{\s*btn\.disabled = false\s*setBtnLabel\(btn, 'Registrar treino', 'check'\)/.test(f))
  assert.ok(/if \(ok\) \{\s*toast\('Treino registrado com sucesso!'/.test(f)) })

t('index: logout trata falha como nao gravado (avisa como no tempo esgotado)', () => {
  assert.ok(/_pendingExecutionsSave\.then\(ok => ok !== false\)/.test(fn('doLogout'))) })

t('index: botao "Continuar" da avaliacao tem id e os 3 avisos seguem com 30 s', () => {
  assert.ok(html.includes('<button id="review-submit-btn" class="btn btn-success btn-block" style="margin-top:1.25rem" onclick="submitReview()">'))
  assert.strictEqual((SRC.match(/autoCloseMs: 30000/g) || []).length, 3)
  assert.ok(!/saveReviewWithRetry/.test(html), 'sobrou chamada ao nome antigo') })

;(async () => {
  for (const [name, f] of tests) {
    n++
    try { await f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) }
  }
  console.log(`${n - fail}/${n} testes OK`)
  if (fail) process.exit(1)
})()
