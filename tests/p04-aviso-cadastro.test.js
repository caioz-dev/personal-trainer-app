// P04: o aviso "novo aluno se cadastrou" vai so ao personal com convite pendente para o e-mail
// do aluno. Checagens estaticas do codigo da edge function (sem Deno, sem banco, sem envio).
// Uso, na raiz do repositorio: node tests/p04-aviso-cadastro.test.js
const fs = require('fs'), path = require('path'), assert = require('assert')
const src = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'notify-new-student', 'index.ts'), 'utf8').replace(/\r\n/g, '\n')
const code = src.replace(/^\s*\/\/.*$/gm, '')   // sem comentarios
const m = code.match(/if \(body\?\.type === 'new_signup'\) \{[\s\S]*?\n    \}\n/)
if (!m) throw new Error('modo new_signup nao achado')
const ns = m[0]

let n = 0, fail = 0
function t(name, f) { n++; try { f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }
const before = (a, b) => { const i = ns.indexOf(a), j = ns.indexOf(b); assert.ok(i >= 0 && j >= 0 && i < j, `${a} antes de ${b}`) }

t('destinatario fixo saiu: o secret SIGNUP_NOTIFY_PERSONAL_EMAIL nao e lido', () => {
  assert.ok(!/SIGNUP_NOTIFY_PERSONAL_EMAIL|SIGNUP_RECIPIENT_ENV/.test(code))
  assert.ok(!/ilike\('email'/.test(ns)) })
t('destinatarios vem da RPC signup_notify_targets do proprio aluno, depois do claim', () => {
  assert.ok(/sb\.rpc\('signup_notify_targets', \{ p_student_id: user\.id \}\)/.test(ns))
  before("sb.rpc('signup_notify_claim'", "sb.rpc('signup_notify_targets'") })
t('ids validados (UUID), no maximo 5, e so perfis com role personal', () => {
  assert.ok(/UUID_RE\.test\(t\)/.test(ns) && /\.slice\(0, 5\)/.test(ns))
  assert.ok(/\.in\('id', ids\)\.eq\('role', 'personal'\)/.test(ns)) })
t('sem convite: nenhum e-mail e nenhum aviso; responde 200 skipped no_invite sem desfazer a marca', () => {
  const blk = ns.slice(ns.indexOf('if (!ids.length) {'), ns.indexOf("return json(200, { ok: true, skipped: 'no_invite' })"))
  assert.ok(blk.length > 0)
  assert.ok(!/sendEmail|notifications|release/.test(blk))
  before('if (!ids.length) {', 'sendEmail(') })
t('mesmo texto do aviso e do e-mail de antes', () => {
  assert.ok(ns.includes("'Novo aluno se cadastrou no app'") && ns.includes("'Novo cadastro no PersonalPro'"))
  assert.ok(ns.includes('Um novo aluno se cadastrou no PersonalPro: ${displayName} (${me.email})'))
  assert.ok(ns.includes("tipo:        'novo_cadastro'")) })
t('cada personal recebe o seu (personal_id do destinatario) e a marca so e desfeita se nenhum envio deu certo', () => {
  assert.ok(/personal_id: recipient\.id,/.test(ns))
  assert.ok(/if \(!emailId\) continue/.test(ns) && /if \(!sent\) \{ await release\(\); return json\(502/.test(ns))
  assert.ok(/if \(tErr\) \{[^\n]*await release\(\); return json\(500/.test(ns)) })
t('continua exigindo e-mail confirmado e perfil de aluno antes de tudo', () => {
  before('if (!user.email_confirmed_at)', "sb.rpc('signup_notify_claim'")
  before("me.role !== 'student'", "sb.rpc('signup_notify_claim'") })

console.log(fail ? `${n - fail}/${n} testes OK, ${fail} FALHARAM` : `${n}/${n} testes OK`)
process.exit(fail ? 1 : 0)
