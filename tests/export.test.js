// Testes do "Baixar meus dados" (LGPD L-C): mensagens, nome do arquivo, validacao dos arquivos,
// folha "Meus dados" e escape de HTML. Somente dados ficticios (@example.invalid, ids inventados).
// Sem navegador e sem banco. Uso, na raiz do repositorio: node tests/export.test.js
process.env.TZ = 'America/Sao_Paulo'
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
function block(name) {
  const m = html.match(new RegExp(`// @@${name}:begin\\n([\\s\\S]*?)// @@${name}:end`))
  if (!m) throw new Error('bloco nao achado: ' + name)
  return m[1]
}
function grab(re, what) { const m = html.match(re); if (!m) throw new Error('nao achado: ' + what); return m[0] }
const src = [
  grab(/function escHtml\(s\) \{[\s\S]*?\n\}/, 'escHtml'),
  block('export-pure'),
  `;({ EXPORT_LIMIT_MSG, EXPORT_ERR_MSG, EXPORT_SIGNED_SECONDS, EXPORT_BUCKETS, exportErrorMessage,
     exportFileName, exportFileOk, exportDate, myDataSheetHTML })`,
].join('\n')
const T = vm.runInNewContext(src, { Date, Number, String, isNaN, JSON, Object, Array })

let n = 0, fail = 0
function t(name, fn) { n++; try { fn() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

const P = '11111111-1111-4111-8111-111111111111', S = '22222222-2222-4222-8222-222222222222'
const A = '33333333-3333-4333-8333-333333333333', F = '44444444-4444-4444-8444-444444444444'
const XSS = '<img src=x onerror=alert(1)>'
const exemplo = () => ({
  formato: 'personalpro-meus-dados-v1', gerado_em: '2026-12-12T15:00:00Z',
  observacoes: ['Avaliações: só as publicadas.'],
  perfil: { nome: 'ZZ Aluno Teste', usuario: 'zz_teste', email: 'zz-aluno@example.invalid', conta_criada_em: '2026-12-01T12:00:00Z' },
  ficha: { idade: 30, altura_cm: 175, peso_kg: 80, atualizada_em: '2026-12-02T12:00:00Z' },
  vinculos: [{ personal: 'ZZ Personal', desde: '2026-11-01T12:00:00Z', ativo: true, arquivado_em: null, encerrado_em: null }],
  convites: [{ personal: 'ZZ Personal', status: 'accepted', criado_em: '2026-11-01T10:00:00Z' }],
  rotinas: [{ nome: 'ZZ Rotina', inicio: '2026-11-01', fim: '2026-12-31', personal: 'ZZ Personal' }],
  treinos: [{ nome: 'ZZ Treino A', data: '2026-11-03', exercicios: [{}, {}], criado_por: 'personal' }],
  execucoes: [{ executed_at: '2026-11-05T10:00:00Z' }, { executed_at: '2026-11-04T10:00:00Z' }],
  autoavaliacoes: [{}],
  avaliacoes: [{ id: A, titulo: 'ZZ Avaliação', tipo: 'fisica', data: '2026-11-10', medidas: [{}], relatorio: { secoes: [] }, personal: 'ZZ Personal' }],
  arquivos: [
    { tipo: 'pdf_avaliacao', bucket: 'physical-assessments', caminho: `${P}/${S}/${F}.pdf`, avaliacao_id: A, titulo: 'ZZ Avaliação' },
    { tipo: 'foto', bucket: 'assessment-photos', caminho: `${P}/${S}/${A}/${F}.jpg`, avaliacao_id: A, titulo: 'ZZ Avaliação', pose: 'frente' },
  ],
})

// ── mensagens ──
t('limite de 1 por minuto (PT429) tem mensagem propria', () => {
  assert.strictEqual(T.exportErrorMessage({ code: 'PT429' }), T.EXPORT_LIMIT_MSG)
  assert.ok(/1 minuto/.test(T.EXPORT_LIMIT_MSG))
})
t('qualquer outro erro vira mensagem neutra (sem detalhe do banco)', () => {
  for (const e of [{ code: '42501', message: 'sem permissão' }, { code: 'PGRST202' }, null, undefined, new Error('x')])
    assert.strictEqual(T.exportErrorMessage(e), T.EXPORT_ERR_MSG)
  assert.ok(!/permiss|42501|banco|sql/i.test(T.EXPORT_ERR_MSG))
})

// ── nome do arquivo ──
t('nome do arquivo com a data local', () => {
  assert.strictEqual(T.exportFileName(new Date(2026, 0, 5, 23, 59)), 'meus-dados-personalpro-2026-01-05.json')
  assert.ok(/^meus-dados-personalpro-\d{4}-\d{2}-\d{2}\.json$/.test(T.exportFileName()))
})

// ── arquivos ──
t('URL assinada de 10 minutos', () => assert.strictEqual(T.EXPORT_SIGNED_SECONDS, 600))
t('aceita so os dois buckets privados e caminhos no formato do app', () => {
  const ex = exemplo()
  assert.ok(T.exportFileOk(ex.arquivos[0]))
  assert.ok(T.exportFileOk(ex.arquivos[1]))
  assert.deepStrictEqual(Object.keys(T.EXPORT_BUCKETS).sort(), ['assessment-photos', 'physical-assessments'])
})
t('recusa bucket desconhecido, avatar, caminho com ../ ou fora do formato', () => {
  const bad = [
    { bucket: 'avatars', caminho: `${P}/x.jpg` },
    { bucket: 'physical-assessments', caminho: `../${P}/${S}/${F}.pdf` },
    { bucket: 'physical-assessments', caminho: `${P}/${S}/${F}.jpg` },
    { bucket: 'assessment-photos', caminho: `${P}/${S}/${F}.jpg` },
    { bucket: '__proto__', caminho: 'x' }, { bucket: 'constructor', caminho: 'x' },
    null, undefined, 'texto', {},
  ]
  for (const b of bad) assert.strictEqual(T.exportFileOk(b), false, JSON.stringify(b))
})

// ── datas ──
t('datas no formato dd/mm/aaaa e vazio vira traço', () => {
  assert.strictEqual(T.exportDate('2026-11-03'), '03/11/2026')
  assert.strictEqual(T.exportDate('2026-12-12T15:00:00Z'), '12/12/2026')
  assert.strictEqual(T.exportDate(null), '—')
  assert.strictEqual(T.exportDate('lixo'), '—')
})

// ── folha "Meus dados" ──
t('folha tem todas as secoes com as contagens', () => {
  const h = T.myDataSheetHTML(exemplo())
  for (const s of ['Perfil', 'Ficha', 'Vínculos com personal (1)', 'Convites recebidos (1)', 'Rotinas (1)',
                   'Treinos (1)', 'Execuções e autoavaliações', 'Avaliações publicadas (1)', 'Arquivos (2)', 'Observações'])
    assert.ok(h.includes(s), s)
  assert.ok(h.includes('2 registro(s) de execução, de 04/11/2026 a 05/11/2026'))
  assert.ok(h.includes('aceito'))
  assert.ok(h.includes('2 exercício(s)'))
  assert.ok(h.includes('1 medida(s), com relatório'))
})
t('links de arquivo usam so o indice (nada de caminho no HTML)', () => {
  const h = T.myDataSheetHTML(exemplo())
  assert.ok(h.includes('onclick="openMyDataFile(0)"') && h.includes('onclick="openMyDataFile(1)"'))
  assert.ok(!h.includes(F + '.pdf') && !h.includes(F + '.jpg'))
})
t('arquivo invalido aparece como indisponivel, sem botao', () => {
  const d = exemplo(); d.arquivos = [{ tipo: 'pdf_avaliacao', bucket: 'avatars', caminho: 'x', titulo: 'ZZ' }]
  const h = T.myDataSheetHTML(d)
  assert.ok(h.includes('indisponível') && !h.includes('openMyDataFile('))
})
t('aluno novo quase vazio: folha sem erro, com "Nenhum" e ficha', () => {
  const h = T.myDataSheetHTML({ formato: 'personalpro-meus-dados-v1', perfil: { nome: 'ZZ Novo' }, ficha: null,
    vinculos: [], convites: [], rotinas: [], treinos: [], execucoes: [], autoavaliacoes: [], avaliacoes: [], arquivos: [] })
  assert.ok(h.includes('Sem ficha.') && h.includes('Treinos (0)') && h.includes('0 registro(s) de execução'))
  assert.ok(typeof T.myDataSheetHTML(null) === 'string' && typeof T.myDataSheetHTML({ treinos: 'x' }) === 'string')
})
t('ficha mostra a data de nascimento (dd/mm/aaaa) e "—" sem ela', () => {
  const d = exemplo(); d.ficha.data_nascimento = '1996-03-07'
  assert.ok(T.myDataSheetHTML(d).includes('Data de nascimento: 07/03/1996'))
  assert.ok(T.myDataSheetHTML(exemplo()).includes('Data de nascimento: —'))
})
t('todo texto do banco passa por escHtml (XSS)', () => {
  const d = exemplo()
  d.perfil.nome = XSS; d.perfil.usuario = XSS; d.perfil.email = XSS
  d.vinculos[0].personal = XSS; d.convites[0].personal = XSS; d.convites[0].status = XSS
  d.rotinas[0].nome = XSS; d.rotinas[0].personal = XSS; d.treinos[0].nome = XSS
  d.avaliacoes[0].titulo = XSS; d.avaliacoes[0].personal = XSS
  d.arquivos[0].titulo = XSS; d.arquivos[1].titulo = XSS; d.arquivos[1].pose = XSS
  d.observacoes = [XSS]; d.ficha.idade = XSS
  const h = T.myDataSheetHTML(d)
  assert.ok(!h.includes('<img'), 'tag crua no HTML')
  assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;'))
})
t('folha tem Imprimir e Fechar', () => {
  const h = T.myDataSheetHTML(exemplo())
  assert.ok(h.includes('onclick="window.print()"') && h.includes('onclick="closeMyDataSheet()"'))
})

// ── integracao no index.html (leitura do codigo) ──
const code = html.replace(/^\s*\/\/.*$/gm, '')
t('botao so no Meu Perfil do aluno e chama a RPC sem parametro', () => {
  assert.ok(/profile\.role === 'student' \? `[\s\S]*?id="mydata-btn"[\s\S]*?onclick="exportMyData\(\)"/.test(code))
  assert.ok(/sb\.rpc\('export_my_data'\)/.test(code))
  assert.ok(!/sb\.rpc\('export_my_data',/.test(code))
})
t('nada vai para localStorage/sessionStorage no fluxo de exportacao', () => {
  const m = code.match(/let _myDataExport = null[\s\S]*?\nasync function openMyDataFile[\s\S]*?\n\}/)
  assert.ok(m, 'bloco de E/S nao achado')
  assert.ok(!/localStorage|sessionStorage|indexedDB/.test(m[0]))
})
t('logout fecha a folha e limpa a memoria; folha bloqueia o reload automatico', () => {
  assert.ok(/_bodyDataPromptPending = false\n  closeMyDataSheet\(\)/.test(html))
  assert.ok(/_RELOAD_BLOCKING_OVERLAYS = \[[\s\S]*?'mydata-overlay'\]/.test(html))
  assert.ok(/function closeMyDataSheet\(\) \{[\s\S]*?_myDataExport = null/.test(code))
})
t('URL assinada gerada no clique, com bucket e caminho validados', () => {
  const m = code.match(/async function openMyDataFile\(i\) \{[\s\S]*?\n\}/)[0]
  assert.ok(/if \(!exportFileOk\(a\)\)/.test(m))
  assert.ok(/createSignedUrl\(a\.caminho, EXPORT_SIGNED_SECONDS\)/.test(m))
})

console.log(fail ? `${n - fail}/${n} testes OK, ${fail} FALHARAM` : `${n}/${n} testes OK`)
process.exit(fail ? 1 : 0)
