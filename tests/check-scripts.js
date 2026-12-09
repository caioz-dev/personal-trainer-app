// node --check em cada <script> inline do index.html (sem src).
// Uso, na raiz do repositorio: node tests/check-scripts.js
// Os arquivos temporarios vao para a pasta temporaria do sistema, nunca para o repositorio.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process')
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-check-'))
const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi
let m, i = 0, checked = 0
try {
  while ((m = re.exec(html))) {
    const attrs = m[1] || ''
    if (/\ssrc=/i.test(attrs) || !m[2].trim()) continue
    const f = path.join(out, `inline-${++i}${/type=["']?module/i.test(attrs) ? '.mjs' : '.js'}`)
    fs.writeFileSync(f, m[2])
    execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' })
    checked++
  }
} finally {
  fs.rmSync(out, { recursive: true, force: true })
}
console.log(`node --check OK em ${checked} scripts inline`)
