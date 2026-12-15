// Testes do rascunho de treino (valores digitados e nao salvos), Wake Lock e aviso ao reabrir.
// Somente dados ficticios (ids e numeros inventados). Sem navegador e sem banco.
// Uso, na raiz do repositorio: node tests/treino-rascunho.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
function block(name) {
  const m = html.match(new RegExp(`// @@${name}:begin\\n([\\s\\S]*?)// @@${name}:end`))
  if (!m) throw new Error('bloco nao achado: ' + name)
  return m[1]
}
function fn(name) {
  const m = html.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))
  if (!m) throw new Error('funcao nao achada: ' + name)
  return m[0]
}
const T = vm.runInNewContext(block('treino-draft-pure') +
  ';({ DRAFT_FIELDS, cleanDraftValue, sanitizeSetDrafts, draftCount, savedSetCount, resumeMessage })', { Number, String, Set, Object })
const J = x => JSON.stringify(x)

let n = 0, fail = 0
function t(name, f) { n++; try { f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

const A = 'aaaaaaaa-1111-4111-8111-111111111111', B = 'bbbbbbbb-2222-4222-8222-222222222222', C = 'day-cccccccc-3333-4333-8333-333333333333'

// ── valores ──
t('valor: numero dentro do limite fica como digitado; virgula vira ponto', () => {
  assert.strictEqual(T.cleanDraftValue('w', ' 42.5 '), '42.5')
  assert.strictEqual(T.cleanDraftValue('w', '0'), '0')
  assert.strictEqual(T.cleanDraftValue('w', '37,5'), '37.5')
  assert.strictEqual(T.cleanDraftValue('r', '12'), '12')
  assert.strictEqual(T.cleanDraftValue('s', '3600'), '3600')
  assert.strictEqual(T.cleanDraftValue('dur', '45'), '45') })
t('valor: vazio, texto, negativo, fora do limite, campo desconhecido ou longo demais vira null', () => {
  for (const [f, v] of [['w', ''], ['w', null], ['w', 'abc'], ['w', '-1'], ['w', '1001'], ['r', '0'], ['s', '3601'],
                        ['x', '1'], ['w', '1e3'], ['w', '12345678901'], ['r', '<b>'], ['w', '1.2.3']])
    assert.strictEqual(T.cleanDraftValue(f, v), null, `${f}=${v}`) })

// ── limpeza do rascunho ──
t('rascunho: serie ja salva prevalece; exercicio fora da tela cai; numero de serie invalido cai', () => {
  const drafts = {
    [A]: { 1: { w: '40', r: '10' }, 2: { w: '42', r: '8' }, 0: { w: '1' }, 99: { w: '1' }, x: { w: '1' } },
    [B]: { 1: { w: '20', r: '12' } },
    removido: { 1: { w: '10', r: '10' } },
  }
  const out = T.sanitizeSetDrafts(drafts, [A, B], { [A]: { 1: { weight_executed: 40, reps_executed: 10 } } })
  assert.strictEqual(J(out), J({ [A]: { 2: { w: '42', r: '8' } }, [B]: { 1: { w: '20', r: '12' } } }))
  assert.strictEqual(T.draftCount(out), 2) })
t('rascunho: so campos conhecidos e validos; linha sem nenhum valor valido cai', () => {
  const out = T.sanitizeSetDrafts({ [A]: { 1: { w: '30', r: 'abc', evil: '<img>' }, 2: { w: '', r: '' } } }, [A], {})
  assert.strictEqual(J(out), J({ [A]: { 1: { w: '30' } } })) })
t('rascunho: aerobico (dur, dist, speed) e exercicio so de hoje (id day-...)', () => {
  const out = T.sanitizeSetDrafts({ [C]: { 1: { dur: '30', dist: '5.2', speed: '10.4' } } }, [C], {})
  assert.strictEqual(J(out), J({ [C]: { 1: { dur: '30', dist: '5.2', speed: '10.4' } } })) })
t('rascunho: entrada invalida (null, texto, array) vira objeto vazio', () => {
  for (const d of [null, undefined, 'x', 42]) assert.strictEqual(J(T.sanitizeSetDrafts(d, [A], {})), '{}')
  assert.strictEqual(J(T.sanitizeSetDrafts({ [A]: 'x' }, [A], {})), '{}') })
t('rascunho: limite de linhas (400)', () => {
  const big = {}
  for (let e = 0; e < 20; e++) { big['e' + e] = {}; for (let s = 1; s <= 30; s++) big['e' + e][s] = { w: '10', r: '10' } }
  const out = T.sanitizeSetDrafts(big, Object.keys(big), {})
  assert.strictEqual(T.draftCount(out), 400) })

// ── aviso ──
t('aviso: registro ao vivo com nome, salvas e recuperadas, pede para conferir', () => {
  const m = T.resumeMessage('live', 'ZZ Aluno', '14/12 17:00', 2, 3)
  assert.strictEqual(m, 'Registro ao vivo de ZZ Aluno retomado (iniciado em 14/12 17:00): 2 séries salvas, 3 séries com valores digitados recuperadas. Confira os campos destacados e toque em Salvar.') })
t('aviso: treino guiado, singular, sem rascunho nao pede para conferir', () => {
  assert.strictEqual(T.resumeMessage('exec', '', '14/12 17:00', 1, 0), 'Treino retomado (iniciado em 14/12 17:00): 1 série salva.')
  assert.ok(/1 série com valores digitados recuperada\./.test(T.resumeMessage('exec', '', 'x', 0, 1)))
  assert.strictEqual(T.savedSetCount({ [A]: { 1: {}, 2: {} }, [B]: { 1: {} } }), 3) })

// ── ligacao no app (estatico) ──
t('snapshots levam o rascunho (ao vivo e guiado, este so em andamento)', () => {
  assert.ok(/drafts:\s+_collectSetDrafts\('live'\)/.test(fn('saveLiveExecutionState')))
  assert.ok(/drafts:\s+\(_execPhase \|\| 'running'\) === 'running' \? _collectSetDrafts\('exec'\) : \{\}/.test(fn('saveExecutionState'))) })
t('so linhas tocadas e nao salvas entram; tocar marca a linha; salvar tira destaque e toque', () => {
  assert.ok(/data-touched="1"\]/.test(fn('_collectSetDrafts')) && /live-set-saved'\)\) return/.test(fn('_collectSetDrafts')))
  assert.ok(/row\.dataset\.touched = '1'/.test(fn('markLiveSetDirty')) && /row\.dataset\.touched = '1'/.test(fn('markExecSetDirty')))
  for (const f of ['saveLiveSet', 'saveExecSet'])
    assert.ok(/row\?\.classList\.remove\('live-set-draft'\); if \(row\) delete row\.dataset\.touched/.test(fn(f)), f) })
t('reabrir: rascunho limpo pela funcao pura, aplicado com destaque e aviso que fica ate o toque', () => {
  for (const f of ['restoreLiveExecutionState', 'restoreExecutionState']) {
    const b = fn(f)
    assert.ok(/sanitizeSetDrafts\(state\.drafts,/.test(b), f)
    assert.ok(/_applySetDrafts\('(live|exec)', drafts, true\)/.test(b), f)
    assert.ok(/resumeMessage\(/.test(b) && /actionLabel: 'Entendi'/.test(b), f)
  }
  assert.ok(/classList\.add\('live-set-draft'\)/.test(fn('_applySetDrafts')))
  assert.ok(/\.live-set-row\.live-set-draft \{/.test(html)) })
t('editar exercicio do dia nao apaga o digitado', () => {
  assert.ok(/_applySetDrafts\('live', typed, false\)/.test(fn('refreshLiveExerciseCard')))
  assert.ok(/_applySetDrafts\('exec', typed, false\)/.test(fn('_refreshExecTodayCard'))) })
t('ouvintes: um registro so; input com espera de 400 ms; oculta e pagehide gravam na hora', () => {
  const b = fn('_initTrainingDraftListeners')
  assert.ok(/if \(_trainingListeners\) return\n\s+_trainingListeners = true/.test(b))
  assert.ok(/setTimeout\(_flushTrainingDrafts, 400\)/.test(b))
  assert.ok(/visibilityState === 'hidden'\) _flushTrainingDrafts\(\)/.test(b) && /'pagehide', _flushTrainingDrafts/.test(b))
  assert.strictEqual((html.match(/addEventListener\('pagehide'/g) || []).length, 1) })
t('Wake Lock: pedido so com treino ativo e aba visivel; solto ao finalizar e no logout', () => {
  const s = fn('_wakeLockSync')
  assert.ok(/visibilityState === 'visible' && \(_liveTrainingActive\(\) \|\| _execTrainingActive\(\)\)/.test(s))
  assert.ok(/if \(!want\) \{ _wakeLockRelease\(\); return \}/.test(s) && /navigator\.wakeLock\.request\('screen'\)/.test(s))
  assert.ok(/console\.warn\('\[wakeLock\]'/.test(s), 'sem suporte ou recusa: so aviso no console')
  assert.ok(/_wakeLockSync\(\)\s+\/\/ sem treino ativo/.test(fn('finishLiveExecution')))
  assert.ok(/_wakeLockSync\(\)\s+\/\/ sem treino ativo/.test(fn('finishWorkout')))
  assert.ok(/_wakeLockRelease\(\)/.test(fn('resetAppState')))
  for (const f of ['startWorkoutExecution', 'startLiveExecution', 'restoreLiveExecutionState', 'restoreExecutionState'])
    assert.ok(/_wakeLockSync\(\)/.test(fn(f)) && /_initTrainingDraftListeners\(\)/.test(fn(f)), f) })

console.log(fail ? `${n - fail}/${n} testes OK, ${fail} FALHARAM` : `${n}/${n} testes OK`)
process.exit(fail ? 1 : 0)
