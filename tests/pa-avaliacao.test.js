// Testes da avaliacao fisica (fases 1, 2a, 2b e 2c). Somente dados ficticios.
// Uso, na raiz do repositorio: node tests/pa-avaliacao.test.js
// Extrai os blocos puros marcados com // @@nome:begin/end do index.html e roda num contexto vm.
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
  grab(/function fmtDate\(s\) \{[\s\S]*?\n\}/, 'fmtDate'),
  grab(/const _UUID_RE = .*\n/, '_UUID_RE'),
  grab(/function _isUuid\(id\) .*\n/, '_isUuid'),
  grab(/const PA_GROUP_TITLES = \{[\s\S]*?\}\n/, 'PA_GROUP_TITLES'),
  'function icon(n) { return "<svg data-i=\\"" + n + "\\"></svg>" }',
  block('pa-parse-pure'), block('pa-calc-pure'), block('pa-text-pure'), block('pa-report-pure'), block('pa-fotos-pure'), block('pa-pdf-pure'),
  block('ex-parse-pure'), block('ex-review-pure'), block('my-pa-pure'),
  `;({ paReportSplit, paReportMerge, paReportValidate, paReportBytes, paPrefillTratamento, paCompararStatus,
     paCompararOpcoes, paSujeito, paReviewExtrasHtml, myPaReportBlocks, myPaReportHtml, myPaCompararTexto, myPaVisao, myPaFiltrarRelatorio, myPaItemModel, paReportMerge,
     myPaDataModel, paCalcIndices, paRisk, paRikliSituacao, paCompare, paDirection,
     paRikliTendencia, paSummaryModel, paTextDrafts, paTextosBase, paTextosHtml, paTxLimit,
     PA_RJ_MIN_DELTA, PA_TX_ROTULOS, PA_PERIM_ORDER,
     paRikliSelo, paPdfModel, paPdfSections, paPdfPaginate, paPdfBlockH, paPdfHtml, paSvgGauge,
     paRikliBase, paRikliLado, paAllowsNegative, paNumFor, PA_RIKLI_LADOS,
     paPdfFileTitle, PA_PDF_ASSINATURA, PA_PDF_GEO, _paPdfIndRotulo, _paPdfIndFaixa, paPdfTextosBaseAtual, paPdfTextosDesatualizados, PA_PDF_AVISO_TEXTOS, paTextosBase,
     paFotosPdfModel, PA_PREPARO_PADRAO, PA_RPT_LIMITS, PA_REPORT_MAX_BYTES, PA_TRATAMENTOS, PA_COMPARAR_NENHUMA })`,
].join('\n')
const T = vm.runInNewContext(src, { TextEncoder, console })

let n = 0, fail = 0
function t(name, fn) { n++; try { fn(); } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

// Ids ficticios
const A1 = '11111111-1111-4111-8111-111111111111', A2 = '22222222-2222-4222-8222-222222222222'
const A3 = '33333333-3333-4333-8333-333333333333', A4 = '44444444-4444-4444-8444-444444444444'
const ok = (parts, ctx = {}) => { const v = T.paReportValidate(parts, ctx); assert.ok(v.ok, v.error); return v.report }
const bad = (parts, ctx = {}) => { const v = T.paReportValidate(parts, ctx); assert.ok(!v.ok, 'deveria recusar'); return v.error }
const full = { relatorio: 'Relatório ficticio.', parecer: 'Parecer ficticio.', preparo: 'Preparo ficticio.',
  metas: [{ medida: 'Cintura', alvo: 'abaixo de 90 cm', ref: 'perimetria/cintura' }, { medida: 'Sono', alvo: '7 h', ref: '' }],
  tratamento: 'o senhor', compararCom: A2 }
const ctx = { selfId: A1, compararIds: [A2, A3] }

// ── split / merge ──
t('split vazio', () => { const p = T.paReportSplit(null); assert.deepStrictEqual(JSON.parse(JSON.stringify(p)),
  { relatorio: '', parecer: '', metas: [], preparo: '', tratamento: null, compararCom: null, textos: {}, textosBase: null }) })
t('relatorio antigo sem tipo', () => {
  const p = T.paReportSplit({ sections: [{ titulo: 'Relatório do paciente', itens: [{ rotulo: 'Texto', texto: 'Texto antigo' }] }] })
  assert.strictEqual(p.relatorio, 'Texto antigo'); assert.strictEqual(p.parecer, '') })
t('tipo desconhecido conta como relatorio', () => {
  assert.strictEqual(T.paReportSplit({ sections: [{ tipo: 'xyz', itens: [{ texto: 'a' }] }] }).relatorio, 'a') })
t('ida e volta completa', () => {
  const r = ok(full, ctx), p = T.paReportSplit(r)
  assert.strictEqual(p.relatorio, full.relatorio); assert.strictEqual(p.parecer, full.parecer); assert.strictEqual(p.preparo, full.preparo)
  assert.strictEqual(p.tratamento, 'o senhor'); assert.strictEqual(p.compararCom, A2)
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.metas)), full.metas) })
t('ordem fixa das secoes', () => {
  assert.deepStrictEqual([...ok(full, ctx).sections.map(s => s.tipo)], ['relatorio', 'parecer', 'metas', 'preparo', 'pdf']) })
t('so preenchidas entram', () => {
  assert.deepStrictEqual([...ok({ parecer: 'x', tratamento: 'você' }).sections.map(s => s.tipo)], ['parecer', 'pdf']) })
t('secao pdf sozinha nao grava', () => { assert.strictEqual(ok({ tratamento: 'você', compararCom: 'nenhuma' }), null) })
t('textos com espacos sao aparados', () => { assert.strictEqual(ok({ parecer: '  a  ' }).sections[0].itens[0].texto, 'a') })
t('pdf com valor invalido ignorado no split', () => {
  const p = T.paReportSplit({ sections: [{ tipo: 'pdf', itens: [{ rotulo: 'tratamento', texto: 'vossa' }, { rotulo: 'comparar_com', texto: 'abc' }] }] })
  assert.strictEqual(p.tratamento, null); assert.strictEqual(p.compararCom, null) })
t('ler PDF de novo mantem parecer/metas/preparo/config', () => {
  const saved = ok(full, ctx), parts = T.paReportSplit(saved)
  parts.relatorio = 'Texto novo lido do PDF'
  const p = T.paReportSplit(ok(parts, ctx))
  assert.strictEqual(p.relatorio, 'Texto novo lido do PDF'); assert.strictEqual(p.parecer, full.parecer)
  assert.strictEqual(p.metas.length, 2); assert.strictEqual(p.compararCom, A2) })

// ── metas ──
t('metas vazias descartadas', () => {
  const r = ok({ parecer: 'x', metas: [{ medida: ' ', alvo: '' }, { medida: 'Peso', alvo: '80 kg' }] })
  assert.strictEqual(r.sections.find(s => s.tipo === 'metas').itens.length, 1) })
t('meta pela metade recusada', () => { assert.match(bad({ metas: [{ medida: 'Peso', alvo: '' }] }), /Meta 1/) })
t('mais de 6 metas recusado', () => {
  bad({ metas: Array.from({ length: 7 }, (_, i) => ({ medida: 'M' + i, alvo: 'A' })) })
  ok({ metas: Array.from({ length: 6 }, (_, i) => ({ medida: 'M' + i, alvo: 'A' })) }) })
t('ref invalido descartado, valido mantido', () => {
  const r = ok({ metas: [{ medida: 'a', alvo: 'b', ref: 'perimetria/inexistente' }, { medida: 'c', alvo: 'd', ref: 'perimetria/cintura' },
    { medida: 'e', alvo: 'f', ref: 'perimetria/cintura/x' }] })
  const it = r.sections[0].itens
  assert.strictEqual(it[0].ref, undefined); assert.strictEqual(it[1].ref, 'perimetria/cintura'); assert.strictEqual(it[2].ref, undefined) })

// ── limites de caracteres ──
const L = T.PA_RPT_LIMITS
t('parecer no limite', () => { ok({ parecer: 'a'.repeat(L.parecer) }); bad({ parecer: 'a'.repeat(L.parecer + 1) }) })
t('preparo no limite', () => { ok({ preparo: 'a'.repeat(L.preparo) }); bad({ preparo: 'a'.repeat(L.preparo + 1) }) })
t('relatorio no limite', () => { ok({ relatorio: 'a'.repeat(L.relatorio) }); bad({ relatorio: 'a'.repeat(L.relatorio + 1) }) })
t('medida e alvo no limite', () => {
  ok({ metas: [{ medida: 'a'.repeat(L.medida), alvo: 'b'.repeat(L.alvo) }] })
  bad({ metas: [{ medida: 'a'.repeat(L.medida + 1), alvo: 'b' }] }); bad({ metas: [{ medida: 'a', alvo: 'b'.repeat(L.alvo + 1) }] }) })

// ── tratamento e comparacao ──
t('tratamento', () => { for (const v of T.PA_TRATAMENTOS) ok({ parecer: 'x', tratamento: v }); bad({ parecer: 'x', tratamento: 'tu' }) })
t('comparar_com', () => {
  ok({ parecer: 'x', compararCom: 'nenhuma' }, ctx); ok({ parecer: 'x', compararCom: A3 }, ctx)
  bad({ parecer: 'x', compararCom: 'abc' }, ctx); bad({ parecer: 'x', compararCom: A1 }, ctx); bad({ parecer: 'x', compararCom: A4 }, ctx) })
t('prefill tratamento', () => {
  const prev = ok({ parecer: 'x', tratamento: 'a senhora' })
  assert.strictEqual(T.paPrefillTratamento(null, prev), 'a senhora')
  assert.strictEqual(T.paPrefillTratamento('o senhor', prev), 'o senhor')
  assert.strictEqual(T.paPrefillTratamento(null, null), 'você') })
t('sujeito', () => { assert.strictEqual(T.paSujeito('o senhor', true), 'O senhor'); assert.strictEqual(T.paSujeito('você'), 'você')
  assert.strictEqual(T.paSujeito('x', true), 'Você') })
t('texto padrao do preparo', () => {
  assert.ok(T.PA_PREPARO_PADRAO.startsWith('Para que a próxima comparação seja justa'))
  assert.ok(T.PA_PREPARO_PADRAO.endsWith('se houver caminhada de 6 minutos.')); assert.ok(T.PA_PREPARO_PADRAO.length <= L.preparo)
  ok({ preparo: T.PA_PREPARO_PADRAO }) })

// ── bytes UTF-8 (limite do banco 64 KB; app para em 60 000) ──
t('bytes contam acento em dobro', () => {
  assert.strictEqual(T.paReportBytes(['ç']), new TextEncoder().encode('["ç"]').length)
  assert.strictEqual(T.paReportBytes(['ç']) - T.paReportBytes(['c']), 1) })
t('limite exato em bytes com acentos', () => {
  const base = T.paReportMerge({ relatorio: 'x' }).sections, over = T.paReportBytes(base) - 1   // bytes fora o texto
  const room = T.PA_REPORT_MAX_BYTES - over                                                        // bytes livres p/ o texto
  const txt = 'é'.repeat(Math.floor(room / 2)) + (room % 2 ? 'a' : '')
  assert.strictEqual(T.paReportBytes(T.paReportMerge({ relatorio: txt }).sections), T.PA_REPORT_MAX_BYTES)
  ok({ relatorio: txt })
  bad({ relatorio: txt + 'a' }) })
t('30 000 caracteres com acento passam do limite em bytes', () => {
  // 30 000 caracteres cabem no limite de caracteres, mas são 60 000 bytes + estrutura.
  assert.match(bad({ relatorio: 'ç'.repeat(L.relatorio) }), /60 KB/) })
t('payload de ~64 KB com acentos recusado, cada campo dentro do limite', () => {
  const parts = { relatorio: 'ã'.repeat(29000), parecer: 'é'.repeat(L.parecer), preparo: 'ô'.repeat(L.preparo),
    metas: Array.from({ length: 6 }, () => ({ medida: 'ú'.repeat(L.medida), alvo: 'í'.repeat(L.alvo) })) }
  const bytes = T.paReportBytes(T.paReportMerge(parts).sections)
  assert.ok(bytes > 64 * 1024, 'payload de teste deveria passar de 64 KB: ' + bytes)
  assert.ok(parts.relatorio.length <= L.relatorio)
  bad(parts) })
t('emoji conta 4 bytes', () => { assert.strictEqual(T.paReportBytes(['😀']) - T.paReportBytes(['']), 4) })

// ── comparacao ──
const list = [
  { id: A1, kind: 'fisica', assessed_at: '2026-06-10', created_at: '2026-06-10T10:00', title: 'Atual', published_at: null },
  { id: A2, kind: 'fisica', assessed_at: '2026-03-01', created_at: '2026-03-01T10:00', title: 'Março', published_at: '2026-03-02' },
  { id: A3, kind: 'fisica', assessed_at: '2026-01-05', created_at: '2026-01-05T10:00', title: 'Janeiro', published_at: null },
  { id: A4, kind: 'exame_sangue', assessed_at: '2026-05-01', created_at: '2026-05-01T10:00', title: 'Exame', published_at: '2026-05-01' },
]
t('opcoes: anterior mais recente, sem exame e sem a propria', () => {
  const c = T.paCompararOpcoes(list, list[0], null)
  assert.deepStrictEqual(c.opcoes.map(o => o.id), [A2, A3]); assert.strictEqual(c.padrao, A2); assert.strictEqual(c.valor, A2)
  assert.strictEqual(c.opcoes[1].draft, true); assert.strictEqual(c.aviso, '') })
t('opcoes: valor salvo mantido / nenhuma / apagada', () => {
  assert.strictEqual(T.paCompararOpcoes(list, list[0], A3).valor, A3)
  assert.strictEqual(T.paCompararOpcoes(list, list[0], 'nenhuma').valor, 'nenhuma')
  const c = T.paCompararOpcoes(list, list[0], '55555555-5555-4555-8555-555555555555')
  assert.strictEqual(c.valor, A2); assert.ok(c.aviso) })
t('opcoes: sem anterior -> nenhuma', () => { assert.strictEqual(T.paCompararOpcoes(list, list[2], null).padrao, 'nenhuma') })
t('aviso: apagada com anterior volta; sem anterior fica sem comparacao', () => {
  const gone = '55555555-5555-4555-8555-555555555555'
  const comAnt = T.paCompararOpcoes(list, list[0], gone)
  assert.strictEqual(comAnt.aviso, 'A avaliação escolhida para comparar não existe mais: voltou para a anterior mais recente.')
  assert.strictEqual(comAnt.valor, A2)
  const semAnt = T.paCompararOpcoes([list[0]], list[0], gone)
  assert.strictEqual(semAnt.aviso, 'A avaliação escolhida para comparar não existe mais: ficou sem comparação.')
  assert.strictEqual(semAnt.valor, 'nenhuma')
  const maisAntiga = T.paCompararOpcoes(list, list[2], gone)   // existem outras, mas nenhuma anterior
  assert.strictEqual(maisAntiga.valor, 'nenhuma'); assert.match(maisAntiga.aviso, /ficou sem comparação/)
  assert.strictEqual(T.paCompararOpcoes(list, list[0], null).aviso, '') })
t('status', () => {
  assert.strictEqual(T.paCompararStatus(null, list, A1).estado, 'padrao')
  assert.strictEqual(T.paCompararStatus('nenhuma', list, A1).estado, 'nenhuma')
  assert.strictEqual(T.paCompararStatus(A2, list, A1).estado, 'ok')
  assert.strictEqual(T.paCompararStatus(A3, list, A1).estado, 'rascunho')
  assert.strictEqual(T.paCompararStatus(A4, list, A1).estado, 'indisponivel')
  assert.strictEqual(T.paCompararStatus('55555555-5555-4555-8555-555555555555', list, A1).estado, 'indisponivel') })
t('aluno: rascunho/apagada/nenhuma viram "Sem comparação" sem erro', () => {
  const visiveis = list.filter(a => a.published_at)   // o aluno so recebe publicadas
  const rep = c => ok({ parecer: 'x', compararCom: c }, { selfId: A1, compararIds: [A2, A3, c] })
  assert.strictEqual(T.myPaCompararTexto(rep(A3), visiveis, A1), 'Sem comparação')
  assert.strictEqual(T.myPaCompararTexto(rep('nenhuma'), visiveis, A1), 'Sem comparação')
  assert.strictEqual(T.myPaCompararTexto(rep('66666666-6666-4666-8666-666666666666'), visiveis, A1), 'Sem comparação')
  assert.strictEqual(T.myPaCompararTexto(rep(A2), visiveis, A1), 'Comparação do relatório: avaliação de 01/03/2026')
  assert.strictEqual(T.myPaCompararTexto(null, visiveis, A1), '')
  assert.strictEqual(T.myPaCompararTexto({ sections: 'lixo' }, visiveis, A1), '') })

// ── tela do aluno ──
t('aluno nao ve a secao pdf; ve metas como lista', () => {
  const b = T.myPaReportBlocks(ok(full, ctx))
  assert.deepStrictEqual([...b.map(x => x.title)], ['Relatório do paciente', 'Parecer do avaliador', 'Metas para a próxima avaliação', 'Orientações de preparo'])
  assert.strictEqual(b[2].items.length, 2)
  const h = T.myPaReportHtml(b)
  assert.ok(!/Configuração|tratamento|comparar_com|o senhor/.test(h)) })
t('aluno: relatorio antigo continua igual', () => {
  const b = T.myPaReportBlocks({ sections: [{ titulo: 'Relatório do paciente', itens: [{ rotulo: 'Texto', texto: 'abc' }] }] })
  assert.deepStrictEqual(JSON.parse(JSON.stringify(b)), [{ title: 'Relatório do paciente', text: 'abc' }]) })

// ── escape de texto livre ──
const EVIL = '<img src=x onerror=alert(1)>"\'</textarea><script>alert(2)</script>'
const noRaw = h => { assert.ok(!/<img|<script|<\/textarea><script/i.test(h.replace(/<\/textarea>/g, '')), 'tag crua no HTML') }
t('escape na tela do aluno', () => {
  const r = ok({ relatorio: EVIL, parecer: EVIL, preparo: EVIL, metas: [{ medida: EVIL.slice(0, 60), alvo: EVIL }] })
  const h = T.myPaReportHtml(T.myPaReportBlocks(r))
  assert.ok(!/<img|<script/i.test(h)); assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;')); assert.ok(h.includes('&quot;&#39;')) })
t('escape no modal do personal', () => {
  const ex = { parecer: EVIL, preparo: EVIL, metas: [{ medida: EVIL, alvo: EVIL, ref: '' }], tratamento: 'você', compararCom: A2 }
  const cmp = T.paCompararOpcoes([...list.slice(0, 1), { ...list[1], title: EVIL }], list[0], A2)
  const h = T.paReviewExtrasHtml(ex, cmp, [EVIL])
  assert.ok(!/<img|<script/i.test(h), 'tag crua')
  // o fechamento de textarea do texto livre tem de vir escapado (so os 2 do proprio HTML ficam)
  assert.strictEqual((h.match(/<\/textarea>/g) || []).length, 2)
  assert.ok(h.includes('value="&lt;img')) })
t('modal marca valor salvo nos selects', () => {
  const h = T.paReviewExtrasHtml({ parecer: '', preparo: '', metas: [{ medida: 'Cintura', alvo: 'x', ref: 'perimetria/cintura' }],
    tratamento: 'a senhora', compararCom: 'nenhuma' }, T.paCompararOpcoes(list, list[0], 'nenhuma'))
  assert.ok(/value="a senhora" selected/.test(h)); assert.ok(/value="nenhuma" selected/.test(h)); assert.ok(/value="perimetria\/cintura" selected/.test(h))
  assert.ok(h.includes('(rascunho)')) })

// ── regressao da fase 1 (amostra, dados ficticios) ──
t('indices basicos', () => {
  const r = T.paCalcIndices({ 'antropometria/massa_corporal': 80, 'antropometria/estatura': 1.8, 'perimetria/cintura': 90, 'perimetria/quadril': 100 })
  assert.strictEqual(r.values.imc, 24.69); assert.strictEqual(r.values.rcq, 0.9); assert.strictEqual(r.values.rce, 0.5) })
t('risco RCQ por sexo', () => { assert.strictEqual(T.paRisk('rcq', 0.9, 'M').nivel, 'alto'); assert.strictEqual(T.paRisk('rcq', 0.84, 'F').nivel, 'ok')
  assert.strictEqual(T.paRisk('rcq', 0.9, '').nivel, null) })
t('Rikli: tempo menor e melhor', () => { assert.strictEqual(T.paRikliSituacao('levantar_caminhar', 4, 5, 7).nivel, 'ok')
  assert.strictEqual(T.paRikliSituacao('levantar_cadeira', 10, 12, 17).nivel, 'alto') })
t('comparativo: direcao e tendencia', () => {
  const as = [{ id: A2, assessed_at: '2026-01-01' }, { id: A1, assessed_at: '2026-06-01' }]
  const r = T.paCompare(as, { [A2]: [{ grp: 'perimetria', key: 'cintura', value: 95, unit: 'cm' }], [A1]: [{ grp: 'perimetria', key: 'cintura', value: 90, unit: 'cm' }] })
  assert.strictEqual(r.rows[0].cells[1].trend, 'melhor'); assert.strictEqual(T.paDirection('perimetria', 'ombro', 'cm'), 0) })
t('dados do aluno: unidade de indice', () => {
  const g = T.myPaDataModel('fisica', [{ grp: 'indices', key: 'rcq', label: 'RCQ', value: '0.9', unit: 'índice', position: 0 }])
  assert.strictEqual(g[0].rows[0].unit, '') })

// ════════════ Fase 2b: textos do relatório (dados ficticios) ════════════
const V = o => JSON.parse(JSON.stringify(o))
// Duas avaliacoes ficticias: vals { 'grp/key': numero }
const jp7 = (pre, d) => Object.fromEntries(['peitoral', 'axilar_media', 'tricipital', 'subescapular', 'abdominal', 'suprailiaca', 'coxa']
  .map(k => ['adipometria/' + k, pre]))
const PREV = { 'antropometria/massa_corporal': 80, 'perimetria/cintura': 92, 'perimetria/braco_d_relaxado': 33, 'perimetria/coxa_medial_d': 55,
  'perimetria/panturrilha_d': 37, 'indices/rcq': 0.92, 'indices/imc': 24.69, 'indices/gordura_jp7': 20, 'indices/massa_gorda': 16, 'indices/massa_livre': 64,
  ...jp7(15), 'bioimpedancia/gordura_pct': 22, 'bioimpedancia/massa_muscular': 30,
  'rikli_jones/levantar_cadeira': 14, 'rikli_jones/levantar_caminhar': 6, 'rikli_jones/sentar_alcancar': -4, 'rikli_jones/marcha_2min': 100 }
const CUR = { 'antropometria/massa_corporal': 78, 'perimetria/cintura': 88.8, 'perimetria/braco_d_relaxado': 34, 'perimetria/coxa_medial_d': 54,
  'perimetria/panturrilha_d': 37.05, 'indices/rcq': 0.9, 'indices/imc': 24.07, 'indices/gordura_jp7': 17.5, 'indices/massa_gorda': 13.65, 'indices/massa_livre': 64.35,
  ...jp7(13), 'bioimpedancia/gordura_pct': 20.5, 'bioimpedancia/massa_muscular': 30.4,
  'rikli_jones/levantar_cadeira': 18, 'rikli_jones/levantar_caminhar': 5.6, 'rikli_jones/sentar_alcancar': -1, 'rikli_jones/marcha_2min': 98 }
const M = T.paSummaryModel(CUR, PREV, { prevDate: '2026-09-01' })
const D = T.paTextDrafts(M, 'o senhor')

t('2b tendencia: limites exatos com m=2 (reps)', () => {
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', 10, 14), 'Melhorou muito')   // +4 = 2m
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', 10, 13), 'Melhorou')         // +3
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', 10, 12), 'Melhorou')         // +2 = m
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', 10, 11), 'Manteve')
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', 10, 9), 'Manteve')
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', 10, 8), 'Piorou') })        // -2 = -m
t('2b tendencia: tempo menor e melhor (m=0,5 s)', () => {
  assert.strictEqual(T.paRikliTendencia('levantar_caminhar', 6, 5), 'Melhorou muito')
  assert.strictEqual(T.paRikliTendencia('levantar_caminhar', 6, 5.5), 'Melhorou')
  assert.strictEqual(T.paRikliTendencia('levantar_caminhar', 6, 5.6), 'Manteve')
  assert.strictEqual(T.paRikliTendencia('levantar_caminhar', 6, 6.5), 'Piorou') })
t('2b tendencia: flexibilidade negativa, subir e melhor', () => {
  assert.strictEqual(T.paRikliTendencia('sentar_alcancar', -4, -1), 'Melhorou')
  assert.strictEqual(T.paRikliTendencia('sentar_alcancar', -4, 0), 'Melhorou muito')
  assert.strictEqual(T.paRikliTendencia('alcancar_costas', -1, -4), 'Piorou') })
t('2b tendencia: so tendencia, sem referencia; sem anterior -> null', () => {
  const vals = new Set(['Melhorou muito', 'Melhorou', 'Manteve', 'Piorou'])
  for (const k of Object.keys(T.PA_RJ_MIN_DELTA)) assert.ok(vals.has(T.paRikliTendencia(k, 10, 10)))
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', null, 10), null)
  assert.strictEqual(T.paRikliTendencia('levantar_cadeira', 10, undefined), null)
  assert.strictEqual(T.paRikliTendencia('preensao_d', 10, 20), null) })
t('2b m provisorio: valores combinados', () => {
  assert.deepStrictEqual(V(T.PA_RJ_MIN_DELTA), { levantar_cadeira: 2, flexao_antebraco: 2, flexao_antebraco_d: 2, flexao_antebraco_e: 2,
    marcha_2min: 5, sentar_alcancar: 2, sentar_alcancar_d: 2, sentar_alcancar_e: 2,
    alcancar_costas: 2, alcancar_costas_d: 2, alcancar_costas_e: 2, levantar_caminhar: 0.5, caminhada_6min: 25 }) })

t('2b cartoes: os 8, com metodo J&P 7', () => {
  assert.deepStrictEqual([...M.cards.map(c => c.id)], ['massa_corporal', 'gordura', 'massa_gorda', 'massa_livre', 'imc', 'cintura', 'rcq', 'soma_dobras'])
  assert.strictEqual(M.metodo, 'J&P 7'); assert.strictEqual(M.cards.find(c => c.id === 'soma_dobras').cur, 91) })
t('2b direcao inequivoca: gordura, massa gorda, cintura, RCQ com selo; demais neutros', () => {
  const e = Object.fromEntries(M.cards.map(c => [c.id, c.estado]))
  assert.strictEqual(e.gordura, 'melhor'); assert.strictEqual(e.massa_gorda, 'melhor'); assert.strictEqual(e.cintura, 'melhor'); assert.strictEqual(e.rcq, 'melhor')
  assert.strictEqual(e.massa_corporal, 'neutra'); assert.strictEqual(e.massa_livre, 'neutra'); assert.strictEqual(e.imc, 'neutra'); assert.strictEqual(e.soma_dobras, 'neutra') })
t('2b piora em direcao inequivoca vira (atenção)', () => {
  const m = T.paSummaryModel({ 'perimetria/cintura': 95 }, { 'perimetria/cintura': 92 }, {})
  const d = T.paTextDrafts(m, 'você')
  assert.strictEqual(d.textos.destaque_1, 'Cintura: ganhou 3 cm, de 92 cm para 95 cm (atenção).') })
t('2b neutros sem selo: massa corporal, massa magra, bracos, coxa, panturrilha', () => {
  const m = T.paSummaryModel({ 'antropometria/massa_corporal': 85, 'indices/massa_livre': 66, 'indices/massa_gorda': 19 },
    { 'antropometria/massa_corporal': 80, 'indices/massa_livre': 62, 'indices/massa_gorda': 18 }, {})
  const d = T.paTextDrafts(m, 'você')
  const neutros = [d.textos.destaque_1, d.textos.destaque_2, d.textos.destaque_3].filter(x => /Massa corporal|Massa magra/.test(x))
  assert.strictEqual(neutros.length, 2); for (const x of neutros) assert.ok(!/\((melhor|atenção)\)/.test(x), x)
  assert.ok(/^Massa gorda: ganhou 1 kg.*\(atenção\)\.$/.test(d.textos.destaque_1), d.textos.destaque_1)   // direcional vem antes
  assert.match(D.textos.frase_perimetria, /braço D\. relaxado ganhou 1 cm(;|\.)/)
  assert.ok(!/braço[^;]*\((melhor|atenção)\)/.test(D.textos.frase_perimetria))
  assert.ok(!/coxa[^;]*\((melhor|atenção)\)/.test(D.textos.frase_perimetria)) })
t('2b destaques: melhoras primeiro (so direcao inequivoca), depois atencao, depois neutras', () => {
  const ds = [D.textos.destaque_1, D.textos.destaque_2, D.textos.destaque_3]
  assert.ok(ds.every(x => x.endsWith('(melhor).')), ds.join(' | '))
  assert.ok(/^Massa gorda: perdeu 2,35 kg/.test(ds[0]), ds[0])   // maior variacao relativa
  const m = T.paSummaryModel({ 'antropometria/massa_corporal': 70, 'perimetria/cintura': 93 }, { 'antropometria/massa_corporal': 80, 'perimetria/cintura': 92 }, {})
  const d = T.paTextDrafts(m, 'você').textos
  assert.ok(d.destaque_1.startsWith('Cintura') && d.destaque_1.endsWith('(atenção).')); assert.ok(d.destaque_2.startsWith('Massa corporal: perdeu 10 kg')) })
t('2b frase principal com tratamento e maiuscula', () => {
  assert.strictEqual(D.textos.resumo_titulo, 'O senhor ganhou 0,35 kg de massa magra e perdeu 2,35 kg de gordura.')
  assert.ok(T.paTextDrafts(M, 'a senhora').textos.resumo_titulo.startsWith('A senhora ganhou'))
  assert.ok(T.paTextDrafts(M, 'você').textos.resumo_titulo.startsWith('Você ganhou'))
  assert.match(D.textos.frase_rikli, /^No Rikli & Jones, o senhor melhorou em 2 e manteve 2 dos 4 testes comparados\.$/) })
t('2b limiar de manteve (< 0,1)', () => {
  const m = T.paSummaryModel({ 'indices/massa_livre': 64.05, 'indices/massa_gorda': 16.09 }, { 'indices/massa_livre': 64, 'indices/massa_gorda': 16 }, {})
  assert.strictEqual(T.paTextDrafts(m, 'você').textos.resumo_titulo, 'Você manteve a massa magra e manteve a gordura.')
  assert.strictEqual(T.paTextDrafts(m, 'você').textos.destaque_1, '')
  assert.strictEqual(M.perim.find(p => p.key === 'panturrilha_d').estado, 'manteve')
  assert.ok(!/panturrilha/.test(D.textos.frase_perimetria)) })
t('2b metodos diferentes: sem frase de composicao', () => {
  const m = T.paSummaryModel({ 'indices/massa_livre': 64, 'indices/massa_gorda': 14, 'antropometria/massa_corporal': 78 },
    { 'bioimpedancia/massa_livre_gordura': 60, 'bioimpedancia/massa_gorda': 18, 'antropometria/massa_corporal': 78 }, {})
  const d = T.paTextDrafts(m, 'você').textos
  assert.strictEqual(m.doisLados, false)
  assert.ok(m.cards.filter(c => ['gordura', 'massa_gorda', 'massa_livre'].includes(c.id)).every(c => c.prev == null))
  assert.strictEqual(d.resumo_titulo, 'Você manteve a massa corporal.')
  assert.ok(![d.destaque_1, d.destaque_2, d.destaque_3].some(x => /magra|gorda|Gordura/.test(x))) })
t('2b mesmo metodo bio nas duas datas compara', () => {
  const m = T.paSummaryModel({ 'bioimpedancia/massa_livre_gordura': 61, 'bioimpedancia/massa_gorda': 17 },
    { 'bioimpedancia/massa_livre_gordura': 60, 'bioimpedancia/massa_gorda': 18 }, {})
  assert.strictEqual(m.metodo, 'bioimpedância'); assert.strictEqual(T.paTextDrafts(m, 'você').textos.resumo_titulo, 'Você ganhou 1 kg de massa magra e perdeu 1 kg de gordura.') })
t('2b medida ausente nao gera texto', () => {
  const m = T.paSummaryModel({ 'perimetria/cintura': 90 }, { 'antropometria/massa_corporal': 80 }, { prevDate: '2026-09-01' })
  const d = T.paTextDrafts(m, 'você').textos
  assert.strictEqual(d.resumo_titulo, 'Comparação com a avaliação de 01/09/2026.')
  for (const k of Object.keys(d)) if (k !== 'resumo_titulo') assert.strictEqual(d[k], '', k) })
t('2b primeira avaliacao: so a frase principal', () => {
  for (const prev of [null, {}]) {
    const d = T.paTextDrafts(T.paSummaryModel(CUR, prev, {}), 'o senhor').textos
    assert.strictEqual(d.resumo_titulo, 'Primeira avaliação: referência para as próximas.')
    assert.ok(Object.entries(d).every(([k, v]) => k === 'resumo_titulo' || v === '')) } })
t('2b frases de dobras, bio, perimetria e quadros do Rikli', () => {
  assert.strictEqual(D.textos.frase_dobras, 'A soma das 7 dobras foi de 105 mm para 91 mm, e a gordura (J&P 7) de 20% para 17,5%.')
  assert.strictEqual(D.textos.frase_bio, 'Na bioimpedância, a gordura foi de 22% para 20,5% e a massa muscular de 30 kg para 30,4 kg.')
  assert.ok(D.textos.frase_perimetria.startsWith('Perimetria: cintura perdeu 3,2 cm (melhor); '), D.textos.frase_perimetria)
  assert.strictEqual(D.textos.rj_levantar_cadeira, 'Levantar da cadeira (30 s): de 14 repetições para 18 repetições (melhorou muito).')
  assert.strictEqual(D.textos.rj_levantar_caminhar, 'Levantar e caminhar (2,44 m): de 6 s para 5,6 s (manteve).')
  assert.strictEqual(D.textos.rj_sentar_alcancar, 'Sentar e alcançar: de -4 cm para -1 cm (melhorou).')
  assert.strictEqual(D.textos.rj_flexao_antebraco, '')
  assert.ok(D.dicas.rj_levantar_cadeira.includes('m = 2')) })
t('2b textos cabem nos limites; perimetria corta para caber', () => {
  for (const [k, v] of Object.entries(D.textos)) assert.ok(v.length <= T.paTxLimit(k), k)
  const cur = {}, prev = {}
  for (const k of T.PA_PERIM_ORDER) { prev['perimetria/' + k] = 50; cur['perimetria/' + k] = 61.25 }
  const fp = T.paTextDrafts(T.paSummaryModel(cur, prev, {}), 'você').textos.frase_perimetria
  assert.ok(fp.length <= 300 && fp.endsWith('.'), fp.length) })
t('2b ida e volta da secao textos, depois do relatorio e antes do parecer', () => {
  const textos = { ...D.textos }, base = T.paTextosBase('o senhor', A2, CUR, PREV)
  const r = ok({ relatorio: 'x', parecer: 'p', textos, textosBase: base, tratamento: 'o senhor', compararCom: A2 }, ctx)
  assert.deepStrictEqual([...r.sections.map(s => s.tipo)], ['relatorio', 'textos', 'parecer', 'pdf'])
  const p = T.paReportSplit(r)
  assert.strictEqual(p.textosBase, base)
  for (const [k, v] of Object.entries(textos)) if (v) assert.strictEqual(p.textos[k], v)
  assert.ok(!('rj_flexao_antebraco' in p.textos)) })
t('2b so textos tambem grava (com pdf); vazio nao grava; base sozinha nao grava', () => {
  assert.deepStrictEqual([...ok({ textos: { destaque_1: 'a' }, tratamento: 'você' }).sections.map(s => s.tipo)], ['textos', 'pdf'])
  assert.strictEqual(ok({ textos: { destaque_1: '  ' }, textosBase: 'abcdef01', tratamento: 'você' }), null) })
t('2b limites e rotulo invalido', () => {
  ok({ textos: { resumo_titulo: 'a'.repeat(160), destaque_1: 'b'.repeat(300) } })
  assert.match(bad({ textos: { resumo_titulo: 'a'.repeat(161) } }), /Frase principal/)
  assert.match(bad({ textos: { rj_marcha_2min: 'b'.repeat(301) } }), /Rikli/)
  const r = ok({ textos: { destaque_1: 'a', xss: 'b', base: 'c' }, textosBase: 'nao-hex' })
  assert.deepStrictEqual(V(r.sections[0].itens), [{ rotulo: 'destaque_1', texto: 'a' }])
  const s = T.paReportSplit({ sections: [{ tipo: 'textos', itens: [{ rotulo: 'outro', texto: 'z' }, { rotulo: 'base', texto: 'ZZ' }, { rotulo: 'frase_bio', texto: 'ok' }] }] })
  assert.deepStrictEqual(V(s.textos), { frase_bio: 'ok' }); assert.strictEqual(s.textosBase, null) })
t('2b assinatura muda com medida, comparacao ou tratamento', () => {
  const b = T.paTextosBase('você', A2, CUR, PREV)
  assert.match(b, /^[0-9a-f]{8}$/)
  assert.strictEqual(T.paTextosBase('você', A2, { ...CUR }, { ...PREV }), b)
  assert.notStrictEqual(T.paTextosBase('você', A2, { ...CUR, 'perimetria/cintura': 88.9 }, PREV), b)
  assert.notStrictEqual(T.paTextosBase('você', A3, CUR, PREV), b)
  assert.notStrictEqual(T.paTextosBase('o senhor', A2, CUR, PREV), b)
  assert.notStrictEqual(T.paTextosBase('você', A2, CUR, { ...PREV, 'rikli_jones/marcha_2min': 101 }), b) })
t('2b aluno: bloco Resumo sem base, antes do parecer', () => {
  const r = ok({ parecer: 'p', textos: { resumo_titulo: 'T', destaque_1: 'D1', frase_bio: 'FB', rj_marcha_2min: 'RJ' }, textosBase: 'abcdef01', tratamento: 'você' })
  const b = T.myPaReportBlocks(r)
  assert.deepStrictEqual([...b.map(x => x.title)], ['Resumo da avaliação', 'Parecer do avaliador'])
  assert.deepStrictEqual(V(b[0].resumo), { titulo: 'T', destaques: ['D1'], frases: ['FB'], rikli: ['RJ'] })
  const h = T.myPaReportHtml(b)
  assert.ok(!/abcdef01|base|Configuração|Textos do relatório/.test(h)) })
t('2b aluno: rotulo fora da lista nao aparece', () => {
  const b = T.myPaReportBlocks({ sections: [{ tipo: 'textos', itens: [{ rotulo: 'xss', texto: 'NAO' }, { rotulo: 'base', texto: 'abcdef01' }] }] })
  assert.strictEqual(b.length, 0) })
t('2b escape de HTML nos textos (aluno e modal)', () => {
  const r = ok({ textos: { resumo_titulo: EVIL.slice(0, 150), destaque_1: EVIL, frase_rikli: EVIL, rj_levantar_cadeira: EVIL } })
  const h = T.myPaReportHtml(T.myPaReportBlocks(r))
  assert.ok(!/<img|<script/i.test(h)); assert.ok(h.includes('&lt;img src=x onerror=alert(1)&gt;'))
  const hm = T.paTextosHtml({ campos: { destaque_1: EVIL, rj_levantar_cadeira: EVIL }, aberto: true }, ['destaque_1', 'rj_levantar_cadeira'],
    { destaque_1: EVIL }, [EVIL])
  assert.ok(!/<img|<script/i.test(hm), 'tag crua no modal')
  assert.strictEqual((hm.match(/<\/textarea>/g) || []).length, 2)
  assert.ok(/<details class="pa-tx" id="pa-rv-textos" open/.test(hm)); assert.ok(hm.includes('2 preenchidos')) })
t('2b bytes UTF-8 com textos acentuados contam no limite total', () => {
  const textos = Object.fromEntries(T.PA_TX_ROTULOS.map(r => [r, 'ç'.repeat(T.paTxLimit(r))]))
  const r = ok({ textos })
  assert.ok(T.paReportBytes(r.sections) > 2 * 15 * 290)
  assert.match(bad({ textos, relatorio: 'ã'.repeat(27000) }), /60 KB/) })

// ── fase 2c: PDF da avaliacao (dados ficticios) ──
const OK = { nivel: 'ok', texto: 'dentro da referência' }, ALTO = { nivel: 'alto', texto: 'abaixo da referência' }
const selo = (s, t) => { const x = T.paRikliSelo(s, t); assert.ok(x.simbolo && x.texto, 'selo sem simbolo ou texto'); return x.texto }
t('2c selo: na referencia vence a tendencia', () => {
  for (const tend of [null, 'Melhorou muito', 'Melhorou', 'Manteve', 'Piorou']) assert.strictEqual(selo(OK, tend), 'Na referência')
  assert.strictEqual(selo(T.paRikliSituacao('levantar_cadeira', 20, 12, 17), null), 'Na referência')     // melhor que o esperado
  assert.strictEqual(selo(T.paRikliSituacao('levantar_caminhar', 4, 4.2, 6), 'Piorou'), 'Na referência') })
t('2c selo: abaixo da referencia mostra a tendencia que mudou', () => {
  assert.strictEqual(selo(ALTO, 'Melhorou muito'), 'Melhorou muito')
  assert.strictEqual(selo(ALTO, 'Melhorou'), 'Melhorou')
  assert.strictEqual(selo(ALTO, 'Piorou'), 'Piorou') })
t('2c selo: abaixo da referencia e manteve ou sem anterior -> ponto de atencao', () => {
  assert.strictEqual(selo(ALTO, 'Manteve'), 'Ponto de atenção')
  assert.strictEqual(selo(ALTO, null), 'Ponto de atenção')
  assert.strictEqual(selo(T.paRikliSituacao('levantar_caminhar', 7, 4.2, 6), null), 'Ponto de atenção') })
t('2c selo: sem referencia usa a tendencia, inclusive manteve; sem os dois, traco', () => {
  assert.strictEqual(selo(null, 'Manteve'), 'Manteve'); assert.strictEqual(selo(null, 'Melhorou'), 'Melhorou')
  assert.strictEqual(selo(null, 'Melhorou muito'), 'Melhorou muito'); assert.strictEqual(selo(null, 'Piorou'), 'Piorou')
  assert.strictEqual(selo(null, null), '—')
  assert.deepStrictEqual(V(T.paRikliSelo(null, 'Piorou')), { id: 'piorou', simbolo: '↓', texto: 'Piorou' })
  assert.deepStrictEqual(V(T.paRikliSelo(OK, null)), { id: 'ref', simbolo: '✓', texto: 'Na referência' }) })

const CUR_PDF = { 'antropometria/massa_corporal': 80, 'antropometria/estatura': 1.78, 'perimetria/cintura': 88, 'perimetria/quadril': 100,
  'adipometria/peitoral': 10, 'adipometria/axilar_media': 12, 'adipometria/tricipital': 11, 'adipometria/subescapular': 15,
  'adipometria/abdominal': 20, 'adipometria/suprailiaca': 16, 'adipometria/coxa': 14,
  'indices/gordura_jp7': 15.2, 'indices/massa_gorda': 12.16, 'indices/massa_livre': 67.84, 'indices/imc': 25.25, 'indices/rcq': 0.88,
  'rikli_jones/levantar_cadeira': 14, 'rikli_jones/marcha_2min': 90, 'rikli_jones/levantar_caminhar': 5 }
const PREV_PDF = { 'antropometria/massa_corporal': 82, 'perimetria/cintura': 91, 'perimetria/quadril': 101,
  'rikli_jones/levantar_cadeira': 14, 'rikli_jones/marcha_2min': 80 }
const modelo = (extra = {}) => T.paPdfModel({ aluno: 'Aluno Ficticio', a: { title: 'Avaliação ficticia', assessed_at: '2026-11-20', sex: 'M',
  age_at_assessment: 40, objetivo: 'Objetivo ficticio', avaliador: 'Avaliador Ficticio' }, cur: CUR_PDF, prev: PREV_PDF, prevDate: '2026-08-20',
  refs: { levantar_cadeira: { lo: 15, hi: 20 }, levantar_caminhar: { lo: 4, hi: 6 } }, sp: T.paReportSplit(null), ...extra })
const ids = secs => [...secs.map(s => s.id)]
t('2c secoes: omite o que nao tem dado e anexa a assinatura', () => {
  const s = T.paPdfSections(modelo())
  assert.deepStrictEqual(ids(s), ['capa', 'resumo', 'dobras', 'perimetria', 'rikli', 'fechamento'])
  assert.ok(s[s.length - 1].anexar, 'so assinatura deve ir na pagina anterior')
  const pages = T.paPdfPaginate(s)
  assert.ok(!pages.some(p => p.sec === 'fechamento'), 'assinatura ganhou pagina propria')
  assert.ok(pages[pages.length - 1].blocks.some(b => b.t === 'assinatura')) })
t('2c secoes: com parecer, metas e preparo o fechamento tem pagina', () => {
  const sp = T.paReportSplit(ok({ parecer: 'Parecer ficticio.\n\nSegundo paragrafo.', metas: [{ medida: 'Cintura', alvo: 'abaixo de 86 cm' }], preparo: 'Preparo ficticio.' }))
  const s = T.paPdfSections(modelo({ sp }))
  const f = s.find(x => x.id === 'fechamento')
  assert.ok(!f.anexar); assert.deepStrictEqual([...f.blocks.map(b => b.t)], ['abertura', 'parecer', 'parecer', 'duas', 'metodos', 'assinatura'])
  const duas = f.blocks.find(b => b.t === 'duas')
  assert.deepStrictEqual(V(duas.metas), [{ medida: 'Cintura', alvo: 'abaixo de 86 cm' }]); assert.deepStrictEqual(V(duas.preparo.itens), ['Preparo ficticio.'])
  assert.ok(T.paPdfPaginate(s).some(p => p.sec === 'fechamento')) })
t('2c rikli: selo por teste no modelo', () => {
  const r = modelo().rikli.rows
  const by = k => r.find(x => x.key === k).lados[0].selo.texto
  assert.strictEqual(by('levantar_cadeira'), 'Ponto de atenção')   // abaixo de 15 e manteve
  assert.strictEqual(by('marcha_2min'), 'Melhorou muito')          // sem referencia, +10 com m = 5
  assert.strictEqual(by('levantar_caminhar'), 'Na referência') })  // dentro de 4–6, sem anterior
t('2c rodape n/N em todas as paginas', () => {
  const pages = T.paPdfPaginate(T.paPdfSections(modelo()))
  const h = T.paPdfHtml(pages, { aluno: 'Aluno Ficticio', data: '2026-11-20' })
  const foots = h.match(/<footer class="apdf-foot">.*?<\/footer>/g)
  assert.strictEqual(foots.length, pages.length - 1)                  // capa sem rodape
  foots.forEach((f, i) => { assert.ok(f.includes(`<b>INFIT · ${i + 2}/${pages.length}</b>`), f)
    assert.ok(f.includes('Luan Galvão · Doutor em Ciências da Saúde · CREF 9544-G/GO'), f) })
  assert.strictEqual((h.match(/<section class="apdf-page/g) || []).length, pages.length) })
t('2c tabela longa continua na pagina seguinte sem perder linha', () => {
  const rows = Array.from({ length: 70 }, (_, i) => [{ txt: 'Linha ' + i }])
  const pages = T.paPdfPaginate([{ id: 'x', titulo: 'Teste', blocks: [{ t: 'tabela', titulo: 'Tab', cols: ['A'], num: [false], rows }] }])
  assert.ok(pages.length >= 3)
  const all = pages.flatMap(p => p.blocks.flatMap(b => b.rows.map(r => r[0].txt)))
  assert.deepStrictEqual([...all], rows.map(r => r[0].txt))
  assert.strictEqual(pages[0].titulo, 'Teste'); assert.strictEqual(pages[1].titulo, 'Teste (continuação)')
  assert.strictEqual(pages[1].blocks[0].titulo, 'Tab (continuação)')
  for (const p of pages) assert.ok(p.blocks.reduce((s, b) => s + T.paPdfBlockH(b), 0) <= T.PA_PDF_GEO.corpo + 0.01, 'pagina passou da altura') })
t('2c fator da medicao aumenta as paginas da secao', () => {
  const s = [{ id: 'x', titulo: 'T', blocks: Array.from({ length: 12 }, () => ({ t: 'paragrafo', titulo: '', texto: 'a'.repeat(300) })) }]
  const n1 = T.paPdfPaginate(s).length, n2 = T.paPdfPaginate(s, { fatores: { x: 1.8 } }).length
  assert.ok(n2 > n1, `${n1} -> ${n2}`) })
t('2c sem anterior: perimetria "novo", capa "Primeira avaliacao"', () => {
  const m = modelo({ prev: null, prevDate: null })
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(m)), { aluno: 'Aluno Ficticio', data: '2026-11-20' })
  assert.ok(h.includes('<span class="apdf-novo">novo</span>')); assert.ok(h.includes('1ª medida · 88 cm'))
  assert.ok(h.includes('Primeira avaliação')); assert.ok(!h.includes('Comparativo entre'))
  assert.strictEqual(m.capa.prevData, null) })
t('2c com anterior: capa com o comparativo e cabecalho com as datas', () => {
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo())), { aluno: 'Aluno Ficticio', data: '2026-11-20', prevData: '2026-08-20' })
  assert.ok(h.includes('Comparativo entre as avaliações de 20/08/2026 e 20/11/2026'))
  assert.ok(h.includes('<span>20 · 11 · 2026</span>'))
  assert.ok(h.includes('<span class="apdf-meta">Aluno Ficticio · 20/08 → 20/11/2026</span>'))
  assert.ok(h.includes('91 → 88 cm')) })
t('2c assinatura: constantes no fechamento; capa com o avaliador da avaliacao', () => {
  assert.deepStrictEqual(V(T.PA_PDF_ASSINATURA), { nome: 'Luan Galvão', titulo: 'Doutor em Ciências da Saúde', registro: 'CREF 9544-G/GO' })
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo())), {})
  const ass = h.slice(h.indexOf('<div class="apdf-ass">'))
  assert.ok(ass.startsWith('<div class="apdf-ass"><div class="apdf-ass-linha"></div><div class="apdf-ass-nome">Luan Galvão</div><div class="apdf-ass-av">Doutor em Ciências da Saúde · CREF 9544-G/GO</div>'), ass.slice(0, 200))
  // outro avaliador na avaliacao: a capa mostra o nome dele, sem o titulo e o CREF de quem assina
  assert.ok(h.includes('<div class="apdf-capa-av">Avaliador Ficticio</div>')); assert.ok(!h.includes('apdf-capa-avi'))
  const h2 = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo({ a: { assessed_at: '2026-11-20', avaliador: 'luan galvao' } }))), {})
  assert.ok(h2.includes('<div class="apdf-capa-avi">Doutor em Ciências da Saúde · CREF 9544-G/GO</div>'))
  const h3 = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo({ a: { assessed_at: '2026-11-20' } }))), {})
  assert.ok(h3.includes('<div class="apdf-capa-av">Luan Galvão</div>')) })
t('2c escape de HTML no PDF (nome, textos, metas e SVG)', () => {
  const sp = T.paReportSplit(ok({ parecer: EVIL, metas: [{ medida: EVIL.slice(0, 60), alvo: EVIL }], preparo: EVIL,
    textos: { resumo_titulo: EVIL, destaque_1: EVIL, frase_dobras: EVIL, rj_levantar_cadeira: EVIL } }))
  const m = T.paPdfModel({ aluno: EVIL, a: { title: EVIL, assessed_at: '2026-11-20', objetivo: EVIL, avaliador: EVIL }, cur: CUR_PDF, prev: PREV_PDF, sp })
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(m)), { aluno: EVIL, data: '2026-11-20' })
  assert.ok(!/<img src=x|<script|<\/textarea>/i.test(h), 'tag crua no PDF')
  const svg = T.paSvgGauge({ min: 0, max: 10, zonas: [{ ate: 5, cor: '"><b>' }, { cor: '#000' }], v: 4, prev: 6, unit: '<b>', aria: EVIL })
  assert.ok(!/<img|<script|<b>/i.test(svg)); assert.ok(svg.startsWith('<svg')) })
// ── 2c: Rikli & Jones com lado D e E (dados ficticios) ──
t('2c lados: chaves, base e negativo so na flexibilidade', () => {
  assert.deepStrictEqual(V(T.PA_RIKLI_LADOS), { flexao_antebraco: ['flexao_antebraco_d', 'flexao_antebraco_e'],
    sentar_alcancar: ['sentar_alcancar_d', 'sentar_alcancar_e'], alcancar_costas: ['alcancar_costas_d', 'alcancar_costas_e'] })
  assert.strictEqual(T.paRikliBase('sentar_alcancar_e'), 'sentar_alcancar'); assert.strictEqual(T.paRikliLado('sentar_alcancar_e'), 'E')
  assert.strictEqual(T.paRikliBase('preensao_d'), 'preensao_d'); assert.strictEqual(T.paRikliLado('levantar_cadeira'), null)
  for (const k of ['sentar_alcancar', 'alcancar_costas', 'sentar_alcancar_d', 'sentar_alcancar_e', 'alcancar_costas_d', 'alcancar_costas_e'])
    { assert.ok(T.paAllowsNegative('rikli_jones', k), k); assert.strictEqual(T.paNumFor('rikli_jones', k, '-3,5'), -3.5) }
  for (const k of ['flexao_antebraco_d', 'flexao_antebraco_e', 'levantar_cadeira'])
    { assert.ok(!T.paAllowsNegative('rikli_jones', k), k); assert.strictEqual(T.paNumFor('rikli_jones', k, '-1'), null) }
  assert.ok(!T.paAllowsNegative('perimetria', 'sentar_alcancar_d'))
  for (const k of ['flexao_antebraco_d', 'sentar_alcancar_e', 'alcancar_costas_d']) {
    assert.ok(T.PA_TX_ROTULOS.includes('rj_' + k)); assert.strictEqual(T.PA_RJ_MIN_DELTA[k], 2) } })
const CUR_LADOS = { ...CUR_PDF, 'rikli_jones/sentar_alcancar_d': -2, 'rikli_jones/sentar_alcancar_e': 3, 'rikli_jones/flexao_antebraco_d': 18,
  'rikli_jones/flexao_antebraco_e': 16, 'rikli_jones/alcancar_costas': -9 }
const PREV_LADOS = { ...PREV_PDF, 'rikli_jones/sentar_alcancar_d': -6, 'rikli_jones/sentar_alcancar_e': 3, 'rikli_jones/flexao_antebraco_d': 15 }
const REFS_LADOS = { sentar_alcancar_d: { lo: -0.5, hi: 5 }, sentar_alcancar_e: { lo: -0.5, hi: 5 }, flexao_antebraco_e: { lo: 16, hi: 22 } }
t('2c lados: D e E na mesma linha do teste, com referencia, tendencia e selo por lado', () => {
  const m = modelo({ cur: CUR_LADOS, prev: PREV_LADOS, refs: REFS_LADOS })
  const sa = m.rikli.rows.find(r => r.key === 'sentar_alcancar')
  assert.deepStrictEqual(V(sa.lados.map(l => [l.lado, l.cur, l.prev, l.tendencia, l.selo.texto])),
    [['D', -2, -6, 'Melhorou muito', 'Melhorou muito'], ['E', 3, 3, 'Manteve', 'Na referência']])
  const fl = m.rikli.rows.find(r => r.key === 'flexao_antebraco')
  assert.deepStrictEqual(V(fl.lados.map(l => [l.lado, l.tendencia, l.selo.texto])), [['D', 'Melhorou', 'Melhorou'], ['E', null, 'Na referência']])
  const ac = m.rikli.rows.find(r => r.key === 'alcancar_costas')            // avaliacao antiga: lado unico
  assert.deepStrictEqual(V(ac.lados.map(l => [l.lado, l.cur])), [[null, -9]])
  assert.ok(m.rikli.temLados)
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(m)), {})
  const tr = h.match(/<tr><td><div class="apdf-rj-n">Sentar e alcançar<\/div>.*?<\/tr>/)[0]
  assert.ok(tr.includes('<span class="apdf-lado">D</span><b>−2 cm</b>') || tr.includes('<span class="apdf-lado">D</span><b>-2 cm</b>'), tr)
  assert.ok(tr.includes('<span class="apdf-lado">E</span><b>3 cm</b>'), tr)
  assert.strictEqual((tr.match(/apdf-selo /g) || []).length, 2)
  assert.ok(h.includes('cada lado tem a sua referência e a sua tendência')) })
t('2c lados: lado tem prioridade sobre a chave antiga do mesmo teste', () => {
  const m = modelo({ cur: { ...CUR_LADOS, 'rikli_jones/sentar_alcancar': 1 }, prev: null })
  assert.deepStrictEqual(V(m.rikli.rows.find(r => r.key === 'sentar_alcancar').lados.map(l => l.lado)), ['D', 'E']) })
t('2c lados: textos rj_ por lado e frase geral conta resultados', () => {
  const d = T.paTextDrafts(T.paSummaryModel(CUR_LADOS, PREV_LADOS, { prevDate: '2026-08-20' }), 'você')
  assert.strictEqual(d.textos.rj_sentar_alcancar_d, 'Sentar e alcançar D.: de -6 cm para -2 cm (melhorou muito).')
  assert.ok(/^Flexão de antebraço D\. \(30 s\): de 15 repetições para 18 repetições \(melhorou\)\.$/.test(d.textos.rj_flexao_antebraco_d), d.textos.rj_flexao_antebraco_d)
  assert.ok(/resultados comparados\.$/.test(d.textos.frase_rikli), d.textos.frase_rikli) })

// ── 2c: passe visual (textos e dados ausentes) ──
t('2c resumo: mesmo verbo nao se repete na frase principal', () => {
  const cur = { 'indices/massa_livre': 60, 'indices/massa_gorda': 15 }, prev = { 'indices/massa_livre': 61, 'indices/massa_gorda': 17 }
  const d = T.paTextDrafts(T.paSummaryModel(cur, prev, {}), 'o senhor')
  assert.strictEqual(d.textos.resumo_titulo, 'O senhor perdeu 1 kg de massa magra e 2 kg de gordura.')
  const d2 = T.paTextDrafts(T.paSummaryModel({ ...cur, 'indices/massa_livre': 62 }, prev, {}), 'o senhor')
  assert.strictEqual(d2.textos.resumo_titulo, 'O senhor ganhou 1 kg de massa magra e perdeu 2 kg de gordura.') })
t('2c faixa de gordura: texto sem parenteses duplos', () => {
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo())), {})
  assert.ok(h.includes('✓ dentro da faixa de 13 a 24%')); assert.ok(!h.includes('(13–24%)'))
  assert.ok(h.includes('Onde você está · % de gordura, faixa de 13 a 24%'))
  const sp = T.paReportSplit(ok({ tratamento: 'a senhora', parecer: 'x' }))
  assert.ok(T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo({ sp }))), {}).includes('Onde a senhora está')) })
t('2c dado ausente: sem cartao inventado e sem caixa da balanca', () => {
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo())), {})
  assert.ok(!h.includes('Metabolismo de repouso')); assert.ok(!h.includes('Idade corporal')); assert.ok(!h.includes('Bioimpedância'))
  assert.ok(!h.includes('O que está por trás'))                         // sem massa livre e gorda anteriores
  const cur = { ...CUR_PDF, 'bioimpedancia/gordura_pct': 22, 'bioimpedancia/gasto_repouso': 1650 }
  const hb = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo({ cur }))), {})
  assert.ok(hb.includes('Metabolismo de repouso')); assert.ok(!hb.includes('Idade corporal')); assert.ok(!hb.includes('Gordura visceral ·'))
  assert.ok(hb.includes('Por que a bioimpedância mostra um % de gordura diferente do das dobras?'))
  const prev = { ...PREV_PDF, 'indices/massa_livre': 66, 'indices/massa_gorda': 14 }
  const hp = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo({ prev }))), {})
  assert.ok(hp.includes('O que está por trás do Δ na balança')); assert.ok(hp.includes('+1,84 kg')); assert.ok(hp.includes('−1,84 kg')) })
t('2c rikli: bloco "N de M", caminhada de 6 min e situacao', () => {
  const m = modelo()
  assert.strictEqual(m.rikli.naRef, 1); assert.strictEqual(m.rikli.comRef, 2)
  assert.strictEqual(m.rikli.seisMin, 'Não realizado nas duas avaliações')
  assert.strictEqual(modelo({ prev: null }).rikli.seisMin, 'Não realizado nesta avaliação')
  assert.strictEqual(modelo({ cur: { ...CUR_PDF, 'rikli_jones/caminhada_6min': 500 } }).rikli.seisMin, null)
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(m)), {})
  assert.ok(h.includes('<b>1</b><span>de 2 testes já está na referência para a idade</span>'))
  assert.ok(h.includes('≥ 15')); assert.ok(h.includes('≤ 6'))
  assert.ok(h.includes('apdf-selo-ref" title="✓ Na referência">✓ Na referência'))
  assert.ok(h.includes('apdf-selo-atencao" title="! Ponto de atenção">! Ponto de atenção'))
  // setas em SVG inline (nao dependem da fonte); nenhum ↑ ↓ como texto fora do title
  const mm = h.match(/apdf-selo-melhorou_muito" title="↑↑ Melhorou muito">(.*?)<\/span>/)[1]
  assert.strictEqual((mm.match(/<svg class="apdf-seta"/g) || []).length, 2); assert.ok(mm.endsWith(' Melhorou muito'))
  assert.ok(!/[↑↓]/.test(h.replace(/title="[^"]*"/g, ''))) })
t('2c cabecalhos das secoes e capa sem rodape', () => {
  const sp = T.paReportSplit(ok({ parecer: 'Parecer ficticio.', metas: [{ medida: 'Cintura', alvo: '86 cm' }] }))
  const cur = { ...CUR_PDF, 'bioimpedancia/gordura_pct': 22 }
  const pages = T.paPdfPaginate(T.paPdfSections(modelo({ sp, cur })))
  const h = T.paPdfHtml(pages, {})
  const hs = [...h.matchAll(/<h2 class="apdf-h">([^<]*)<\/h2>/g)].map(x => x[1])
  for (const x of ['Resumo da avaliação', 'Composição corporal · Dobras cutâneas', 'Composição corporal · Bioimpedância',
    'Perimetria e saúde', 'Aptidão funcional · Rikli &amp; Jones', 'Parecer e metas']) assert.ok(hs.includes(x), x)
  const capa = h.slice(0, h.indexOf('</section>'))
  assert.ok(!capa.includes('apdf-foot')); assert.ok(capa.includes('Relatório de avaliação física'))
  assert.ok(h.includes('Métodos: dobras cutâneas')); assert.ok(h.includes('Parecer do avaliador')) })

t('2c indicadores em linhas: nome e faixa, regua, valor com antes e rotulo curto', () => {
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(modelo())), {})
  const ind = h.slice(h.indexOf('<div class="apdf-ind">'), h.indexOf('</div></div></div></div>', h.indexOf('<div class="apdf-ind">')))
  assert.ok(ind.includes('<div class="apdf-ind-n">IMC</div><div class="apdf-ind-f">Adequado: 18,5 a 24,9 (OMS)</div>'), ind.slice(0, 300))
  assert.ok(/<div class="apdf-ind-v">[^<]+<small>(antes [^<]+|primeira medida)<\/small><\/div>/.test(ind), ind.slice(ind.indexOf('apdf-ind-dir'), ind.indexOf('apdf-ind-dir') + 300))
  assert.ok(!/\(OMS: |\(≥ |\(< /.test(ind.replace('(OMS)', '')), 'rotulo com a faixa')
  assert.strictEqual(T._paPdfIndRotulo({ nivel: 'ok', texto: 'peso normal (OMS: 18,5–24,9)' }), 'Peso normal')
  assert.strictEqual(T._paPdfIndRotulo({ nivel: 'alto', texto: 'risco aumentado (≥ 0,90)' }), 'Risco aumentado')
  assert.strictEqual(T._paPdfIndRotulo({ nivel: 'ok', texto: 'até 1,25' }), 'Adequado')
  assert.strictEqual(T._paPdfIndRotulo({ nivel: 'alto', texto: 'acima de 1,25' }), 'Risco aumentado')
  assert.strictEqual(T._paPdfIndRotulo({ nivel: null, texto: 'informe o sexo para classificar' }), 'Sem classificação')
  assert.strictEqual(T._paPdfIndFaixa('rcq', 'F'), 'Adequado: abaixo de 0,85')
  assert.strictEqual(T.paPdfBlockH({ t: 'indicadores', itens: [1, 2, 3, 4] }), 58) })

t('2c aviso do PDF: assinatura dos textos salvos x medidas salvas', () => {
  const cur = [{ grp: 'antropometria', key: 'massa_corporal', value: 80 }, { grp: 'perimetria', key: 'cintura', value: 88.5 },
    { grp: 'indices', key: 'imc', value: 25.25 }, { grp: 'perimetria', key: 'medida_livre', value: 12 },   // personalizada: fora da conta
    { grp: 'rikli_jones', key: 'sentar_alcancar_d', value: -2.5 }, { grp: 'perimetria', key: 'quadril', value: null }]
  const prev = [{ grp: 'antropometria', key: 'massa_corporal', value: 82 }, { grp: 'perimetria', key: 'medida_livre', value: 11 }]
  const ID = '11111111-2222-4333-8444-555555555555'
  // como a tela "Dados" calcula: medidas do catalogo + indices; a comparada inteira
  const tela = T.paTextosBase('o senhor', ID, { 'antropometria/massa_corporal': 80, 'perimetria/cintura': 88.5, 'indices/imc': 25.25,
    'rikli_jones/sentar_alcancar_d': -2.5 }, { 'antropometria/massa_corporal': 82, 'perimetria/medida_livre': 11 })
  assert.strictEqual(T.paPdfTextosBaseAtual(cur, prev, 'o senhor', ID), tela)
  assert.strictEqual(T.paPdfTextosBaseAtual(cur, null, null, null), T.paTextosBase('você', '', { 'antropometria/massa_corporal': 80,
    'perimetria/cintura': 88.5, 'indices/imc': 25.25, 'rikli_jones/sentar_alcancar_d': -2.5 }, null))
  const sp = b => ({ textos: { resumo_titulo: 'Texto ficticio' }, textosBase: b })
  assert.strictEqual(T.paPdfTextosDesatualizados(sp(tela), tela), false)                                      // mesma base
  assert.strictEqual(T.paPdfTextosDesatualizados(sp(tela), T.paPdfTextosBaseAtual(cur, prev, 'a senhora', ID)), true)   // outro tratamento
  assert.strictEqual(T.paPdfTextosDesatualizados(sp(tela), T.paPdfTextosBaseAtual(cur.map(m => m.key === 'cintura' ? { ...m, value: 87 } : m), prev, 'o senhor', ID)), true)
  assert.strictEqual(T.paPdfTextosDesatualizados({ textos: {}, textosBase: tela }, 'outra'), false)         // sem textos: nao pergunta
  assert.strictEqual(T.paPdfTextosDesatualizados({ textos: { resumo_titulo: '  ' }, textosBase: tela }, 'outra'), false)
  assert.strictEqual(T.paPdfTextosDesatualizados({ textos: { resumo_titulo: 'x' }, textosBase: null }, 'outra'), false)
  assert.strictEqual(T.paPdfTextosDesatualizados(null, 'outra'), false)
  assert.strictEqual(T.PA_PDF_AVISO_TEXTOS, 'Os textos do relatório foram gerados com outros números ou outro tratamento. Gerar o PDF mesmo assim?') })

// ── fase 2d: visao do aluno ──
const ID_A = '11111111-1111-4111-8111-111111111111', ID_B = '22222222-2222-4222-8222-222222222222', ID_C = '33333333-3333-4333-8333-333333333333'
const pubA = { id: ID_A, kind: 'fisica', assessed_at: '2026-09-01', created_at: '2026-09-01T10:00:00Z', published_at: '2026-09-02T10:00:00Z' }
const pubB = { id: ID_B, kind: 'fisica', assessed_at: '2026-11-20', created_at: '2026-11-20T10:00:00Z', published_at: '2026-11-21T10:00:00Z' }
const listaAluno = [pubB, pubA]   // C (rascunho) nao vem: a RLS so entrega as publicadas
const rel2d = cmp => T.paReportMerge({ textos: { resumo_titulo: 'Você perdeu 4,3 cm de cintura (de 97,3 para 93 cm).', frase_perimetria: 'Cintura de 97,3 para 93 cm.' },
  textosBase: 'abcd1234', parecer: 'Parecer ficticio do avaliador.', metas: [{ medida: 'Cintura', alvo: 'abaixo de 90 cm' }],
  preparo: 'Preparo ficticio.', tratamento: 'você', compararCom: cmp })
t('2d aluno: comparacao que ele nao ve esconde os textos; parecer, metas e preparo ficam', () => {
  const v = T.myPaVisao(rel2d(ID_C), listaAluno, pubB)
  assert.deepStrictEqual(V(v), { estado: 'indisponivel', textosOk: false, alvoId: null })
  const blocos = T.myPaReportBlocks(T.myPaFiltrarRelatorio(rel2d(ID_C), v.textosOk))
  assert.ok(!blocos.some(b => b.resumo)); assert.strictEqual(blocos.length, 3)
  const h = T.myPaReportHtml(blocos)
  assert.ok(!h.includes('97,3')); assert.ok(h.includes('Parecer ficticio do avaliador.')); assert.ok(h.includes('abaixo de 90 cm')); assert.ok(h.includes('Preparo ficticio.'))
  // rascunho que por acaso esteja na lista: tambem esconde
  const comRascunho = [...listaAluno, { id: ID_C, kind: 'fisica', assessed_at: '2026-10-01', published_at: null }]
  assert.strictEqual(T.myPaVisao(rel2d(ID_C), comRascunho, pubB).textosOk, false) })
t('2d aluno: comparacao publicada mostra os textos; nenhuma tambem; sem configuracao esconde', () => {
  const ok = T.myPaVisao(rel2d(ID_A), listaAluno, pubB)
  assert.deepStrictEqual(V(ok), { estado: 'ok', textosOk: true, alvoId: ID_A })
  const h = T.myPaReportHtml(T.myPaReportBlocks(T.myPaFiltrarRelatorio(rel2d(ID_A), ok.textosOk)))
  assert.ok(h.includes('Você perdeu 4,3 cm de cintura (de 97,3 para 93 cm).'))
  assert.deepStrictEqual(V(T.myPaVisao(rel2d('nenhuma'), listaAluno, pubB)), { estado: 'nenhuma', textosOk: true, alvoId: null })
  const pad = T.myPaVisao(T.paReportMerge({ parecer: 'p' }), listaAluno, pubB)
  assert.deepStrictEqual(V(pad), { estado: 'padrao', textosOk: false, alvoId: ID_A })            // compara com a publicada anterior
  assert.deepStrictEqual(V(T.myPaVisao(null, [pubA], pubA)), { estado: 'padrao', textosOk: false, alvoId: null })
  assert.strictEqual(T.myPaFiltrarRelatorio(null, false), null) })
t('2d aluno: PDF sem os textos e sem a anterior nao tem nenhum numero da C', () => {
  const C = { 'perimetria/cintura': 97.3, 'antropometria/massa_corporal': 86.4 }
  const curB = { 'perimetria/cintura': 93, 'antropometria/massa_corporal': 84 }
  const v = T.myPaVisao(rel2d(ID_C), listaAluno, pubB)
  let sp = T.paReportSplit(rel2d(ID_C)); if (!v.textosOk) sp = { ...sp, textos: {}, textosBase: null }
  const hAluno = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(T.paPdfModel({ aluno: 'Aluno Ficticio', a: { assessed_at: '2026-11-20', sex: 'M' }, cur: curB, prev: null, sp }))), {})
  for (const x of ['97,3', '86,4', 'de 97,3']) assert.ok(!hAluno.includes(x), x)
  assert.ok(hAluno.includes('Parecer ficticio do avaliador.')); assert.ok(hAluno.includes('Primeira avaliação'))
  // o personal (com a C) ve a comparacao e os textos
  const hPers = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(T.paPdfModel({ aluno: 'Aluno Ficticio', a: { assessed_at: '2026-11-20', sex: 'M' }, cur: curB, prev: C,
    prevDate: '2026-10-01', sp: T.paReportSplit(rel2d(ID_C)) }))), {})
  assert.ok(hPers.includes('97,3')) })
t('2d aluno: botao Baixar PDF so em avaliacao fisica publicada com medidas', () => {
  assert.strictEqual(T.myPaItemModel({ ...pubB, _savedCount: 3 }).pdf, true)
  assert.strictEqual(T.myPaItemModel({ ...pubB, _savedCount: 0, _hasReport: true }).pdf, false)
  assert.strictEqual(T.myPaItemModel({ ...pubB, published_at: null, _savedCount: 3 }).pdf, false)
  assert.strictEqual(T.myPaItemModel({ ...pubB, kind: 'exame_sangue', _savedCount: 3 }).pdf, false) })

t('2c nome do arquivo sem caracteres proibidos', () => {
  assert.strictEqual(T.paPdfFileTitle('Aluno/Fict:icio', '2026-11-20'), 'Avaliacao fisica - Aluno-Fict-icio - 20-11-2026')
  assert.strictEqual(T.paPdfFileTitle('', null), 'Avaliacao fisica - Aluno') })

// ── Fase 3c: pagina "Registro fotografico" (ids ficticios; as imagens sao blob: no app) ──
const FT = i => `f${i}f${i}f${i}f${i}-0000-4000-8000-00000000000${i}`.slice(0, 36)
const fotosCur = [{ id: FT(1), pose: 'frente', created_at: '2026-11-20' }, { id: FT(2), pose: 'lado_direito', created_at: '2026-11-20' },
  { id: FT(3), pose: 'costas', created_at: '2026-11-20' }, { id: FT(4), pose: 'lado_esquerdo', created_at: '2026-11-20' }]
const fotosPrev = [{ id: FT(5), pose: 'frente', created_at: '2026-08-20' }, { id: FT(6), pose: 'costas', created_at: '2026-08-20' }]
const comFotos = (fm) => { const m = modelo(); m.fotos = fm; return m }
t('3c fotos: secao antes do fechamento, numa pagina so', () => {
  const s = T.paPdfSections(comFotos(T.paFotosPdfModel(fotosCur, fotosPrev, '2026-11-20', '2026-08-20')))
  assert.deepStrictEqual(ids(s), ['capa', 'resumo', 'dobras', 'perimetria', 'rikli', 'fotos', 'fechamento'])
  const pages = T.paPdfPaginate(s)
  assert.strictEqual(pages.filter(p => p.sec === 'fotos').length, 1)
  assert.strictEqual(pages.find(p => p.sec === 'fotos').titulo, 'Registro fotográfico') })
t('3c fotos: grade 2x2 na ordem, anterior | atual, pose acima e data embaixo', () => {
  const fm = T.paFotosPdfModel(fotosCur, fotosPrev, '2026-11-20', '2026-08-20')
  const urls = Object.fromEntries([1, 2, 3, 4, 5, 6].map(i => [FT(i), 'blob:https://app.test/' + i]))
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(comFotos(fm))), { fotos: urls })
  const pg = h.slice(h.indexOf('data-sec="fotos"'), h.indexOf('data-sec="fechamento"'))
  assert.strictEqual((pg.match(/class="apdf-foto-cel"/g) || []).length, 4)
  const ordem = ['Frente', 'Lado direito', 'Costas', 'Lado esquerdo'].map(x => pg.indexOf(`<div class="apdf-sub">${x}</div>`))
  assert.ok(ordem.every((v, i) => v > 0 && (i === 0 || v > ordem[i - 1])), String(ordem))
  assert.ok(!pg.includes('apdf-foto-um'))
  assert.ok(pg.includes('src="blob:https://app.test/5"') && pg.includes('src="blob:https://app.test/1"'))
  assert.ok(pg.indexOf('blob:https://app.test/5') < pg.indexOf('blob:https://app.test/1'), 'anterior antes da atual')
  assert.ok(pg.includes('<b>Anterior</b> · 20/08/2026') && pg.includes('<b>Atual</b> · 20/11/2026'))
  assert.strictEqual((pg.match(/Sem foto/g) || []).length, 2)   // lado direito e esquerdo sem anterior
  assert.ok(!pg.includes('data-foto=')) })
t('3c fotos: sem comparacao, uma foto por celula; imagem que nao baixou vira aviso', () => {
  const fm = T.paFotosPdfModel(fotosCur.slice(0, 2), [], '2026-11-20', null)
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(comFotos(fm))), { fotos: { [FT(1)]: 'blob:https://app.test/1' } })
  const pg = h.slice(h.indexOf('data-sec="fotos"'), h.indexOf('data-sec="fechamento"'))
  assert.strictEqual((pg.match(/apdf-foto-um/g) || []).length, 4)
  assert.ok(!pg.includes('Anterior') && pg.includes('20/11/2026'))
  assert.ok(pg.includes('Foto indisponível'))           // a do lado direito nao veio em ctx.fotos
  assert.strictEqual((pg.match(/Sem foto/g) || []).length, 2) })
t('3c fotos: sem fotos atuais nao ha pagina; sem m.fotos tambem nao', () => {
  assert.ok(!ids(T.paPdfSections(comFotos(T.paFotosPdfModel([], fotosPrev, '2026-11-20', '2026-08-20')))).includes('fotos'))
  assert.ok(!ids(T.paPdfSections(modelo())).includes('fotos')) })
t('3c fotos: id fora do padrao nao vira img; src passa por escHtml', () => {
  const fm = { comPrev: false, celulas: [{ pose: 'frente', titulo: 'Frente', anterior: null, atual: { id: FT(1), data: '2026-11-20' } }] }
  const h = T.paPdfHtml(T.paPdfPaginate(T.paPdfSections(comFotos(fm))), { fotos: { [FT(1)]: 'blob:x"><script>' } })
  assert.ok(!h.includes('<script>') && h.includes('blob:x&quot;&gt;&lt;script&gt;')) })

console.log(`${n - fail}/${n} testes OK`)
process.exit(fail ? 1 : 0)
