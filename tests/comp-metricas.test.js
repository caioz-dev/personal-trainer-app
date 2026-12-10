// Testes do seletor volume / carga / repeticoes do grafico "Previsto x Executado". Somente dados ficticios.
// Uso, na raiz do repositorio: node tests/comp-metricas.test.js
// Extrai o bloco puro // @@comp-metricas-pure:begin/end do index.html e roda num contexto vm.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').replace(/\r\n/g, '\n')
const m = html.match(/\/\/ @@comp-metricas-pure:begin\n([\s\S]*?)\/\/ @@comp-metricas-pure:end/)
if (!m) throw new Error('bloco nao achado: comp-metricas-pure')
const T = vm.runInNewContext(m[1] + '\n;({ COMP_METRICAS, compMetricas, compChartItem, compChartSeries })', {})
const V = x => JSON.parse(JSON.stringify(x))   // objetos do vm -> objetos deste contexto

let n = 0, fail = 0
function t(name, fn) { n++; try { fn() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

const supino = { exercise_name: 'Supino ficticio', sets: 3, reps: 10, weight_kg: 40 }
const series = [{ set_number: 1, weight_executed: 40, reps_executed: 10 }, { set_number: 2, weight_executed: 45, reps_executed: 8 },
  { set_number: 3, weight_executed: '50', reps_executed: 6 }]

t('volume igual ao calculo anterior (kg x reps somado)', () => {
  const r = T.compMetricas(supino, series)
  assert.deepStrictEqual(V(r.volume), { previsto: 1200, executado: 40 * 10 + 45 * 8 + 50 * 6 })
})
t('carga: media ponderada pelas repeticoes e a maxima', () => {
  const r = T.compMetricas(supino, series)
  const media = Math.round((400 + 360 + 300) / 24 * 100) / 100   // 44,17
  assert.deepStrictEqual(V(r.carga), { previsto: 40, executado: media, max: 50 })
})
t('repeticoes: sets x reps previsto e soma executada', () => {
  assert.deepStrictEqual(V(T.compMetricas(supino, series).reps), { previsto: 30, executado: 24 })
})
t('nao executado: ponto vazio nas 3 metricas, previsto mantido', () => {
  const r = T.compMetricas(supino, [])
  assert.deepStrictEqual(V(r.volume), { previsto: 1200, executado: null })
  assert.deepStrictEqual(V(r.carga), { previsto: 40, executado: null, max: null })
  assert.deepStrictEqual(V(r.reps), { previsto: 30, executado: null })
  assert.deepStrictEqual(V(T.compMetricas(supino, undefined).volume), { previsto: 1200, executado: null })
})
t('sem repeticoes registradas: carga e a media simples', () => {
  const r = T.compMetricas(supino, [{ weight_executed: 30, reps_executed: null }, { weight_executed: 40, reps_executed: 0 }])
  assert.deepStrictEqual(V(r.carga), { previsto: 40, executado: 35, max: 40 })
  assert.deepStrictEqual(V(r.volume), { previsto: 1200, executado: 0 })
  assert.deepStrictEqual(V(r.reps), { previsto: 30, executado: 0 })
})
t('sem carga registrada: carga executada vazia, repeticoes contam', () => {
  const r = T.compMetricas(supino, [{ weight_executed: null, reps_executed: 12 }])
  assert.deepStrictEqual(V(r.carga), { previsto: 40, executado: null, max: null })
  assert.deepStrictEqual(V(r.reps), { previsto: 30, executado: 12 })
})
t('por tempo: repeticoes null, volume 0 como no banco, carga normal', () => {
  const prancha = { exercise_name: 'Prancha ficticia', measure: 'tempo', sets: 3, hold_seconds: 30, weight_kg: 10, reps: 0 }
  const r = T.compMetricas(prancha, [{ weight_executed: 10, reps_executed: null, seconds_executed: 30 }, { weight_executed: 12, reps_executed: null, seconds_executed: 25 }])
  assert.strictEqual(r.tempo, true)
  assert.deepStrictEqual(V(r.reps), { previsto: null, executado: null })
  assert.deepStrictEqual(V(r.volume), { previsto: 0, executado: 0 })
  assert.deepStrictEqual(V(r.carga), { previsto: 10, executado: 11, max: 12 })
})
t('peso do corpo e plano do dia: usa o weight_kg e os sets/reps do we recebido', () => {
  const barra = { exercise_name: 'Barra fixa ficticia', bodyweight: true, sets: 4, reps: 6, weight_kg: 70 }
  const r = T.compMetricas(barra, [{ weight_executed: 70, reps_executed: 6 }, { weight_executed: 70, reps_executed: 5 }])
  assert.deepStrictEqual(V(r.reps), { previsto: 24, executado: 11 })
  assert.deepStrictEqual(V(r.carga), { previsto: 70, executado: 70, max: 70 })
})
t('nenhum NaN com dados vazios ou invalidos', () => {
  const r = T.compMetricas({}, [{ weight_executed: 'abc', reps_executed: undefined }])
  const vals = [r.volume.previsto, r.volume.executado, r.carga.previsto, r.reps.previsto, r.reps.executado]
  assert.ok(vals.every(v => v === null || Number.isFinite(v)), JSON.stringify(V(r)))
  assert.strictEqual(r.carga.executado, null)
  const r2 = T.compMetricas(null, null)
  assert.deepStrictEqual(V(r2.volume), { previsto: 0, executado: null })
})
t('item do grafico leva o nome e as 3 metricas', () => {
  const it = T.compChartItem(supino, series)
  assert.strictEqual(it.name, 'Supino ficticio')
  assert.ok(it.volume && it.carga && it.reps)
  assert.strictEqual(T.compChartItem({}, []).name, '—')
})
t('series do grafico: rotulos, valores, unidade e dicas por metrica', () => {
  const itens = [T.compChartItem(supino, series), T.compChartItem({ exercise_name: 'Remada ficticia', sets: 3, reps: 12, weight_kg: 30 }, []),
    T.compChartItem({ exercise_name: 'Prancha ficticia', measure: 'tempo', sets: 2, weight_kg: 0 }, [{ weight_executed: 0, seconds_executed: 20 }])]
  const v = T.compChartSeries(itens, 'volume')
  assert.deepStrictEqual(V(v.labels), ['Supino ficticio', 'Remada ficticia', 'Prancha ficticia'])
  assert.deepStrictEqual(V(v.previsto), [1200, 1080, 0]); assert.deepStrictEqual(V(v.executado), [1060, null, 0])
  assert.strictEqual(v.unidade, 'kg'); assert.strictEqual(v.dica('executado', 1), 'não executado')
  assert.strictEqual(v.dica('previsto', 0), '1.200 kg')
  const c = T.compChartSeries(itens, 'carga')
  assert.strictEqual(c.dica('executado', 0), 'média 44,17 kg · máx 50 kg'); assert.strictEqual(c.dica('previsto', 0), '40 kg')
  const r = T.compChartSeries(itens, 'reps')
  assert.strictEqual(r.unidade, 'reps'); assert.deepStrictEqual(V(r.executado), [24, null, null])
  assert.strictEqual(r.dica('executado', 2), 'por tempo'); assert.strictEqual(r.dica('executado', 0), '24 reps')
  assert.strictEqual(T.compChartSeries(itens, 'xyz').metrica, 'volume')   // metrica invalida volta para volume
})
t('rotulos do seletor', () => {
  assert.deepStrictEqual(V(Object.entries(T.COMP_METRICAS).map(([k, x]) => [k, x.rotulo, x.unidade])),
    [['volume', 'Volume (kg)', 'kg'], ['carga', 'Carga (kg)', 'kg'], ['reps', 'Repetições', 'reps']])
})

console.log(`${n - fail}/${n} testes OK`)
process.exit(fail ? 1 : 0)
