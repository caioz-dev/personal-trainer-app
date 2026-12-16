// Data de nascimento no lugar da idade e aniversarios no sino do personal. Funcoes puras do bloco
// @@nascimento-pure rodam num contexto vm (sem navegador e sem banco) e o resto e conferido no
// texto do index.html. Somente datas e nomes ficticios.
// Uso, na raiz do repositorio: node tests/nascimento.test.js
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
const fn = name => grab(new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`), name)
const src = [
  grab(/function escHtml\(s\) \{[\s\S]*?\n\}/, 'escHtml'),
  block('nascimento-pure'),
  `;({ NASC_IDADE_MIN, NASC_IDADE_MAX, hojeLocalISO, idadeDe, validarNascimento, idadeEfetiva, nascLimites,
     nascDiaMes, nascHint, validateBodyData, isBodyDataMissing, birthPromptDue, birthPromptDecision,
     bdayBadgeCount, bdayQuando, bdayPanelHTML })`,
].join('\n')
const T = vm.runInNewContext(src, { Date, Number, String, Array, Math, JSON, Object })

let n = 0, fail = 0
function t(name, f) { n++; try { f() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

const HOJE = '2026-12-16'

// ── idade ──
t('idade antes, no dia e depois do aniversario', () => {
  assert.strictEqual(T.idadeDe('1990-12-17', HOJE), 35)
  assert.strictEqual(T.idadeDe('1990-12-16', HOJE), 36)
  assert.strictEqual(T.idadeDe('1990-12-15', HOJE), 36)
  assert.strictEqual(T.idadeDe('1990-01-01', HOJE), 36)
})
t('29/02: em ano comum completa ano em 01/03; em ano bissexto em 29/02', () => {
  assert.strictEqual(T.idadeDe('2000-02-29', '2027-02-28'), 26)
  assert.strictEqual(T.idadeDe('2000-02-29', '2027-03-01'), 27)
  assert.strictEqual(T.idadeDe('2000-02-29', '2028-02-29'), 28)
})
t('data invalida devolve null', () => {
  for (const v of ['', null, '1990-02-30', '1990-13-01', '16/12/1990', '1990-1-1', 'abc']) assert.strictEqual(T.idadeDe(v, HOJE), null, String(v))
})
t('hojeLocalISO usa a data local (23h30 em Sao Paulo ainda e hoje)', () => {
  assert.strictEqual(T.hojeLocalISO(new Date('2026-12-17T02:30:00Z')), '2026-12-16')
  assert.strictEqual(T.hojeLocalISO(new Date(2026, 0, 5, 10)), '2026-01-05')
})

// ── validacao ──
t('validacao: vazio, invalida, futuro, 9 anos, 101 anos recusados', () => {
  assert.match(T.validarNascimento('', HOJE), /Informe sua data de nascimento/)
  assert.match(T.validarNascimento('1990-02-30', HOJE), /inválida/)
  assert.match(T.validarNascimento('2026-12-17', HOJE), /futuro/)
  assert.match(T.validarNascimento('2016-12-17', HOJE), /entre 10 e 100 anos/)   // 9 anos (faz 10 amanha)
  assert.match(T.validarNascimento('1925-12-16', HOJE), /entre 10 e 100 anos/)   // 101 hoje
})
t('validacao: 10 anos hoje e 100 anos (ate a vespera dos 101) aceitos', () => {
  assert.strictEqual(T.validarNascimento('2016-12-16', HOJE), null)
  assert.strictEqual(T.validarNascimento('1925-12-17', HOJE), null)
  assert.strictEqual(T.validarNascimento('1990-06-10', HOJE), null)
})
t('limites do input date batem com a validacao', () => {
  const l = T.nascLimites(HOJE)
  assert.deepStrictEqual({ ...l }, { min: '1925-12-17', max: '2016-12-16' })
  assert.strictEqual(T.validarNascimento(l.min, HOJE), null)
  assert.strictEqual(T.validarNascimento(l.max, HOJE), null)
  const l2 = T.nascLimites('2028-02-29')
  assert.strictEqual(l2.max, '2018-02-28')
  assert.strictEqual(l2.min, '1927-03-01')
  assert.strictEqual(T.validarNascimento(l2.min, '2028-02-29'), null)
  assert.strictEqual(T.validarNascimento(l2.max, '2028-02-29'), null)
})
t('validateBodyData exige data valida, altura e peso', () => {
  assert.match(T.validateBodyData({ birth: '', height: 170, weight: 70 }, HOJE), /data de nascimento/)
  assert.match(T.validateBodyData({ birth: '1990-01-01', height: NaN, weight: 70 }, HOJE), /altura/)
  assert.match(T.validateBodyData({ birth: '1990-01-01', height: 170, weight: 0 }, HOJE), /peso/)
  assert.strictEqual(T.validateBodyData({ birth: '1990-01-01', height: 170, weight: 70 }, HOJE), null)
})

// ── idade efetiva ──
t('idade efetiva: data quando existe, senao idade antiga, senao null', () => {
  assert.strictEqual(T.idadeEfetiva({ birth_date: '1990-12-16', age: 30 }, HOJE), 36)
  assert.strictEqual(T.idadeEfetiva({ birth_date: null, age: 30 }, HOJE), 30)
  assert.strictEqual(T.idadeEfetiva({ birth_date: null, age: null }, HOJE), null)
  assert.strictEqual(T.idadeEfetiva(null, HOJE), null)
  assert.strictEqual(T.idadeEfetiva({ birth_date: 'lixo', age: 41 }, HOJE), 41)
})
t('texto ao lado do campo no Meu Perfil', () => {
  assert.strictEqual(T.nascHint('1990-12-16', HOJE, 30), 'Idade: 36 anos')
  assert.match(T.nascHint('', HOJE, 30), /informado 30 anos/)
  assert.strictEqual(T.nascHint('', HOJE, null), '')
  assert.strictEqual(T.nascHint('2030-01-01', HOJE, null), '')
  assert.strictEqual(T.nascDiaMes('1990-03-07'), '07/03')
})
t('ficha incompleta: sem data e sem idade, altura ou peso', () => {
  assert.strictEqual(T.isBodyDataMissing({ birth_date: null, age: null, height_cm: 170, weight_kg: 70 }), true)
  assert.strictEqual(T.isBodyDataMissing({ birth_date: null, age: 30, height_cm: 170, weight_kg: 70 }), false)
  assert.strictEqual(T.isBodyDataMissing({ birth_date: '1990-01-01', age: null, height_cm: 170, weight_kg: 70 }), false)
  assert.strictEqual(T.isBodyDataMissing({ birth_date: '1990-01-01', age: 36, height_cm: null, weight_kg: 70 }), true)
  assert.strictEqual(T.isBodyDataMissing(null), true)
})

// ── pop-up da data ──
const antigo = { birth_date: null, age: 30, height_cm: 175, weight_kg: 75 }
const ctx = (o = {}) => ({ role: 'student', sp: antigo, lastLater: null, hoje: HOJE, inviteCount: 0,
  bodyModalOpen: false, bodyPending: false, otherModalOpen: false, workInProgress: false, ...o })
t('aluno antigo sem data ve o pop-up', () => assert.strictEqual(T.birthPromptDecision(ctx()), 'open'))
t('"Depois" some no mesmo dia e volta no dia seguinte', () => {
  assert.strictEqual(T.birthPromptDecision(ctx({ lastLater: HOJE })), 'skip')
  assert.strictEqual(T.birthPromptDecision(ctx({ lastLater: '2026-12-15' })), 'open')
  assert.strictEqual(T.birthPromptDue(HOJE, '2026-12-17'), true)
  assert.strictEqual(T.birthPromptDue(null, HOJE), true)
})
t('data salva: pop-up nunca mais', () => {
  assert.strictEqual(T.birthPromptDecision(ctx({ sp: { ...antigo, birth_date: '1990-12-16' } })), 'skip')
})
t('personal nunca ve', () => {
  assert.strictEqual(T.birthPromptDecision(ctx({ role: 'personal' })), 'skip')
  assert.strictEqual(T.birthPromptDecision(ctx({ role: undefined })), 'skip')
})
t('nao abre com treino ou outro modal em andamento', () => {
  assert.strictEqual(T.birthPromptDecision(ctx({ workInProgress: true })), 'skip')
  assert.strictEqual(T.birthPromptDecision(ctx({ otherModalOpen: true })), 'skip')
})
t('um por vez: nao abre junto com "Complete seu perfil" (ficha vazia ja pede a data)', () => {
  assert.strictEqual(T.birthPromptDecision(ctx({ bodyModalOpen: true })), 'skip')
  assert.strictEqual(T.birthPromptDecision(ctx({ bodyPending: true })), 'skip')
  assert.strictEqual(T.birthPromptDecision(ctx({ sp: { birth_date: null, age: null, height_cm: null, weight_kg: null } })), 'skip')
})
t('convite pendente ou contagem desconhecida: o convite vem antes', () => {
  assert.strictEqual(T.birthPromptDecision(ctx({ inviteCount: 1 })), 'skip')
  assert.strictEqual(T.birthPromptDecision(ctx({ inviteCount: null })), 'skip')
})

// ── sino do personal ──
const lista = [
  { student_id: 'a', nome: 'ZZ Ana Teste', usuario: null, dia: 16, mes: 12, em_dias: 0 },
  { student_id: 'b', nome: 'ZZ Bruno Teste', usuario: 'zz_bruno', dia: 18, mes: 12, em_dias: 2 },
]
t('badge conta so os de hoje e zera depois de visto hoje; volta amanha', () => {
  assert.strictEqual(T.bdayBadgeCount(lista, null, HOJE), 1)
  assert.strictEqual(T.bdayBadgeCount(lista, HOJE, HOJE), 0)
  assert.strictEqual(T.bdayBadgeCount(lista, HOJE, '2026-12-17'), 1)
  assert.strictEqual(T.bdayBadgeCount(null, null, HOJE), 0)
})
t('painel: Hoje, Amanha e dia da semana; usuario no lugar do nome; sem ano', () => {
  assert.strictEqual(T.bdayQuando(0, HOJE), 'Hoje')
  assert.strictEqual(T.bdayQuando(1, HOJE), 'Amanhã')
  assert.strictEqual(T.bdayQuando(2, HOJE), 'sex, 18/12')
  assert.strictEqual(T.bdayQuando(7, '2026-12-28'), 'seg, 04/01')
  const h = T.bdayPanelHTML(lista, HOJE)
  assert.ok(h.includes('ZZ Ana Teste') && h.includes('zz_bruno') && !h.includes('ZZ Bruno Teste'))
  assert.ok(h.includes('Hoje') && h.includes('sex, 18/12') && !/19\d\d|20\d\d/.test(h))
  assert.strictEqual(T.bdayPanelHTML([], HOJE), '')
})
t('painel escapa HTML do nome', () => {
  const h = T.bdayPanelHTML([{ nome: '<img src=x onerror=alert(1)>', usuario: null, em_dias: 0 }], HOJE)
  assert.ok(!h.includes('<img') && h.includes('&lt;img'))
})

// ── conferencias no index.html ──
t('cadastro sem campo de idade/data; "Complete seu perfil" com type=date', () => {
  assert.ok(!/id="s-(age|birth)/.test(html))
  assert.ok(/<input id="bd-birth" type="date"/.test(html))
  assert.ok(!/id="(bd|prof)-age"/.test(html))
})
t('Meu Perfil com data de nascimento type=date e grava birth_date e age calculada', () => {
  assert.ok(/<input id="prof-birth" type="date"/.test(html))
  const s = fn('saveProfile')
  assert.ok(s.includes('birth_date: birth, age: idadeDe(birth, hoje)'))
})
t('pop-up: aria-modal, rotulo, foco no campo, Esc e "Depois" fecham', () => {
  const m = html.match(/<div id="birth-date-modal"[\s\S]*?\n<\/div>\n/)[0]
  assert.ok(/role="dialog" aria-modal="true" aria-labelledby="bdate-title"/.test(m))
  assert.ok(/<label for="bdate-input">/.test(m) && /<input id="bdate-input" type="date"/.test(m))
  assert.ok(/event\.key==='Escape'[\s\S]*?laterBirthDateModal\(\)/.test(m))
  assert.ok(/onclick="laterBirthDateModal\(\)">Depois</.test(m))
  assert.ok(/inp\.focus\(\)/.test(fn('openBirthDateModal')))
})
t('pop-up abaixo dos toasts (camada 9000 < 9999)', () => {
  assert.ok(/<div id="birth-date-modal" class="routine-modal-overlay"/.test(html))
  const ov = +html.match(/\.routine-modal-overlay \{[^}]*?z-index: (\d+)/)[1]
  const to = +html.match(/\.toast-wrap \{[^}]*?z-index: (\d+)/)[1]
  assert.ok(ov < to, `${ov} < ${to}`)
})
t('check do pop-up: so aluno, respeita "Depois", treino, trabalho em andamento e convite', () => {
  const s = fn('checkBirthDatePrompt')
  assert.ok(/profile\.role !== 'student'\) return/.test(s))
  assert.ok(/birthPromptDue\(_birthLaterGet\(uid\), hoje\)/.test(s))
  assert.ok(/timerInterval \|\| _execPhase\) \{ _birthPromptPending = true/.test(s))
  assert.ok(/workInProgress: _hasWorkInProgress\(\)/.test(s))
  assert.ok(/inviteCount/.test(s))
  assert.ok(/checkBodyDataPrompt\(\)\n[^\n]*\n\s*if \(profile\.role === 'student'\) await checkBirthDatePrompt\(\)/.test(code))
})
t('"Depois" so no navegador (try/catch), nada no banco', () => {
  const s = fn('laterBirthDateModal')
  assert.ok(/_birthLaterSet\(profile\.id, hojeLocalISO\(\)\)/.test(s) && !/sb\./.test(s))
  assert.ok(/try \{[\s\S]*?localStorage\.setItem\(BIRTH_LATER_KEY/.test(fn('_birthLaterSet')))
})
t('salvar grava so a birth_date (e age) do proprio aluno', () => {
  const s = fn('saveBirthDateModal')
  assert.ok(/\.update\(\{ birth_date: iso, age: idadeDe\(iso, hoje\), updated_at:/.test(s))
  assert.ok(/\.eq\('student_id', uid\)/.test(s) && /const uid = profile\.id/.test(s))
  assert.ok(/validarNascimento\(iso, hoje\)/.test(s) && /_birthLaterSet\(uid, null\)/.test(s))
})
t('modal bloqueia o reload automatico e fecha no logout', () => {
  assert.ok(/_RELOAD_BLOCKING_OVERLAYS = \[[\s\S]*?'birth-date-modal'/.test(html))
  assert.ok(/'body-data-modal', 'birth-date-modal', 'archive-modal'/.test(html))
})
t('sino: RPC personal_birthdays so para personal; painel marca visto hoje', () => {
  const l = fn('loadBirthdays')
  assert.ok(/profile\?\.role !== 'personal'\) return \[\]/.test(l) && /sb\.rpc\('personal_birthdays'\)/.test(l))
  const p = fn('openNotifPanel')
  assert.ok(/bdayPanelHTML\(bd, hoje\)/.test(p) && /_bdaySeenSet\(uid, hoje\)/.test(p))
  assert.ok(/bdayBadgeCount\(bd, _bdaySeenGet\(uid\), hojeLocalISO\(\)\)/.test(fn('refreshNotifBadge')))
  assert.ok(!/from\('notifications'\)\.insert/.test(code))
})
t('ficha do personal e avaliacao usam a idade efetiva', () => {
  assert.ok(/const sheetAge = idadeEfetiva\(studentProfileData, hojeLocalISO\(\)\)/.test(code))
  assert.ok(/select\('birth_date, age'\)[\s\S]*?idadeEfetiva\(data, hojeLocalISO\(\)\)/.test(fn('_paProfileAge')))
})

console.log(fail ? `${n - fail}/${n} testes OK, ${fail} FALHARAM` : `${n}/${n} testes OK`)
process.exit(fail ? 1 : 0)
