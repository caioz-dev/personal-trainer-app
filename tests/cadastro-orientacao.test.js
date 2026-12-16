// Testes da orientacao no cadastro: aviso do e-mail do convite e instrucao na tela
// "Confirme seu e-mail". Sem navegador e sem banco.
// Uso, na raiz do repositorio: node tests/cadastro-orientacao.test.js
const fs = require('fs'), path = require('path'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')

let n = 0, fail = 0
function t(name, f) { n++; try { f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

t('cadastro: aviso sob o e-mail, ligado ao campo por aria-describedby', () => {
  assert.ok(html.includes('<div id="s-email-hint" style="font-size:.78rem;color:var(--text-muted);line-height:1.5;margin-top:.35rem">Se um personal te convidou, use o MESMO e-mail do convite.</div>'))
  assert.ok(/<input id="s-email" type="email"[^>]*aria-describedby="s-email-hint">/.test(html))
  const i = html.indexOf('id="s-email"'), j = html.indexOf('id="s-email-hint"'), k = html.indexOf('id="s-pass"')
  assert.ok(i > 0 && i < j && j < k, 'aviso fora do lugar') })

t('tela "Confirme seu e-mail": instrucao do convite dentro do painel', () => {
  const p = html.indexOf('id="confirm-email-panel"'), end = html.indexOf('id="auth-slow-msg"')
  assert.ok(html.slice(p, end).includes('Depois de confirmar, entre no app, toque no sino (ou em Meu Personal) e em Aceitar o convite.')) })

t('sem "Confirme o e-mail", sem "Corrigir e-mail" e sem rascunho em memoria', () => {
  for (const s of ['s-email2', '<label for="s-email2">', 'Corrigir e-mail', 'confirm-fix-email-btn', 'fixSignupEmail', '_signupDraft', 'signupEmailsMatch', 'signup-orient-pure'])
    assert.ok(!html.includes(s), s) })

t('cadastro envia o e-mail uma vez so (um campo s-email lido no doSignup)', () => {
  const m = html.match(/async function doSignup\(e\) \{[\s\S]*?\n\}/)
  assert.ok(m)
  assert.strictEqual((m[0].match(/getElementById\('s-email'\)/g) || []).length, 1)
  assert.strictEqual((html.match(/<input id="s-email"/g) || []).length, 1) })

console.log(`${n - fail}/${n} testes OK`)
process.exit(fail ? 1 : 0)
