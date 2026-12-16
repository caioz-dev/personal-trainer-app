// Testes do botao "mostrar/ocultar senha": so muda o type, aria-label/aria-pressed, volta a
// ocultar no envio, com a pagina oculta e ~10 s fora do campo, e nenhum codigo novo le a senha.
// DOM e relogio falsos. Senhas ficticias. Uso, na raiz: node tests/senha-olho.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
const m = html.match(/\/\/ @@pw-toggle:begin\n([\s\S]*?)\/\/ @@pw-toggle:end/)
if (!m) throw new Error('bloco @@pw-toggle nao achado')
const SRC = m[1]
const CODE = SRC.replace(/\/\/[^\n]*/g, '')   // sem comentarios
function fn(name) {
  const r = html.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))
  if (!r) throw new Error('funcao nao achada: ' + name)
  return r[0]
}

function setup() {
  let now = 0, seq = 0
  const timers = new Map()
  const advance = ms => { const end = now + ms; for (;;) { let nx = null; for (const [id, t] of timers) if (t.at <= end && (!nx || t.at < nx[1].at)) nx = [id, t]; if (!nx) break; timers.delete(nx[0]); now = nx[1].at; nx[1].f() } now = end }
  const ls = {}
  const on = (o) => { o._ls = {}; o.addEventListener = (t, f, cap) => (o._ls[t] ||= []).push(f); o.fire = (t, e = {}) => (o._ls[t] || []).forEach(f => f(e)); return o }
  const mkAttrs = o => { o.attrs = {}; o.setAttribute = (k, v) => { o.attrs[k] = String(v) }; o.getAttribute = k => o.attrs[k] ?? null; return o }
  const inputs = {}, btns = [], wraps = []
  for (const id of ['l-pass', 's-pass']) {
    const input = mkAttrs({ id, type: 'password', _v: 'segredo-' + id, reads: 0 })
    Object.defineProperty(input, 'value', { get() { this.reads++; return this._v }, set(v) { this._v = v } })
    input.setAttribute('autocomplete', id === 'l-pass' ? 'current-password' : 'new-password')
    const ic = { dataset: { icon: 'eye' }, innerHTML: '' }
    const wrap = on({ cls: 'pw-wrap', _pwBlurTimer: null })
    const btn = mkAttrs({ dataset: { pwFor: id }, title: '', querySelector: () => ic, closest: () => wrap, ic })
    btn.setAttribute('aria-pressed', 'false'); btn.setAttribute('aria-label', 'Mostrar senha')
    wrap.querySelector = () => btn
    inputs[id] = input; btns.push(btn); wraps.push(wrap)
  }
  const document = on({
    hidden: false,
    getElementById: id => inputs[id] || null,
    querySelectorAll: sel => (sel === '.pw-toggle' ? btns : sel === '.pw-wrap' ? wraps : []),
  })
  const ctx = {
    document, String,
    setTimeout: (f, ms) => { const id = ++seq; timers.set(id, { f, at: now + ms }); return id },
    clearTimeout: id => timers.delete(id),
    icon: n => `<svg data-n="${n}"></svg>`,
  }
  vm.createContext(ctx)
  vm.runInContext(SRC + ';this.__api = { pwToggle, pwHideAll, pwSetVisible, _pwInitWatchers, PW_HIDE_AFTER_BLUR_MS }', ctx)
  const A = ctx.__api
  A._pwInitWatchers()
  return { A, inputs, btns, wraps, document, advance }
}

let n = 0, fail = 0
function t(name, f) { n++; try { f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

t('alternar muda so o type (valor e autocomplete intactos, valor nao e lido)', () => {
  const { A, inputs, btns } = setup()
  const i = inputs['s-pass'], b = btns[1]
  A.pwToggle(b)
  assert.strictEqual(i.type, 'text')
  assert.strictEqual(i._v, 'segredo-s-pass')
  assert.strictEqual(i.getAttribute('autocomplete'), 'new-password')
  A.pwToggle(b)
  assert.strictEqual(i.type, 'password')
  assert.strictEqual(i.reads, 0, 'o codigo leu input.value')
  assert.strictEqual(inputs['l-pass'].type, 'password', 'mexeu no outro campo') })

t('aria-label, aria-pressed, title e icone mudam junto', () => {
  const { A, btns } = setup()
  const b = btns[0]
  A.pwToggle(b)
  assert.strictEqual(b.getAttribute('aria-pressed'), 'true')
  assert.strictEqual(b.getAttribute('aria-label'), 'Ocultar senha')
  assert.strictEqual(b.title, 'Ocultar senha')
  assert.strictEqual(b.ic.dataset.icon, 'eye-off')
  A.pwToggle(b)
  assert.strictEqual(b.getAttribute('aria-pressed'), 'false')
  assert.strictEqual(b.getAttribute('aria-label'), 'Mostrar senha')
  assert.strictEqual(b.ic.dataset.icon, 'eye') })

t('volta a "password" no submit (listener em captura, antes do onsubmit)', () => {
  const { A, inputs, btns, document } = setup()
  A.pwToggle(btns[0]); A.pwToggle(btns[1])
  document.fire('submit', {})
  assert.strictEqual(inputs['l-pass'].type, 'password')
  assert.strictEqual(inputs['s-pass'].type, 'password')
  assert.strictEqual(btns[0].getAttribute('aria-pressed'), 'false')
  assert.ok(/document\.addEventListener\('submit', pwHideAll, true\)/.test(SRC)) })

t('volta a "password" quando a pagina fica oculta; visivel nao mexe', () => {
  const { A, inputs, btns, document } = setup()
  A.pwToggle(btns[0])
  document.hidden = false; document.fire('visibilitychange')
  assert.strictEqual(inputs['l-pass'].type, 'text')
  document.hidden = true; document.fire('visibilitychange')
  assert.strictEqual(inputs['l-pass'].type, 'password') })

t('fora do campo por 10 s oculta; voltar antes cancela', () => {
  const { A, inputs, btns, wraps, advance } = setup()
  assert.strictEqual(A.PW_HIDE_AFTER_BLUR_MS, 10000)
  A.pwToggle(btns[0])
  wraps[0].fire('focusout'); advance(9000)
  wraps[0].fire('focusin'); advance(5000)
  assert.strictEqual(inputs['l-pass'].type, 'text', 'ocultou mesmo com o foco de volta')
  wraps[0].fire('focusout'); advance(9999)
  assert.strictEqual(inputs['l-pass'].type, 'text')
  advance(1)
  assert.strictEqual(inputs['l-pass'].type, 'password') })

t('nenhum codigo novo le a senha, loga ou guarda', () => {
  assert.ok(!/\.value\b/.test(CODE), 'le .value')
  assert.ok(!/localStorage|sessionStorage|console\.|indexedDB|document\.cookie/.test(CODE))
  assert.ok(!/fetch\(|sb\./.test(CODE)) })

t('HTML: 4 campos de senha com botao type=button, aria-label/aria-pressed e autocomplete', () => {
  for (const [id, ac] of [['l-pass', 'current-password'], ['s-pass', 'new-password'], ['rp-pass', 'new-password'], ['rp-confirm', 'new-password']]) {
    const re = new RegExp(`<div class="pw-wrap"><input id="${id}" type="password"[^>]*autocomplete="${ac}"[^>]*><button type="button" class="pw-toggle" data-pw-for="${id}" aria-controls="${id}" aria-label="Mostrar senha" aria-pressed="false" onclick="pwToggle\\(this\\)"><span data-icon="eye"></span></button></div>`)
    assert.ok(re.test(html), id)
  }
  assert.strictEqual((html.match(/<input[^>]*type="password"/g) || []).length, 4, 'campo de senha sem olho') })

t('trocar de tela oculta: switchTab, esqueci a senha, confirme seu e-mail, nova senha, tela de login', () => {
  for (const f of ['switchTab', 'showForgotPassword', 'hideForgotPassword', 'showConfirmEmailPanel', 'showResetPasswordForm', 'showAuthSection'])
    assert.ok(/pwHideAll\(\)/.test(fn(f)), f) })

t('_clearPasswordFields oculta antes de limpar (senha a mostra tambem e limpa)', () => {
  const f = fn('_clearPasswordFields')
  assert.ok(f.indexOf('pwHideAll()') > 0 && f.indexOf('pwHideAll()') < f.indexOf("querySelectorAll('input[type=\"password\"]')")) })

t('tema: cores do olho so por variaveis (claro e escuro)', () => {
  const css = html.match(/\.pw-toggle \{[^}]*\}/)[0]
  assert.ok(/color: var\(--text-muted\)/.test(css))
  assert.ok(!/#[0-9a-f]{3,6}|rgba?\(/i.test(css)) })

console.log(`${n - fail}/${n} testes OK`)
process.exit(fail ? 1 : 0)
