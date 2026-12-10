// Testes das fotos da avaliacao (fase 3) e da remocao por bucket da Guarda de dados.
// Somente dados ficticios e imagens geradas aqui (bytes montados no teste, nenhuma foto real).
// Uso, na raiz do repositorio: node tests/pa-fotos.test.js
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
  block('pa-fotos-pure'), block('ret-pure'),
  `;({ PA_FOTO_BUCKET, PA_FOTO_MAX_PX, PA_FOTO_QUALIDADES, PA_FOTO_MAX_BYTES, PA_FOTO_MAX_POR, PA_FOTO_AUTORIZOU, PA_FOTO_POSES, PA_FOTO_GRADE,
     paFotoPoseLabel, paFotoDims, paFotoPath, paFotoCheckFile, paJpegTemExif, paFotosLista, paFotosPdfModel,
     RET_GROUPS, RET_BUCKETS, retBucketFor, retArquivosPorBucket, retentionGroups, retentionItemModel, retPurgeSummary })`,
].join('\n')
const T = vm.runInNewContext(src, {})
const V = x => JSON.parse(JSON.stringify(x))

let n = 0, fail = 0
function t(name, fn) { n++; try { fn() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

const P = '11111111-1111-4111-8111-111111111111', S = '22222222-2222-4222-8222-222222222222'
const A = '33333333-3333-4333-8333-333333333333', B = '44444444-4444-4444-8444-444444444444'
const F = i => `f${i}f${i}f${i}f${i}-0000-4000-8000-00000000000${i}`.slice(0, 36)

// ── Imagens geradas: JPEGs montados byte a byte (cabecalhos), sem nenhuma foto ──
const seg = (marker, payload) => [0xFF, marker, ((payload.length + 2) >> 8) & 255, (payload.length + 2) & 255, ...payload]
const ascii = s => [...s].map(c => c.charCodeAt(0))
const SOI = [0xFF, 0xD8], SOS = [0xFF, 0xDA, 0, 8, 1, 1, 0, 0, 63, 0], EOI = [0xFF, 0xD9]
const jfif = seg(0xE0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
const exif = seg(0xE1, [...ascii('Exif'), 0, 0, 0x4D, 0x4D, 0, 42, 0, 0, 0, 8])
const xmp = seg(0xE1, [...ascii('http://ns.adobe.com/xap/1.0/'), 0, ...ascii('<x/>')])
const dqt = seg(0xDB, [0, ...new Array(64).fill(1)])
const jpeg = (...partes) => new Uint8Array([...SOI, ...partes.flat(), ...SOS, 0x12, 0x34, ...EOI])

t('EXIF: JPEG como o canvas gera (JFIF, sem EXIF) passa', () => {
  assert.strictEqual(T.paJpegTemExif(jpeg(jfif, dqt)), false) })
t('EXIF: JPEG de camera (APP1 Exif) e detectado, mesmo depois de outros blocos', () => {
  assert.strictEqual(T.paJpegTemExif(jpeg(exif, dqt)), true)
  assert.strictEqual(T.paJpegTemExif(jpeg(jfif, dqt, exif)), true) })
t('EXIF: APP1 que nao e Exif (XMP) nao conta; o que vem depois da imagem nao e lido', () => {
  assert.strictEqual(T.paJpegTemExif(jpeg(jfif, xmp)), false)
  const depois = new Uint8Array([...SOI, ...jfif, ...SOS, 0, ...exif, ...EOI])
  assert.strictEqual(T.paJpegTemExif(depois), false) })
t('EXIF: nao JPEG (PNG gerado) ou bytes vazios = null', () => {
  assert.strictEqual(T.paJpegTemExif(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 13, 10, 26, 10])), null)
  assert.strictEqual(T.paJpegTemExif(new Uint8Array([])), null)
  assert.strictEqual(T.paJpegTemExif(null), null) })

t('tamanho: lado maior vira 1600, proporcao mantida (paisagem e retrato)', () => {
  assert.deepStrictEqual(V(T.paFotoDims(4000, 3000)), { w: 1600, h: 1200 })
  assert.deepStrictEqual(V(T.paFotoDims(3024, 4032)), { w: 1200, h: 1600 })
  assert.deepStrictEqual(V(T.paFotoDims(1600, 1600)), { w: 1600, h: 1600 }) })
t('tamanho: imagem pequena nao aumenta; medida invalida = null', () => {
  assert.deepStrictEqual(V(T.paFotoDims(800, 600)), { w: 800, h: 600 })
  assert.strictEqual(T.paFotoDims(0, 600), null); assert.strictEqual(T.paFotoDims('x', 10), null)
  assert.deepStrictEqual(V(T.paFotoDims(10000, 3)), { w: 1600, h: 1 }) })
t('tamanho: em 2000 medidas geradas, nunca passa de 1600 nem de 1 a menos', () => {
  let seed = 7
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  for (let i = 0; i < 2000; i++) {
    const w = 1 + Math.floor(rnd() * 9000), h = 1 + Math.floor(rnd() * 9000), d = T.paFotoDims(w, h)
    assert.ok(d.w >= 1 && d.h >= 1 && Math.max(d.w, d.h) <= 1600, `${w}x${h} -> ${d.w}x${d.h}`)
    if (Math.max(w, h) > 1600) assert.strictEqual(Math.max(d.w, d.h), 1600)
  } })
t('qualidade JPEG comeca em 0,82; limite 3 MB e 8 por avaliacao (como no banco)', () => {
  assert.strictEqual(T.PA_FOTO_QUALIDADES[0], 0.82); assert.strictEqual(T.PA_FOTO_MAX_BYTES, 3145728)
  assert.strictEqual(T.PA_FOTO_MAX_POR, 8); assert.strictEqual(T.PA_FOTO_MAX_PX, 1600)
  assert.strictEqual(T.PA_FOTO_BUCKET, 'assessment-photos')
  assert.strictEqual(T.PA_FOTO_AUTORIZOU, 'O aluno autorizou (termo em papel)') })

t('caminho: 4 ids no padrao do banco; id invalido = null', () => {
  assert.strictEqual(T.paFotoPath(P, S, A, F(1)), `${P}/${S}/${A}/${F(1)}.jpg`)
  assert.ok(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(T.paFotoPath(P, S, A, F(1))))
  assert.strictEqual(T.paFotoPath(P, S, A, 'x'), null); assert.strictEqual(T.paFotoPath(P, null, A, F(1)), null)
  assert.strictEqual(T.paFotoPath(P.toUpperCase(), S, A, F(1)), `${P}/${S}/${A}/${F(1)}.jpg`) })
t('arquivo escolhido: imagem ok; PDF, vazio, grande demais e sem tipo', () => {
  assert.strictEqual(T.paFotoCheckFile({ type: 'image/jpeg', size: 5e6, name: 'a.jpg' }), null)
  assert.strictEqual(T.paFotoCheckFile({ type: 'image/png', size: 10, name: 'a.png' }), null)
  assert.strictEqual(T.paFotoCheckFile({ type: '', size: 10, name: 'IMG_1.HEIC' }), null)
  assert.strictEqual(T.paFotoCheckFile({ type: 'application/pdf', size: 10, name: 'a.pdf' }), 'Escolha um arquivo de imagem.')
  assert.strictEqual(T.paFotoCheckFile({ type: '', size: 10, name: 'a.txt' }), 'Escolha um arquivo de imagem.')
  assert.strictEqual(T.paFotoCheckFile({ type: 'image/jpeg', size: 0 }), 'O arquivo está vazio.')
  assert.strictEqual(T.paFotoCheckFile({ type: 'image/jpeg', size: 41 * 1024 * 1024 }), 'A imagem passa de 40 MB.')
  assert.strictEqual(T.paFotoCheckFile(null), 'Escolha a foto.') })

t('poses: rotulos e grade do PDF (frente, lado direito, costas, lado esquerdo)', () => {
  assert.deepStrictEqual(V(T.PA_FOTO_GRADE), ['frente', 'lado_direito', 'costas', 'lado_esquerdo'])
  assert.strictEqual(T.paFotoPoseLabel('lado_esquerdo'), 'Lado esquerdo'); assert.strictEqual(T.paFotoPoseLabel('xyz'), 'Foto') })
t('lista do modal: ordem das poses, mais nova primeiro, descarta id invalido', () => {
  const l = T.paFotosLista([
    { id: F(1), pose: 'outra', created_at: '2026-12-01T10:00:00Z', file_path: 'a' },
    { id: F(2), pose: 'costas', created_at: '2026-12-01T10:00:00Z', file_path: 'b' },
    { id: F(3), pose: 'frente', created_at: '2026-12-01T09:00:00Z', file_path: 'c' },
    { id: F(4), pose: 'frente', created_at: '2026-12-02T09:00:00Z', file_path: 'd' },
    { id: 'x', pose: 'frente' }])
  assert.deepStrictEqual(V(l.map(f => [f.id, f.titulo, f.data])), [[F(4), 'Frente', '2026-12-02'], [F(3), 'Frente', '2026-12-01'],
    [F(2), 'Costas', '2026-12-01'], [F(1), 'Outra', '2026-12-01']]) })

const cur = [{ id: F(1), pose: 'frente', created_at: '2026-12-01' }, { id: F(2), pose: 'frente', created_at: '2026-12-02' },
  { id: F(3), pose: 'costas', created_at: '2026-12-01' }, { id: F(4), pose: 'outra', created_at: '2026-12-01' }]
const prev = [{ id: F(5), pose: 'frente', created_at: '2026-09-01' }, { id: F(6), pose: 'lado_esquerdo', created_at: '2026-09-01' }]
t('PDF: grade 2x2 na ordem, foto mais nova da pose, anterior | atual', () => {
  const m = V(T.paFotosPdfModel(cur, prev, '2026-12-01', '2026-09-01'))
  assert.strictEqual(m.comPrev, true)
  assert.deepStrictEqual(m.celulas.map(c => c.pose), ['frente', 'lado_direito', 'costas', 'lado_esquerdo'])
  assert.deepStrictEqual(m.celulas[0], { pose: 'frente', titulo: 'Frente', anterior: { id: F(5), data: '2026-09-01' }, atual: { id: F(2), data: '2026-12-01' } })
  assert.strictEqual(m.celulas[1].atual, null); assert.strictEqual(m.celulas[3].atual, null)
  assert.deepStrictEqual(m.celulas[3].anterior, { id: F(6), data: '2026-09-01' }) })
t('PDF: sem comparacao, so as atuais; "outra" nao entra na grade', () => {
  const m = V(T.paFotosPdfModel(cur, prev, '2026-12-01', null))
  assert.strictEqual(m.comPrev, false); assert.ok(m.celulas.every(c => c.anterior === null))
  assert.ok(!JSON.stringify(m).includes(F(4))) })
t('PDF: sem foto atual na grade = sem pagina (mesmo com anteriores)', () => {
  assert.strictEqual(T.paFotosPdfModel([], prev, '2026-12-01', '2026-09-01'), null)
  assert.strictEqual(T.paFotosPdfModel([{ id: F(4), pose: 'outra' }], prev, '2026-12-01', '2026-09-01'), null)
  assert.strictEqual(T.paFotosPdfModel(null, null, null, null), null) })

// ── Guarda de dados: bucket de cada arquivo ──
t('bucket: a coluna purge_files.bucket vale mais que o motivo', () => {
  assert.strictEqual(T.retBucketFor({ bucket: 'assessment-photos', reason: 'arquivo_orfao' }), 'assessment-photos')
  assert.strictEqual(T.retBucketFor({ bucket: 'physical-assessments', reason: 'foto_solta' }), 'physical-assessments') })
t('bucket: sem a coluna, pelo motivo; bucket desconhecido ou sem nada = null', () => {
  assert.strictEqual(T.retBucketFor({ reason: 'foto_solta' }), 'assessment-photos')
  assert.strictEqual(T.retBucketFor({ reason: 'arquivo_orfao' }), 'physical-assessments')
  assert.strictEqual(T.retBucketFor({ bucket: 'avatars', reason: 'foto_solta' }), null)
  assert.strictEqual(T.retBucketFor({ reason: 'vencido' }), null); assert.strictEqual(T.retBucketFor(null), null)
  assert.deepStrictEqual(V(T.RET_BUCKETS), ['physical-assessments', 'assessment-photos']) })
t('remocao agrupada: cada caminho no seu bucket, sem repetir, desconhecido ignorado', () => {
  const pdf1 = `${P}/${S}/${A}.pdf`, f1 = `${P}/${S}/${A}/${F(1)}.jpg`, f2 = `${P}/${S}/${A}/${F(2)}.jpg`
  const r = V(T.retArquivosPorBucket([
    { file_path: pdf1, bucket: 'physical-assessments' }, { file_path: f1, bucket: 'assessment-photos', reason: 'arquivo_orfao' },
    { file_path: f2, reason: 'foto_solta' }, { file_path: f2, reason: 'foto_solta' },
    { file_path: 'x/y.jpg', bucket: 'avatars' }, { file_path: '', reason: 'foto_solta' }, null]))
  assert.deepStrictEqual(r.grupos, { 'physical-assessments': [pdf1], 'assessment-photos': [f1, f2] })
  assert.strictEqual(r.ignorados, 3) })
t('Guarda: grupo "Fotos soltas" so com caminho; titulo e arquivo no item', () => {
  const g = V(T.retentionGroups([{ reason: 'foto_solta', file_path: 'b/2.jpg' }, { reason: 'foto_solta', file_path: 'a/1.jpg' },
    { reason: 'foto_solta', file_path: null }, { reason: 'arquivo_orfao', file_path: 'p.pdf' }]))
  assert.deepStrictEqual(g.foto_solta.map(r => r.file_path), ['a/1.jpg', 'b/2.jpg']); assert.strictEqual(g.arquivo_orfao.length, 1)
  assert.ok(T.RET_GROUPS.includes('foto_solta'))
  assert.deepStrictEqual(V(T.retentionItemModel({ reason: 'foto_solta', file_path: 'p/s/a/f.jpg' })), { title: 'Foto sem registro', meta: 'f.jpg' })
  assert.ok(/Fotos soltas/.test(T.retPurgeSummary({ ok: 1, pdfFail: 1 }).text)) })

console.log(`${n - fail}/${n} testes OK`)
process.exit(fail ? 1 : 0)
