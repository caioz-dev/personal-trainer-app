// Testes dos toasts: "×", arrastar para fechar, tempos automaticos, pausa ao tocar,
// limite de 3, "Limpar todas" e mensagem so como textContent.
// DOM e relogio falsos (sem navegador). Somente textos ficticios.
// Uso, na raiz do repositorio: node tests/toasts.test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
const m = html.match(/\/\/ @@toast:begin\n([\s\S]*?)\/\/ @@toast:end/)
if (!m) throw new Error('bloco @@toast nao achado')
const SRC = m[1]

// ── DOM falso minimo ──
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.style = {}
    this.attrs = {}; this._text = ''; this._html = ''; this._ls = {}; this.className = ''
    const self = this
    this.classList = { contains: c => self.className.split(/\s+/).includes(c) }
    this.style.setProperty = (k, v) => { self.style[k] = v }
  }
  get firstChild() { return this.children[0] || null }
  get offsetHeight() { return this.children.length * 50 }
  set textContent(v) { this._text = String(v); this.children = [] }
  get textContent() { return this._text + this.children.map(c => c.textContent).join('') }
  set innerHTML(v) { this._html = String(v); this.children = [] }
  get innerHTML() { return this._html }
  setAttribute(k, v) { this.attrs[k] = String(v) }
  getAttribute(k) { return this.attrs[k] ?? null }
  appendChild(c) { c.remove(); c.parentNode = this; this.children.push(c); return c }
  insertBefore(c, ref) { c.remove(); c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; i < 0 ? this.children.push(c) : this.children.splice(i, 0, c); return c }
  remove() { if (this.parentNode) { const p = this.parentNode; p.children = p.children.filter(x => x !== this); this.parentNode = null } }
  querySelector(sel) { const cls = sel.replace(/^\./, ''); for (const c of this.children) { if (c.classList.contains(cls)) return c; const r = c.querySelector(sel); if (r) return r } return null }
  closest(sel) { let e = this; const tag = sel.toUpperCase(); while (e) { if (e.tagName === tag) return e; e = e.parentNode } return null }
  addEventListener(t, f) { (this._ls[t] ||= []).push(f) }
  dispatch(t, ev = {}) { const e = { target: this, pointerId: 1, pointerType: 'touch', clientX: 0, ...ev }; (this._ls[t] || []).forEach(f => f(e)) }
  setPointerCapture() {}
  click() { if (this.onclick) this.onclick() }
}

function setup() {
  let now = 0, seq = 0
  const timers = new Map()
  const clock = {
    setTimeout: (f, ms) => { const id = ++seq; timers.set(id, { f, at: now + ms }); return id },
    clearTimeout: id => { timers.delete(id) },
    advance(ms) {
      const end = now + ms
      for (;;) {
        let next = null
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t]
        if (!next) break
        timers.delete(next[0]); now = next[1].at; next[1].f()
      }
      now = end
    },
  }
  const wrap = new El('div'); wrap.id = 'toasts'
  const root = new El('html')
  const document = {
    getElementById: id => (id === 'toasts' ? wrap : null),
    createElement: tag => new El(tag),
    documentElement: root,
  }
  const ctx = {
    document, Array, Number, String, Math,
    Date: { now: () => now },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
    icon: () => '<svg></svg>',
  }
  const T = vm.runInNewContext(SRC + ';({ toast, closeToast, toastAutoMs, TOAST_MAX, TOAST_SWIPE_PX })', ctx)
  const live = () => wrap.children.filter(c => c.classList.contains('toast') && !c._closed)
  const btn = (el, cls) => el.children.find(c => c.classList.contains(cls))
  return { T, wrap, clock, live, btn, root }
}

let n = 0, fail = 0
function t(name, f) { n++; try { f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

t('todo toast tem botao "×" com aria-label "Fechar" e type button', () => {
  const { T, btn } = setup()
  for (const [type, opts] of [['info', {}], ['success', { actionLabel: 'Desfazer', onAction() {} }], ['error', { actionLabel: 'Tentar novamente', onAction() {} }]]) {
    const el = T.toast('Mensagem ficticia', type, opts)
    const x = btn(el, 'toast-close')
    assert.ok(x, 'sem ×')
    assert.strictEqual(x.tagName, 'BUTTON')
    assert.strictEqual(x.type, 'button')
    assert.strictEqual(x.getAttribute('aria-label'), 'Fechar')
    assert.strictEqual(x.textContent, '×')
  } })

t('fecha ao clicar no ×', () => {
  const { T, clock, live, btn, wrap } = setup()
  const el = T.toast('Treino ficticio salvo', 'success')
  btn(el, 'toast-close').click()
  assert.strictEqual(live().length, 0)
  clock.advance(300)
  assert.ok(!wrap.children.includes(el)) })

t('clicar na acao fecha o toast e chama onAction uma vez', () => {
  const { T, live, btn } = setup()
  let calls = 0
  const el = T.toast('Exercicio ficticio tirado', 'success', { actionLabel: 'Desfazer', onAction: () => calls++ })
  btn(el, 'toast-action').click()
  assert.strictEqual(calls, 1)
  assert.strictEqual(live().length, 0) })

t('fecha ao arrastar para o lado (>= 60 px), para a direita e para a esquerda', () => {
  const { T, live, clock, wrap } = setup()
  assert.strictEqual(T.TOAST_SWIPE_PX, 60)
  const a = T.toast('A ficticio'), b = T.toast('B ficticio')
  a.dispatch('pointerdown', { clientX: 100 }); a.dispatch('pointermove', { clientX: 130 })
  assert.strictEqual(a.style.transform, 'translateX(30px)')   // acompanha o dedo
  a.dispatch('pointermove', { clientX: 165 }); a.dispatch('pointerup', { clientX: 165 })
  assert.ok(a._closed)
  assert.strictEqual(a.style.transform, 'translateX(110%)')
  b.dispatch('pointerdown', { clientX: 200 }); b.dispatch('pointermove', { clientX: 130 }); b.dispatch('pointerup', { clientX: 130 })
  assert.ok(b._closed)
  assert.strictEqual(b.style.transform, 'translateX(-110%)')
  clock.advance(300)
  assert.strictEqual(live().length, 0)
  assert.strictEqual(wrap.children.length, 0) })

t('arrasto curto (< 60 px) volta ao lugar e nao fecha', () => {
  const { T } = setup()
  const a = T.toast('Curto ficticio')
  a.dispatch('pointerdown', { clientX: 100 }); a.dispatch('pointermove', { clientX: 150 }); a.dispatch('pointerup', { clientX: 150 })
  assert.ok(!a._closed)
  assert.strictEqual(a.style.transform, '') })

t('pointerdown em botao nao inicia arrasto', () => {
  const { T, btn } = setup()
  const a = T.toast('Botao ficticio')
  const x = btn(a, 'toast-close')
  a.dispatch('pointerdown', { clientX: 100, target: x }); a.dispatch('pointermove', { clientX: 200 }); a.dispatch('pointerup', { clientX: 200 })
  assert.ok(!a._closed)
  assert.ok(a.style.transform === undefined || a.style.transform === '') })

t('tempos automaticos: padrao 4000, Desfazer 8000, erro Tentar novamente 20000, Entendi 15000, autoCloseMs vence', () => {
  const { T } = setup()
  const f = () => {}
  assert.strictEqual(T.toastAutoMs('info', {}), 4000)
  assert.strictEqual(T.toastAutoMs('success', { actionLabel: 'Desfazer', onAction: f }), 8000)
  assert.strictEqual(T.toastAutoMs('error', { actionLabel: 'Desfazer (apagar a rotina)', onAction: f }), 8000)
  assert.strictEqual(T.toastAutoMs('error', { actionLabel: 'Tentar novamente', onAction: f }), 20000)
  assert.strictEqual(T.toastAutoMs('error', { actionLabel: 'Tentar agora', onAction: f }), 20000)
  assert.strictEqual(T.toastAutoMs('info', { actionLabel: 'Entendi', onAction: f }), 15000)
  assert.strictEqual(T.toastAutoMs('error', { actionLabel: 'Tentar novamente', autoCloseMs: 30000 }), 30000)
  assert.strictEqual(T.toastAutoMs('info', { autoCloseMs: 'x' }), 4000) })

t('cada tempo automatico fecha no momento certo (inclusive toast com acao)', () => {
  for (const [type, opts, ms] of [
    ['info', {}, 4000],
    ['success', { actionLabel: 'Desfazer', onAction() {} }, 8000],
    ['error', { actionLabel: 'Tentar novamente', onAction() {} }, 20000],
    ['info', { actionLabel: 'Entendi', onAction() {} }, 15000],
    ['error', { actionLabel: 'Tentar novamente', onAction() {}, autoCloseMs: 30000 }, 30000],
  ]) {
    const { T, clock, wrap } = setup()
    const el = T.toast('Tempo ficticio', type, opts)
    clock.advance(ms - 1)
    assert.ok(!el._closed, `fechou antes de ${ms}`)
    clock.advance(1)
    assert.ok(el._closed, `nao fechou em ${ms}`)
    clock.advance(300)
    assert.ok(!wrap.children.includes(el))
  } })

t('pausa enquanto o dedo esta no toast e retoma com o tempo que faltava', () => {
  const { T, clock } = setup()
  const el = T.toast('Pausa ficticia')         // 4000
  clock.advance(3000)
  el.dispatch('pointerdown', { clientX: 10 })
  clock.advance(10000)
  assert.ok(!el._closed, 'fechou com o dedo em cima')
  el.dispatch('pointerup', { clientX: 10 })
  clock.advance(999)
  assert.ok(!el._closed)
  clock.advance(1)
  assert.ok(el._closed) })

t('pausa com o mouse em cima e retoma ao sair', () => {
  const { T, clock } = setup()
  const el = T.toast('Mouse ficticio')
  clock.advance(1000)
  el.dispatch('pointerenter', { pointerType: 'mouse' })
  clock.advance(60000)
  assert.ok(!el._closed)
  el.dispatch('pointerleave', { pointerType: 'mouse' })
  clock.advance(2999); assert.ok(!el._closed)
  clock.advance(1); assert.ok(el._closed) })

t('limite de 3 visiveis: o mais antigo sai', () => {
  const { T, live } = setup()
  assert.strictEqual(T.TOAST_MAX, 3)
  const a = T.toast('1'), b = T.toast('2'), c = T.toast('3'), d = T.toast('4')
  assert.ok(a._closed)
  assert.deepStrictEqual(live(), [b, c, d]) })

t('"Limpar todas": aparece com 2 ou mais, fecha todos e some', () => {
  const { T, wrap, live, clock } = setup()
  T.toast('1')
  assert.strictEqual(wrap.querySelector('.toast-clear-all'), null)
  T.toast('2')
  const clr = wrap.querySelector('.toast-clear-all')
  assert.ok(clr)
  assert.strictEqual(clr.textContent, 'Limpar todas')
  assert.strictEqual(clr.type, 'button')
  assert.strictEqual(wrap.firstChild, clr)
  T.toast('3')
  clr.click()
  assert.strictEqual(live().length, 0)
  assert.strictEqual(wrap.querySelector('.toast-clear-all'), null)
  clock.advance(300)
  assert.strictEqual(wrap.children.length, 0) })

t('"Limpar todas" some quando volta a ficar 1', () => {
  const { T, wrap, btn } = setup()
  const a = T.toast('1'); T.toast('2')
  btn(a, 'toast-close').click()
  assert.strictEqual(wrap.querySelector('.toast-clear-all'), null) })

t('altura da pilha em --toast-stack-h e zerada sem toasts', () => {
  const { T, root, btn } = setup()
  const a = T.toast('1')
  assert.notStrictEqual(root.style['--toast-stack-h'], '0px')
  btn(a, 'toast-close').click()
  assert.strictEqual(root.style['--toast-stack-h'], '0px') })

t('mensagem continua textContent (sem innerHTML com o texto)', () => {
  const { T, btn } = setup()
  const evil = '<img src=x onerror=alert(1)> Aluno Ficticio'
  const el = T.toast(evil, 'error', { actionLabel: '<b>x</b>', onAction() {} })
  const msg = btn(el, 'toast-msg')
  assert.strictEqual(msg.textContent, evil)
  assert.strictEqual(msg.innerHTML, '')
  assert.ok(!el.innerHTML.includes('img'))
  assert.strictEqual(btn(el, 'toast-action').textContent, '<b>x</b>')
  assert.ok(/msgEl\.textContent = msg/.test(SRC))
  assert.ok(!/innerHTML\s*=\s*[^\n]*msg/.test(SRC)) })

t('sem return antecipado por actionLabel e toast devolve o elemento', () => {
  assert.ok(!/if \(opts\.actionLabel\) return/.test(SRC))
  const { T } = setup()
  assert.ok(T.toast('x', 'error', { actionLabel: 'Tentar novamente', onAction() {} })) })

t('container com role="status" e aria-live="polite"', () => {
  assert.ok(/<div class="toast-wrap" id="toasts" role="status" aria-live="polite"><\/div>/.test(html)) })

t('pilha nao captura toque nos vaos; espaco extra so no Registro ao vivo', () => {
  assert.ok(/\.toast-wrap \{[^}]*pointer-events: none;/.test(html))
  assert.ok(/\.toast-wrap > \* \{ pointer-events: auto; \}/.test(html))
  assert.ok(/#live-execution-overlay \.execution-panel \{ padding-bottom: calc\(2rem \+ var\(--toast-stack-h, 0px\)\); \}/.test(html)) })

t('erros sem outro caminho (avaliacao, conferir e salvar treino) usam 30000', () => {
  for (const s of ['Não foi possível salvar sua avaliação.', 'Não foi possível conferir os dados do seu treino.', 'Não foi possível salvar os dados do seu treino.']) {
    const i = html.indexOf(s); assert.ok(i > 0, s)
    assert.ok(/autoCloseMs: 30000/.test(html.slice(i, i + 250)), s)
  } })

console.log(`${n - fail}/${n} testes OK`)
process.exit(fail ? 1 : 0)
