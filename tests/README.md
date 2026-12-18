# Testes em Node

Testes das funções puras do `index.html`. Usam só módulos do próprio Node (sem `npm install`) e **somente dados fictícios**: nenhum e-mail, nome ou id de aluno real.

Na raiz do repositório:

```
node tests/check-scripts.js       # node --check em cada <script> inline do index.html
node tests/pa-avaliacao.test.js   # avaliação física: fases 1, 2a, 2b, 2c, 2d e a página de fotos (3c)
node tests/comp-metricas.test.js  # seletor volume / carga / repetições do gráfico "Previsto × Executado"
node tests/pa-fotos.test.js       # fotos da avaliação (fase 3) e remoção por bucket da Guarda de dados
node tests/convite.test.js        # convites de vínculo (S15): textos, reenvio em 7 dias, listas, sino e escape
node tests/convite-poll.test.js   # convite em tempo quase real: timer único de 30 s, parado no logout e com a aba oculta
node tests/treino-rascunho.test.js # registro ao vivo e treino guiado: rascunho do digitado, Wake Lock e aviso ao reabrir
node tests/p04-aviso-cadastro.test.js # aviso de cadastro só ao personal com convite pendente (edge function, estático)
node tests/cadastro-orientacao.test.js # cadastro: aviso do e-mail do convite e instrucao de aceitar o convite
node tests/senha-olho.test.js     # olho mostrar/ocultar senha: so o type, aria, oculta no envio/pagina oculta/10 s
node tests/toasts.test.js         # toasts: ×, arrastar, tempos automaticos, pausa, limite de 3, Limpar todas, textContent
node tests/salvando-travado.test.js # avaliacao, "Nao executado" e registro retroativo: falha solta o botao e da para tentar de novo
node tests/lgpd.test.js           # LGPD L-A: cadastro sem idade, altura e peso no Auth; modal grava na ficha
node tests/export.test.js         # LGPD L-C: "Baixar meus dados" (mensagens, arquivo, folha, links de 10 min e escape)
node tests/nascimento.test.js     # data de nascimento: idade calculada, validacao 10-100, pop-up "Depois" e aniversarios no sino
node tests/ultimo-treino.test.js  # "Ultimo treino" do card = mesma regra do Relatorios; Ficha desde; data futura na ficha e no retroativo
```

Cada arquivo imprime `N/N testes OK` e sai com código 1 se algum falhar.

## Como funciona

`pa-avaliacao.test.js` lê o `index.html`, extrai os blocos marcados com `// @@nome-pure:begin` e `// @@nome-pure:end` (mais `escHtml`, `fmtDate` e `_isUuid`), inclusive o `pa-pdf-pure` da fase 2c, e roda tudo num contexto `vm`, sem navegador e sem banco.

## Cobertura

- **Fase 1:** só 5 testes de regressão (índices, risco da RCQ, Rikli & Jones, comparativo, unidade). Os testes originais da fase 1 se perderam e não estão aqui.
- **Fase 2a:** parecer, metas, preparo, tratamento, comparação, limites, bytes UTF-8 e escape de HTML.
- **Fase 2b:** tendência do Rikli & Jones, resumo, rascunhos de texto, assinatura dos números, seção `textos` e tela do aluno.
- **Fase 2c:** selo único da situação no Rikli & Jones; lados D e E (chaves, negativo só na flexibilidade, os dois lados na mesma linha do teste, referência, tendência e selo por lado, textos rj_ por lado, avaliação antiga como lado único); seções omitidas sem dado (sem cartão inventado); cabeçalhos, capa sem rodapé e com o comparativo; frase principal sem verbo repetido; faixa de gordura "de 13 a 24%"; indicadores de saúde em linhas (faixa à esquerda, rótulo curto do risco à direita); aviso do "Relatório PDF" quando a assinatura dos textos salvos não bate com a das medidas salvas; bloco "N de M" e caminhada de 6 min; paginação com continuação; rodapé com a assinatura e "INFIT · n/N"; escape de HTML (também no SVG) e nome do arquivo.
- **Fase 2d:** visão do aluno: resumo gerado escondido quando a comparação aponta para avaliação que ele não vê (rascunho, apagada ou sem configuração), na tela e no PDF, com parecer, metas e preparo mantidos; comparação do PDF do aluno; botão "Baixar PDF" só em avaliação física publicada com medidas. A medição de estouro no navegador não roda em Node: é conferida na preview.

## Publicação

A pasta `tests/` não vai para a Vercel: o `.vercelignore` é uma lista de permissão e não a libera.

`comp-metricas.test.js` extrai o bloco `// @@comp-metricas-pure` e confere volume (mesma conta de antes), carga (média ponderada pelas repetições e máxima), repetições, exercício não executado como ponto vazio, exercício por tempo, peso do corpo, valores inválidos sem `NaN` e as séries e dicas do gráfico.

`pa-fotos.test.js` extrai os blocos `// @@pa-fotos-pure` e `// @@ret-pure` e confere a redução a 1600 px (inclusive 2000 medidas geradas), o caminho no bucket, a checagem do arquivo escolhido, a detecção de EXIF em JPEGs montados byte a byte no próprio teste (nenhuma foto real), a lista do modal, a grade 2×2 do PDF (anterior | atual) e o bucket de cada arquivo a apagar (coluna `purge_files.bucket` primeiro, depois o motivo do relatório; bucket desconhecido não apaga).

`convite.test.js` extrai o bloco `// @@convite-pure` (mais `escHtml`, `_isUuid`, `avatarEl` e `displayName`) e confere a mensagem igual para qualquer e-mail, a mensagem do limite diário e a do limite de 10 por hora, o botão "Reenviar" travado com "Novo envio liberado em dd/mm" até 7 dias depois da linha (convite cancelado não trava nem mostra o botão), o cancelar só em convite aberto, a lista do personal sem revelar recusa ou conta, a tela do aluno (nome e avatar do personal, aceitar, recusar, encerrar), os rótulos novos do sino, o card "Você tem um convite de personal" da tela inicial do aluno (some com 0, leva a Meu Personal, sem chamada nova), a mensagem copiada para o aluno (texto puro, e-mail sem quebra de linha, nunca em innerHTML) e o escape de todo texto do banco. Também confere que o app não grava mais direto em `personal_students` (nem `active`) e não chama `search_profile_by_email` nem o aviso `failed_email`.

`convite-poll.test.js` extrai o bloco `// @@convite-poll-pure` e roda o poller com relógio, `setInterval` e aba falsos: consulta a cada 30 s, um único timer em login repetido e na troca de usuário, timer limpo no logout, nada de chamada com a aba oculta, consulta na volta da aba sem passar de uma a cada 29 s (visibilitychange + focus), erro segue no próximo ciclo, toast só quando a contagem sobe. Também confere no `index.html` que boot, `resetAppState` e `doLogout` ligam e param o poller e que a lista do Meu Personal é atualizada sem spinner e sem perder scroll ou clique.

`treino-rascunho.test.js` extrai o bloco `// @@treino-draft-pure` e confere a limpeza do rascunho (série salva prevalece, exercício fora da tela e série inválida caem, só campos e números válidos, limite de 400 linhas), o aviso ao reabrir e, no `index.html`, que os dois snapshots levam o rascunho, que só linhas tocadas e não salvas entram, que a reabertura destaca e avisa até o toque, que editar o exercício do dia não apaga o digitado, que os ouvintes são registrados uma vez (input com 400 ms, oculta e `pagehide` na hora) e que o Wake Lock só é pedido com treino ativo e aba visível e é solto ao finalizar e no logout.

`convite.test.js` também confere o botão "Limpar" de "Convites enviados": só aceitos e vencidos (`sem_resposta`) contam, a barra só aparece com algo a limpar e tem o texto fixo pedido (sem dado do usuário), as mensagens de resultado e, no `index.html`, que o app confirma antes, chama `dismiss_my_invites` sem parâmetro, trava o clique duplo e recarrega a lista.

`p04-aviso-cadastro.test.js` lê `supabase/functions/notify-new-student/index.ts` e confere, no modo `new_signup`, que o secret do destinatário fixo não é mais lido, que os destinatários vêm de `signup_notify_targets` depois do claim (UUID, no máximo 5, só role personal), que sem convite não há e-mail nem aviso (200 `skipped: 'no_invite'`), que os textos são os de antes e que a marca só é desfeita se nenhum envio der certo.
