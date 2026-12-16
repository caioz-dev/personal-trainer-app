// LGPD L-A: o cadastro nao envia idade, altura nem peso ao Auth; o modal "Complete seu perfil"
// continua gravando os 3 em student_profiles. So le o index.html (sem banco, sem dado real).
// Uso, na raiz do repositorio: node tests/lgpd.test.js
const fs = require('fs'), path = require('path'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
const code = html.replace(/^\s*\/\/.*$/gm, '')
let n = 0, fail = 0
function t(name, fn) { n++; try { fn() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }
const fn = name => { const m = code.match(new RegExp(`async function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`)); if (!m) throw new Error('nao achado: ' + name); return m[0] }

t('formulario de cadastro sem idade, altura e peso', () => {
  assert.ok(!/id="s-(age|height|weight)"/.test(html)) })
t('signUp envia so name e username em options.data', () => {
  const s = fn('doSignup')
  const m = s.match(/data:\s*\{([^}]*)\}/)
  assert.ok(m, 'options.data nao achado')
  assert.deepStrictEqual(m[1].split(',').map(x => x.trim()).filter(Boolean), ['name', 'username'])
  assert.ok(!/\bage\b|height|weight|readBodyData/.test(s)) })
t('caminho sem confirmacao cria ficha vazia', () => {
  const s = fn('_finishSignup')
  assert.ok(/from\('student_profiles'\)\.insert\(\{\s*student_id: userId, updated_at/.test(s))
  assert.ok(!/\bage\b|height_cm|weight_kg|\bbody\./.test(s)) })
t('modal "Complete seu perfil" grava data de nascimento (e a idade calculada), altura e peso em student_profiles', () => {
  const s = fn('saveBodyDataModal')
  assert.ok(/from\('student_profiles'\)\.upsert\(/.test(s))
  for (const k of ['birth_date: body.birth', 'age: idadeDe(body.birth, hoje)', 'height_cm: body.height', 'weight_kg: body.weight']) assert.ok(s.includes(k), k) })
t('app nao le o metadado do Auth', () => {
  assert.ok(!/user_metadata|raw_user_meta_data/.test(code)) })

console.log(fail ? `${n - fail}/${n} testes OK, ${fail} FALHARAM` : `${n}/${n} testes OK`)
process.exit(fail ? 1 : 0)
