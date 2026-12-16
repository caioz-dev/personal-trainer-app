// Testes da orientacao no cadastro: textos, e-mail digitado duas vezes e "Corrigir e-mail".
// Somente dados ficticios (example.com). Sem navegador e sem banco.
// Uso, na raiz do repositorio: node tests/cadastro-orientacao.test.js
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
const PURE = block('signup-orient-pure')

function setup() {
  const els = {}
  const el = id => (els[id] ||= { id, value: '', textContent: '', disabled: false, style: {}, focused: false, focus() { this.focused = true } })
  const calls = { signUp: [], msgs: [], tabs: [], finish: [] }
  const ctx = {
    String, Promise,
    document: { getElementById: el },
    setMsg: (t, type) => calls.msgs.push([t, type]),
    switchTab: t => calls.tabs.push(t),
    withSlowFeedback: p => p,
    _emailRedirectTo: () => 'https://exemplo.test/',
    USERNAME_MAX: 40,
    _signupInProgress: false,
    _finishSignup: async (r, d) => { calls.finish.push(d) },
    sb: { auth: { signUp: async a => { calls.signUp.push(a); return { data: {}, error: null } } } },
  }
  vm.createContext(ctx)
  vm.runInContext(PURE + '\nlet _signupDraft = null\n' + fn('fixSignupEmail') + '\n' + fn('doSignup') +
    '\n;this.__api = { signupEmailsMatch, signupDraftOf, fixSignupEmail, doSignup, SIGNUP_EMAIL_MISMATCH_MSG, setDraft: d => { _signupDraft = d } }', ctx)
  return { A: ctx.__api, el, calls }
}

let n = 0, fail = 0
const pending = []
function t(name, f) {
  n++
  try {
    const r = f()
    if (r && r.then) pending.push(r.catch(e => { fail++; console.log('FALHOU', name, '-', e.message) }))
  } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) }
}

// ── textos ──
t('cadastro: aviso sob o e-mail', () => {
  assert.ok(html.includes('Se um personal te convidou, use o MESMO e-mail do convite.'))
  const i = html.indexOf('id="s-email"'), j = html.indexOf('Se um personal te convidou'), k = html.indexOf('id="s-pass"')
  assert.ok(i > 0 && i < j && j < k, 'aviso fora do lugar') })
t('cadastro: campo "Confirme o e-mail" (s-email2) entre e-mail e senha', () => {
  const i = html.indexOf('id="s-email"'), j = html.indexOf('id="s-email2"'), k = html.indexOf('id="s-pass"')
  assert.ok(i < j && j < k)
  assert.ok(html.includes('<label for="s-email2">Confirme o e-mail</label>')) })
t('tela "Confirme seu e-mail": instrucao do convite e botao "Corrigir e-mail"', () => {
  const p = html.indexOf('id="confirm-email-panel"'), end = html.indexOf('id="auth-slow-msg"')
  const panel = html.slice(p, end)
  assert.ok(panel.includes('Depois de confirmar, entre no app, toque no sino (ou em Meu Personal) e em Aceitar o convite.'))
  assert.ok(/<button id="confirm-fix-email-btn" type="button"[^>]*onclick="fixSignupEmail\(\)">Corrigir e-mail<\/button>/.test(panel)) })

// ── e-mails iguais ──
t('signupEmailsMatch: iguais (espacos e maiusculas nao contam); diferentes ou vazios nao', () => {
  const { A } = setup()
  assert.strictEqual(A.signupEmailsMatch('aluno+zz@example.com', ' Aluno+ZZ@example.com '), true)
  assert.strictEqual(A.signupEmailsMatch('aluno@example.com', 'aluno@exemple.com'), false)
  assert.strictEqual(A.signupEmailsMatch('', ''), false)
  assert.strictEqual(A.signupEmailsMatch(null, undefined), false) })

t('e-mails diferentes bloqueiam o envio: signUp nao e chamado, erro em portugues, botao livre', async () => {
  const { A, el, calls } = setup()
  el('s-name').value = 'Aluno Ficticio'; el('s-email').value = 'aluno@example.com'; el('s-email2').value = 'aluno@exemple.com'; el('s-pass').value = 'segredo1'
  el('signup-btn').textContent = 'Criar Conta'
  await A.doSignup({ preventDefault() {} })
  assert.strictEqual(calls.signUp.length, 0)
  assert.deepStrictEqual(calls.msgs.at(-1), [A.SIGNUP_EMAIL_MISMATCH_MSG, undefined])
  assert.ok(/e-mails estão diferentes/.test(A.SIGNUP_EMAIL_MISMATCH_MSG))
  assert.strictEqual(el('signup-btn').disabled, false)
  assert.strictEqual(el('signup-btn').textContent, 'Criar Conta')
  assert.ok(el('s-email2').focused) })

t('confirmacao vazia tambem bloqueia', async () => {
  const { A, el, calls } = setup()
  el('s-email').value = 'aluno@example.com'; el('s-email2').value = ''
  await A.doSignup({ preventDefault() {} })
  assert.strictEqual(calls.signUp.length, 0) })

t('e-mails iguais seguem para o signUp com o e-mail digitado', async () => {
  const { A, el, calls } = setup()
  el('s-name').value = 'Aluno Ficticio'; el('s-email').value = 'aluno+zz@example.com'; el('s-email2').value = 'aluno+zz@example.com'; el('s-pass').value = 'segredo1'
  await A.doSignup({ preventDefault() {} })
  assert.strictEqual(calls.signUp.length, 1)
  assert.strictEqual(calls.signUp[0].email, 'aluno+zz@example.com')
  assert.strictEqual(calls.finish.length, 1) })

// ── Corrigir e-mail ──
t('rascunho nao guarda a senha', () => {
  const { A } = setup()
  const d = A.signupDraftOf({ name: 'Aluno Ficticio', username: 'af', email: 'a@example.com', password: 'segredo1', pass: 'segredo1' })
  assert.deepStrictEqual(Object.keys(d).sort(), ['email', 'name', 'username'])
  assert.ok(!JSON.stringify(d).includes('segredo1')) })

t('"Corrigir e-mail" volta ao cadastro com nome, usuario e os dois e-mails; senha vazia', () => {
  const { A, el, calls } = setup()
  el('s-pass').value = 'restou-algo'
  A.setDraft(A.signupDraftOf({ name: 'Aluno Ficticio', username: 'af', email: 'errado@example.com' }))
  A.fixSignupEmail()
  assert.deepStrictEqual(calls.tabs, ['signup'])
  assert.strictEqual(el('s-name').value, 'Aluno Ficticio')
  assert.strictEqual(el('s-username').value, 'af')
  assert.strictEqual(el('s-email').value, 'errado@example.com')
  assert.strictEqual(el('s-email2').value, 'errado@example.com')
  assert.strictEqual(el('s-pass').value, '')
  assert.ok(el('s-email').focused) })

t('"Corrigir e-mail" sem rascunho so abre o cadastro', () => {
  const { A, el, calls } = setup()
  A.fixSignupEmail()
  assert.deepStrictEqual(calls.tabs, ['signup'])
  assert.strictEqual(el('s-email').value, '') })

// ── privacidade e escape ──
t('codigo novo sem localStorage, sem innerHTML; rascunho so em memoria e limpo no resetAppState', () => {
  const code = (PURE + fn('fixSignupEmail') + fn('doSignup')).replace(/\/\/[^\n]*/g, '')   // sem comentarios
  assert.ok(!/localStorage|sessionStorage|innerHTML/.test(code))
  assert.ok(/_signupDraft = signupDraftOf\(\{ name, username: username \|\| '', email \}\)/.test(html))
  assert.ok(/_signupDraft = null  \/\/ rascunho do "Corrigir e-mail"/.test(fn('resetAppState'))) })
t('botao "Corrigir e-mail" so aparece quando a tela veio do cadastro desse e-mail', () => {
  assert.ok(/confirm-fix-email-btn'\)\.style\.display = _signupDraft\?\.email === email \? '' : 'none'/.test(fn('showConfirmEmailPanel'))) })

Promise.all(pending).then(() => {
  console.log(`${n - fail}/${n} testes OK`)
  process.exit(fail ? 1 : 0)
})
