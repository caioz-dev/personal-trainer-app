// Testes da consulta periodica de convites do aluno (convite em tempo quase real).
// Timers, relogio e aba sao falsos: sem navegador e sem banco.
// Uso, na raiz do repositorio: node tests/convite-poll.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
function block(name) {
  const m = html.match(new RegExp(`// @@${name}:begin\\n([\\s\\S]*?)// @@${name}:end`))
  if (!m) throw new Error('bloco nao achado: ' + name)
  return m[1]
}
function fnBody(name) {
  const m = html.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))
  if (!m) throw new Error('funcao nao achada: ' + name)
  return m[0]
}
const T = vm.runInNewContext(block('convite-poll-pure') +
  ';({ INVITE_POLL_MS, INVITE_POLL_MIN_GAP_MS, inviteCountDecision, inviteIsAuthError, makeInvitePoller })',
  { Number, String, console: { warn() {} } })

let n = 0, fail = 0
// objetos do contexto vm tem outro Object.prototype: compara pelo JSON
const eqD = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b))
const pend = []
function t(name, fn) {
  n++
  try {
    const r = fn()
    if (r && r.then) pend.push(r.catch(e => { fail++; console.log('FALHOU', name, '-', e.message) }))
  } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) }
}

// Ambiente falso: relogio manual, setInterval contado, aba visivel/oculta, sessao ativa ou nao.
function env() {
  const E = { t: 0, visible: true, active: true, timers: new Map(), nextId: 1, created: 0, calls: 0 }
  E.api = {
    setInterval: (fn, ms) => { const id = E.nextId++; E.timers.set(id, { fn, ms, next: E.t + ms }); E.created++; return id },
    clearInterval: id => { E.timers.delete(id) },
    now: () => E.t,
    isVisible: () => E.visible,
    isActive: () => E.active,
    tick: async () => { E.calls++ },
  }
  E.advance = async ms => {
    const end = E.t + ms
    for (;;) {
      let first = null
      for (const tm of E.timers.values()) if (tm.next <= end && (!first || tm.next < first.next)) first = tm
      if (!first) break
      E.t = first.next; first.next += first.ms
      await first.fn()
    }
    E.t = end
  }
  return E
}

// ── decisao do toast ──
t('primeira leitura da sessao so marca a base (sem toast)', () => {
  eqD(T.inviteCountDecision(null, 2), { toast: false, changed: false }) })
t('0 para 1 e 1 para 3: toast e lista atualizada', () => {
  eqD(T.inviteCountDecision(0, 1), { toast: true, changed: true })
  eqD(T.inviteCountDecision(1, 3), { toast: true, changed: true }) })
t('contagem igual: sem toast repetido e sem atualizar', () => {
  eqD(T.inviteCountDecision(2, 2), { toast: false, changed: false }) })
t('contagem caiu (aceitou, recusou ou expirou): atualiza sem toast', () => {
  eqD(T.inviteCountDecision(2, 1), { toast: false, changed: true }) })
t('valor invalido nao gera toast', () => {
  eqD(T.inviteCountDecision(0, null), { toast: false, changed: false })
  eqD(T.inviteCountDecision(0, NaN), { toast: false, changed: false }) })
t('erro de sessao: 401 e PGRST301/302/303; outros erros nao', () => {
  assert.ok(T.inviteIsAuthError(401, null))
  assert.ok(T.inviteIsAuthError(0, { code: 'PGRST301' }))
  assert.ok(T.inviteIsAuthError(undefined, { code: 'PGRST303' }))
  assert.ok(!T.inviteIsAuthError(500, { code: 'XX000' }))
  assert.ok(!T.inviteIsAuthError(0, null)) })

// ── timer ──
t('intervalo e de 30 s e o minimo entre consultas e 29 s', () => {
  assert.strictEqual(T.INVITE_POLL_MS, 30000)
  assert.ok(T.INVITE_POLL_MIN_GAP_MS >= 29000 && T.INVITE_POLL_MIN_GAP_MS <= T.INVITE_POLL_MS) })
t('consulta a cada 30 s com a aba visivel', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start()
  assert.strictEqual(E.calls, 0, 'start nao consulta: o sino do login ja leu')
  await E.advance(30000); assert.strictEqual(E.calls, 1)
  await E.advance(60000); assert.strictEqual(E.calls, 3) })
t('login repetido: um unico timer ativo', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start(); P.start(); P.start()
  assert.strictEqual(E.timers.size, 1)
  await E.advance(30000); assert.strictEqual(E.calls, 1) })
t('logout limpa o timer e nao consulta mais', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start(); P.stop()
  assert.strictEqual(E.timers.size, 0); assert.ok(!P.isRunning())
  await E.advance(120000); assert.strictEqual(E.calls, 0)
  await P.onVisibility(); assert.strictEqual(E.timers.size, 0, 'visibilidade nao religa depois do logout') })
t('troca de usuario: stop + start deixa um timer so', () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start(); P.stop(); P.start()
  assert.strictEqual(E.timers.size, 1) })
t('aba oculta: pausa o timer e nao chama o banco', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start()
  E.visible = false; await P.onVisibility()
  assert.strictEqual(E.timers.size, 0)
  await E.advance(300000); assert.strictEqual(E.calls, 0)
  await P.run(); assert.strictEqual(E.calls, 0, 'run direto com aba oculta tambem nao chama') })
t('aba oculta desde o login: nao cria timer', () => {
  const E = env(); E.visible = false
  const P = T.makeInvitePoller(E.api); P.start()
  assert.strictEqual(E.timers.size, 0) })
t('volta a aba depois de 29 s ou mais: consulta na hora e religa um timer', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start()
  E.visible = false; await P.onVisibility()
  await E.advance(45000)
  E.visible = true; await P.onVisibility()
  assert.strictEqual(E.calls, 1); assert.strictEqual(E.timers.size, 1) })
t('visibilitychange + focus juntos: uma consulta so', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start(); E.visible = false; await P.onVisibility(); await E.advance(60000)
  E.visible = true
  await Promise.all([P.onVisibility(), P.onVisibility()])
  assert.strictEqual(E.calls, 1)
  assert.strictEqual(E.timers.size, 1) })
t('focus repetido nunca passa de uma consulta a cada 29 s', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start()
  for (let i = 0; i < 120; i++) { await E.advance(1000); await P.onVisibility() }
  assert.ok(E.calls <= Math.ceil(120000 / T.INVITE_POLL_MIN_GAP_MS), 'consultas: ' + E.calls) })
t('sem sessao ativa: nao consulta', async () => {
  const E = env(), P = T.makeInvitePoller(E.api)
  P.start(); E.active = false
  await E.advance(90000); assert.strictEqual(E.calls, 0) })
t('erro na consulta: segue no proximo ciclo', async () => {
  const E = env(); let k = 0
  E.api.tick = async () => { E.calls++; if (++k === 1) throw new Error('rede') }
  const P = T.makeInvitePoller(E.api)
  P.start()
  await E.advance(30000); await E.advance(30000)
  assert.strictEqual(E.calls, 2); assert.ok(P.isRunning()) })

// ── ligacao no app (estatico) ──
const tick = fnBody('_invitePollTick'), start = fnBody('startInvitePoll'), stop = fnBody('stopInvitePoll')
t('um unico poller no app e nenhum outro setInterval para convites', () => {
  assert.strictEqual((html.match(/makeInvitePoller\(\{/g) || []).length, 1)
  assert.strictEqual((html.match(/sb\.rpc\('pending_invites_count'\)/g) || []).length, 1, 'so o refreshNotifBadge chama a RPC') })
t('poller usa visibilityState e so vale para aluno', () => {
  assert.ok(/isVisible: \(\) => document\.visibilityState === 'visible'/.test(html))
  assert.ok(/isActive: \(\) => !!me && profile\?\.role === 'student'/.test(html))
  assert.ok(/profile\?\.role !== 'student'\) \{ stopInvitePoll\(\); return \}/.test(start)) })
t('listeners de visibilidade e focus registrados uma vez', () => {
  assert.ok(/if \(!_invitePollListeners\) \{/.test(start))
  assert.ok(/visibilitychange/.test(start) && /'focus'/.test(start)) })
t('logout, SIGNED_OUT e troca de usuario param o timer', () => {
  assert.ok(/_invitePoller\.stop\(\)/.test(stop))
  assert.ok(/stopInvitePoll\(\)/.test(fnBody('doLogout')), 'doLogout')
  assert.ok(/stopInvitePoll\(\)/.test(fnBody('resetAppState')), 'resetAppState (SIGNED_OUT e boot)')
  assert.ok(/buildSidebar\(\)\n\s*startInvitePoll\(\)/.test(fnBody('boot')), 'boot liga depois do sino') })
t('tick: usa refreshNotifBadge, toast sem nome, lista so na tela Meu Personal, 401 sem sessao para', () => {
  assert.ok(/await refreshNotifBadge\(\)/.test(tick))
  assert.ok(/toast\('Você recebeu um convite de personal', 'info'\)/.test(tick))
  assert.ok(/currentView === 'my-personal'\) _refreshMyPersonalQuiet\(navGen\)/.test(tick))
  assert.ok(/inviteIsAuthError\(r\.status, r\.error\)/.test(tick) && /if \(!session\) stopInvitePoll\(\)/.test(tick)) })
t('atualizacao silenciosa: sem spinner, mantem scroll e espera clique/resposta', () => {
  const rmp = fnBody('renderMyPersonal')
  assert.ok(/if \(!quiet\) body\.innerHTML = '<div class="loading">/.test(rmp))
  assert.ok(/scrollTop = keepScroll\.main/.test(rmp) && /window\.scrollTo\(window\.scrollX, keepScroll\.win\)/.test(rmp))
  assert.ok(/_inviteRespondBusy \|\| !!body\.querySelector\(':active'\)/.test(fnBody('_myPersonalBusy')))
  assert.ok(/_inviteRespondBusy = true/.test(fnBody('respondInvite'))) })

Promise.all(pend).then(() => {
  console.log(`${n - fail}/${n} testes OK`)
  if (fail) process.exit(1)
})
