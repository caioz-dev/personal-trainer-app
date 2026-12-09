# Testes em Node

Testes das funções puras do `index.html`. Usam só módulos do próprio Node (sem `npm install`) e **somente dados fictícios**: nenhum e-mail, nome ou id de aluno real.

Na raiz do repositório:

```
node tests/check-scripts.js       # node --check em cada <script> inline do index.html
node tests/pa-avaliacao.test.js   # avaliação física: fases 1, 2a e 2b
```

Cada arquivo imprime `N/N testes OK` e sai com código 1 se algum falhar.

## Como funciona

`pa-avaliacao.test.js` lê o `index.html`, extrai os blocos marcados com `// @@nome-pure:begin` e `// @@nome-pure:end` (mais `escHtml`, `fmtDate` e `_isUuid`) e roda tudo num contexto `vm`, sem navegador e sem banco.

## Cobertura

- **Fase 1:** só 5 testes de regressão (índices, risco da RCQ, Rikli & Jones, comparativo, unidade). Os testes originais da fase 1 se perderam e não estão aqui.
- **Fase 2a:** parecer, metas, preparo, tratamento, comparação, limites, bytes UTF-8 e escape de HTML.
- **Fase 2b:** tendência do Rikli & Jones, resumo, rascunhos de texto, assinatura dos números, seção `textos` e tela do aluno.

## Publicação

A pasta `tests/` não vai para a Vercel: o `.vercelignore` é uma lista de permissão e não a libera.
