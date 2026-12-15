// Testes dos convites de vinculo (S15): textos, reenvio em 7 dias, listas e escape de HTML.
// Somente dados ficticios (e-mails @example.invalid, ids inventados). Sem navegador e sem banco.
// Uso, na raiz do repositorio: node tests/convite.test.js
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
  grab(/const _UUID_RE = .*\n/, '_UUID_RE'),
  grab(/function _isUuid\(id\) .*\n/, '_isUuid'),
  grab(/function avatarEl\(name, avatarUrl, sizePx, extraStyle\) \{[\s\S]*?\n\}/, 'avatarEl'),
  grab(/function displayName\(p\) .*\n/, 'displayName'),
  'function icon(n) { return "<svg data-i=\\"" + n + "\\"></svg>" }',
  block('convite-pure'),
  `;({ INVITE_RESEND_DAYS, INVITE_OK_MSG, INVITE_ALREADY_MSG, INVITE_SITUACOES, fmtDiaMes, inviteErrorMessage,
     inviteResultMessage, inviteResendState, inviteCanCancel, inviteFormPrecheck, sentInvitesHTML,
     pendingInvitesHTML, linkedPersonalsHTML, notifItemHTML, inviteBannerHTML, inviteStudentMessage,
     INVITE_HELP_TEXT, INVITE_APP_URL, INVITE_DISMISS_HELP, INVITE_DISMISS_CONFIRM, inviteCanDismiss,
     inviteDismissCount, inviteDismissResultMessage, sentInvitesToolsHTML })`,
].join('\n')
const T = vm.runInNewContext(src, { Date, Number, String, isNaN, JSON })

let n = 0, fail = 0
function t(name, fn) { n++; try { fn() } catch (e) { fail++; console.log('FALHOU', name, '-', e.message) } }

const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333', D = '44444444-4444-4444-8444-444444444444'
const DIA = 864e5
const AGORA = Date.parse('2026-12-12T15:00:00Z')
const iso = ms => new Date(ms).toISOString()
const row = (id, situacao, criadoHaDias, email = 'zz-aluno@example.invalid') => ({
  id, email, situacao, created_at: iso(AGORA - criadoHaDias * DIA), expires_at: iso(AGORA + (14 - criadoHaDias) * DIA) })

// ── textos ──
t('mensagem igual para qualquer e-mail (com ou sem conta)', () => {
  assert.strictEqual(T.inviteResultMessage({ ok: true }), T.INVITE_OK_MSG)
  assert.strictEqual(T.inviteResultMessage(null), T.INVITE_OK_MSG)
  assert.ok(!/existe|cadastr|não encontrad|nao encontrad/i.test(T.INVITE_OK_MSG), 'texto nao pode falar de conta') })
t('ja vinculado: texto proprio, sem falar de conta', () => {
  assert.strictEqual(T.inviteResultMessage({ ok: true, already: true }), T.INVITE_ALREADY_MSG) })
t('limite diario: mensagem propria com o numero 30', () => {
  const m = T.inviteErrorMessage({ code: '54000', message: 'limite diário de convites atingido' })
  assert.ok(/limite/.test(m) && /30/.test(m) && /24 horas/.test(m), m) })
t('limite por hora: mensagem propria com o numero 10 (hint hora ou texto)', () => {
  for (const e of [{ code: '54000', hint: 'hora', message: 'x' }, { code: '54000', message: 'limite de convites por hora atingido' }]) {
    const m = T.inviteErrorMessage(e)
    assert.ok(/10 convites por hora/.test(m) && !/24 horas/.test(m), m)
  }
  assert.ok(/24 horas/.test(T.inviteErrorMessage({ code: '54000', hint: 'dia', message: 'limite diário de convites atingido' }))) })
t('erros: e-mail invalido, sem permissao, nao encontrado e generico', () => {
  assert.ok(/inválido/.test(T.inviteErrorMessage({ code: '22023' })))
  assert.ok(/permissão/.test(T.inviteErrorMessage({ code: '42501' })))
  assert.ok(/não encontrado/.test(T.inviteErrorMessage({ code: 'P0002' })))
  const g = T.inviteErrorMessage(null)
  assert.ok(g && !/undefined/.test(g))
  assert.strictEqual(T.inviteErrorMessage({ code: 'XX000', message: '<b>detalhe</b>' }), g, 'nao repassa mensagem crua') })

// ── datas ──
t('fmtDiaMes: dd/mm e dd/mm/aaaa no fuso do aparelho; invalido vira vazio', () => {
  assert.strictEqual(T.fmtDiaMes('2026-12-19T15:00:00Z'), '19/12')
  assert.strictEqual(T.fmtDiaMes('2026-01-05T15:00:00Z', true), '05/01/2026')
  assert.strictEqual(T.fmtDiaMes('2026-12-13T01:00:00Z'), '12/12', 'fuso de Sao Paulo')
  assert.strictEqual(T.fmtDiaMes(''), ''); assert.strictEqual(T.fmtDiaMes('xx'), ''); assert.strictEqual(T.fmtDiaMes(null), '') })

// ── reenvio ──
t('reenvio travado antes de 7 dias, com "Novo envio liberado em dd/mm" da propria linha', () => {
  const r = row(A, 'enviado', 2)
  const st = T.inviteResendState(r, AGORA)
  assert.strictEqual(st.show, true); assert.strictEqual(st.enabled, false)
  assert.strictEqual(st.label, 'Novo envio liberado em ' + T.fmtDiaMes(iso(AGORA + 5 * DIA))) })
t('reenvio liberado exatamente aos 7 dias e depois (mesma regra do servidor)', () => {
  assert.strictEqual(T.inviteResendState(row(A, 'enviado', 7), AGORA).enabled, true)
  assert.strictEqual(T.inviteResendState(row(A, 'sem_resposta', 20), AGORA).enabled, true)
  assert.strictEqual(T.inviteResendState(row(A, 'enviado', 7), AGORA).label, 'Reenviar')
  const quase = { ...row(A, 'enviado', 0), created_at: iso(AGORA - 7 * DIA + 1000) }
  assert.strictEqual(T.inviteResendState(quase, AGORA).enabled, false) })
t('reenvio: cancelado e aceito nao mostram botao nem "Novo envio liberado"', () => {
  for (const d of [0, 1, 9]) {
    const st = T.inviteResendState(row(A, 'cancelado', d), AGORA)
    assert.strictEqual(st.show, false); assert.ok(!/Novo envio/.test(st.label))
  }
  assert.strictEqual(T.inviteResendState(row(A, 'aceito', 30), AGORA).show, false)
  assert.strictEqual(T.inviteResendState({ id: A, situacao: 'enviado', created_at: 'x' }, AGORA).enabled, false) })
t('cancelar so para enviado e sem resposta', () => {
  assert.deepStrictEqual(['enviado', 'sem_resposta', 'cancelado', 'aceito'].map(s => T.inviteCanCancel({ situacao: s })),
    [true, true, false, false]) })
t('formulario: e-mail com convite aberto recente avisa a data; liberado, aceito ou novo seguem', () => {
  const rows = [row(A, 'enviado', 3, 'zz-a@example.invalid'), row(B, 'cancelado', 1, 'zz-b@example.invalid'),
                row(C, 'aceito', 1, 'zz-c@example.invalid')]
  const m = T.inviteFormPrecheck('  ZZ-A@Example.invalid ', rows, AGORA)
  assert.ok(m && m.includes('Novo envio liberado em ' + T.fmtDiaMes(iso(AGORA + 4 * DIA))), m)
  assert.strictEqual(T.inviteFormPrecheck('zz-b@example.invalid', rows, AGORA), null, 'cancelado ontem: envia na hora')
  assert.strictEqual(T.inviteFormPrecheck('zz-c@example.invalid', rows, AGORA), null)
  assert.strictEqual(T.inviteFormPrecheck('zz-novo@example.invalid', rows, AGORA), null)
  assert.strictEqual(T.inviteFormPrecheck('', rows, AGORA), null) })

// ── lista do personal ──
t('lista do personal: 4 situacoes com rotulo, datas e botoes certos', () => {
  const out = T.sentInvitesHTML([row(A, 'enviado', 2), row(B, 'sem_resposta', 15), row(C, 'cancelado', 8), row(D, 'aceito', 1)], AGORA)
  for (const l of ['Enviado', 'Sem resposta', 'Cancelado', 'Aceito']) assert.ok(out.includes(`>${l}</span>`), l)
  assert.ok(out.includes(`cancelInvite('${A}')`) && out.includes(`cancelInvite('${B}')`))
  assert.ok(!out.includes(`cancelInvite('${C}')`) && !out.includes(`cancelInvite('${D}')`))
  assert.ok(out.includes(`resendInvite('${A}')" disabled>Novo envio liberado em`))
  assert.ok(out.includes(`resendInvite('${B}')">Reenviar`))
  assert.ok(!out.includes(`resendInvite('${C}')`), 'cancelado sem botao de reenvio')
  assert.ok(!out.includes(`resendInvite('${D}')`))
  assert.ok(out.includes('vale até'), 'validade so no enviado')
  assert.strictEqual((out.match(/vale até/g) || []).length, 1) })
t('lista do personal: nao diz se a conta existe nem se houve recusa', () => {
  const out = T.sentInvitesHTML([row(A, 'enviado', 2), row(B, 'sem_resposta', 15)], AGORA)
  assert.ok(!/recus|existe|cadastr/i.test(out), out) })
t('lista do personal: e-mail passa pelo escape; id fora do formato e descartado', () => {
  const out = T.sentInvitesHTML([{ ...row(A, 'enviado', 1), email: '"><img src=x onerror=alert(1)>@example.invalid' },
                                 { ...row("x');alert(1);//", 'enviado', 1) }], AGORA)
  assert.ok(!out.includes('<img'), out)
  assert.ok(out.includes('&quot;&gt;&lt;img'))
  assert.ok(!out.includes('alert(1);//'))
  assert.strictEqual(T.sentInvitesHTML([], AGORA).includes('Nenhum convite'), true) })

// ── tela do aluno ──
t('aluno: convite com nome e avatar do personal, aceitar e recusar', () => {
  const out = T.pendingInvitesHTML([{ id: A, personal_name: 'ZZ Personal Teste', personal_avatar_url: 'https://example.invalid/a.jpg',
    created_at: iso(AGORA - DIA), expires_at: iso(AGORA + 13 * DIA) }])
  assert.ok(out.includes('ZZ Personal Teste') && out.includes('src="https://example.invalid/a.jpg"'))
  assert.ok(out.includes(`respondInvite('${A}',true)`) && out.includes(`respondInvite('${A}',false)`))
  assert.ok(out.includes('Toque em Aceitar para ZZ Personal Teste acompanhar seus treinos.'))
  assert.ok(out.includes('Vale até ' + T.fmtDiaMes(iso(AGORA + 13 * DIA), true))) })
t('aluno: nome e avatar do banco passam pelo escape; sem nome vira "Personal trainer"', () => {
  const out = T.pendingInvitesHTML([{ id: A, personal_name: '<script>x</script>', personal_avatar_url: '" onerror="alert(1)',
    created_at: iso(AGORA), expires_at: iso(AGORA + 14 * DIA) }, { id: B, personal_name: '  ', created_at: iso(AGORA), expires_at: iso(AGORA) }])
  assert.ok(!out.includes('<script>') && out.includes('&lt;script&gt;'))
  assert.ok(!out.includes('" onerror="'))
  assert.ok(out.includes('Personal trainer'))
  assert.ok(T.pendingInvitesHTML(null).includes('Nenhum convite pendente')) })

// ── instrucoes do convite ──
t('card de convite na tela inicial: aparece com contagem > 0, some com 0, leva a Meu Personal', () => {
  for (const c of [0, -1, null, undefined, NaN, '2']) assert.strictEqual(T.inviteBannerHTML(c), '', 'sem card: ' + c)
  const out = T.inviteBannerHTML(3)
  assert.ok(out.includes('Você tem um convite de personal. Toque para aceitar'))
  assert.ok(out.includes(`onclick="navigateTo('my-personal')"`) && /^<button type="button"/.test(out))
  assert.ok(!/\b3\b/.test(out.replace(/<svg[^>]*><\/svg>/g, '')), 'nao interpola dado nenhum')
  assert.strictEqual(T.inviteBannerHTML(1), T.inviteBannerHTML(7), 'texto fixo')
  // ligacao no app: usa a contagem do refreshNotifBadge, sem chamada nova
  const rb = grab(/function _renderInviteBanner\(count\) \{[\s\S]*?\n\}/, '_renderInviteBanner')
  assert.ok(!/sb\.|rpc\(|fetch\(/.test(rb), 'sem chamada ao banco')
  assert.ok(/if \(el\.dataset\.html === html\) return/.test(rb), 'nao recria o card sem mudanca')
  assert.ok(/_renderInviteBanner\(count\)/.test(grab(/async function refreshNotifBadge\(\) \{[\s\S]*?\n\}/, 'refreshNotifBadge')))
  assert.ok(/<div id="invite-banner"><\/div>\s*<div id="history-body">/.test(html), 'card fora do history-body')
  assert.ok(/_goToInviteAfterBodyData\(\)/.test(grab(/function remindBodyDataLater\(\) \{[\s\S]*?\n\}/, 'remind')))
  assert.ok(/_goToInviteAfterBodyData\(\)/.test(grab(/async function saveBodyDataModal\(\) \{[\s\S]*?\n\}/, 'save'))) })
t('mensagem copiada: texto puro com o e-mail sem quebra de linha; sem e-mail, sem "este e-mail"; "ja tem conta"; nunca innerHTML', () => {
  const m = T.inviteStudentMessage('zz-aluno@example.invalid')
  assert.ok(m.startsWith('Oi! Te enviei um convite no PersonalPro. 1) Crie sua conta com este e-mail: zz-aluno@example.invalid. Se você já tem conta, é só entrar. 2) Confirme'), m)
  assert.ok(m.endsWith("toque no sino ou em 'Meu Personal' e toque em Aceitar. Link: " + T.INVITE_APP_URL))
  assert.strictEqual(T.INVITE_APP_URL, 'https://personal-trainer-app-ten.vercel.app')
  const vazio = T.inviteStudentMessage('   ')
  assert.ok(vazio.startsWith('Oi! Te enviei um convite no PersonalPro. 1) Crie sua conta. Se você já tem conta, é só entrar. 2) Confirme'), vazio)
  assert.ok(!/este e-mail/.test(vazio), 'sem e-mail, nao fala em "este e-mail"')
  assert.strictEqual(T.inviteStudentMessage(''), vazio)
  const evil = T.inviteStudentMessage('<img src=x onerror=alert(1)>\n\r\u0007x@example.invalid')
  assert.ok(evil.includes('<img src=x onerror=alert(1)>x@example.invalid'), 'texto literal, sem controle')
  assert.ok(!/[\u0000-\u001f]/.test(evil))
  assert.ok(T.inviteStudentMessage('a'.repeat(400) + '@x.y').includes(': ' + 'a'.repeat(254) + '. Se'), 'limite 254')
  const cp = grab(/async function copyInviteMessage\(\) \{[\s\S]*?\n\}/, 'copyInviteMessage')
  assert.ok(/navigator\.clipboard\.writeText\(text\)/.test(cp) && /ta\.value = text/.test(cp) && /execCommand\('copy'\)/.test(cp))
  assert.ok(!/innerHTML/.test(cp.replace(/\/\/.*$/gm, '')), 'sem innerHTML (fora de comentario)')
  assert.ok(/toast\(ok \? 'Mensagem copiada'/.test(cp))
  // ajuda no card do personal passa por escHtml e o texto e o pedido
  assert.ok(html.includes('<p class="invite-help">${escHtml(INVITE_HELP_TEXT)}</p>'))
  assert.strictEqual(T.INVITE_HELP_TEXT, 'Peça para o aluno criar a conta com este e-mail, confirmar o e-mail e tocar no sino (ou em Meu Personal) para Aceitar.') })
t('aluno: personal vinculado com encerrar; apelido no lugar do nome; escape', () => {
  const out = T.linkedPersonalsHTML([{ id: A, name: 'ZZ Nome Completo', username: 'zz_apelido', avatar_url: null },
                                     { id: B, name: '<b>zz</b>', username: '' }, { id: 'nao-uuid', name: 'ZZ' }])
  assert.ok(out.includes('zz_apelido') && !out.includes('ZZ Nome Completo'))
  assert.ok(out.includes(`confirmEndLinkPersonal('${A}')`) && out.includes(`confirmEndLinkPersonal('${B}')`))
  assert.ok(!out.includes('nao-uuid'))
  assert.ok(!out.includes('<b>zz</b>') && out.includes('&lt;b&gt;zz&lt;/b&gt;'))
  assert.ok(T.linkedPersonalsHTML([]).includes('não tem personal vinculado')) })

// ── sino ──
t('sino: convite_aceito e vinculo_encerrado com rotulo; outros tipos so a mensagem; escape', () => {
  const a = T.notifItemHTML({ tipo: 'convite_aceito', mensagem: 'ZZ Aluno aceitou seu convite', lida: false, created_at: iso(AGORA) })
  const e = T.notifItemHTML({ tipo: 'vinculo_encerrado', mensagem: '<i>ZZ</i> encerrou', lida: true, created_at: iso(AGORA) })
  const o = T.notifItemHTML({ tipo: 'novo_aluno', mensagem: 'x', lida: true, created_at: iso(AGORA) })
  assert.ok(a.includes('Convite aceito') && a.includes('notif-item-unread') && a.includes('data-i="circle-check"'))
  assert.ok(e.includes('Vínculo encerrado') && !e.includes('notif-item-unread') && e.includes('&lt;i&gt;ZZ&lt;/i&gt;'))
  assert.ok(!o.includes('notif-item-tipo')) })

// ── fluxo antigo fora do app ──
t('app sem INSERT/UPDATE de active em personal_students e sem search_profile_by_email', () => {
  const code = html.replace(/^\s*\/\/.*$/gm, '')
  assert.ok(!/search_profile_by_email|is_student_profile/.test(code), 'RPC antiga ainda chamada')
  const writes = [...code.matchAll(/from\('personal_students'\)([\s\S]{0,200})/g)].map(m => m[1])
  for (const w of writes) {
    assert.ok(!/\.insert\(|\.upsert\(|\.delete\(/.test(w.split(/\n\s*\n/)[0]), 'escrita direta: ' + w.slice(0, 80))
    assert.ok(!/\.update\(\{[^}]*active/.test(w), 'UPDATE de active: ' + w.slice(0, 80))
  }
  for (const rpc of ['invite_student', 'my_sent_invites', 'cancel_invite', 'my_pending_invites', 'pending_invites_count', 'respond_invite', 'end_link'])
    assert.ok(code.includes(`rpc('${rpc}'`), 'nao chama ' + rpc) })
t('app nao chama mais o aviso de e-mail de vinculo falhou (revelaria se a conta existe)', () => {
  assert.ok(!/failed_email/.test(html.replace(/^\s*\/\/.*$/gm, ''))) })

// ── Limpar a lista (dismiss_my_invites) ──
t('limpar: so aceito e vencido (sem_resposta) contam; enviado e cancelado nao; id invalido nao', () => {
  assert.strictEqual(T.inviteCanDismiss(row(A, 'aceito', 1)), true)
  assert.strictEqual(T.inviteCanDismiss(row(A, 'sem_resposta', 15)), true)
  assert.strictEqual(T.inviteCanDismiss(row(A, 'enviado', 1)), false)
  assert.strictEqual(T.inviteCanDismiss(row(A, 'cancelado', 1)), false)
  assert.strictEqual(T.inviteDismissCount([row(A, 'aceito', 1), row(B, 'sem_resposta', 15), row(C, 'enviado', 2), { ...row('x', 'aceito', 1) }]), 2) })
t('limpar: barra so aparece com algo a limpar, com o texto pedido e sem dado do usuario', () => {
  assert.strictEqual(T.sentInvitesToolsHTML([row(A, 'enviado', 2)]), '')
  assert.strictEqual(T.sentInvitesToolsHTML([]), '')
  const h = T.sentInvitesToolsHTML([{ ...row(A, 'aceito', 1), email: '"><img src=x onerror=alert(1)>@example.invalid' }])
  assert.ok(h.includes('Os aceitos e vencidos saem da lista. Os pendentes continuam.'))
  assert.ok(h.includes('onclick="dismissInvites()"') && h.includes('>Limpar</button>'))
  assert.ok(!h.includes('<img') && !h.includes('example.invalid')) })
t('limpar: mensagens de resultado (0, 1, varios, resposta estranha)', () => {
  assert.strictEqual(T.inviteDismissResultMessage(1), '1 convite saiu da lista. Os pendentes continuam.')
  assert.strictEqual(T.inviteDismissResultMessage(3), '3 convites saíram da lista. Os pendentes continuam.')
  for (const v of [0, null, undefined, -1, '2', 1.5]) assert.strictEqual(T.inviteDismissResultMessage(v), 'Nada para limpar. Os pendentes continuam na lista.')
  assert.strictEqual(T.INVITE_DISMISS_CONFIRM, 'Limpar os convites aceitos e vencidos da lista?') })
t('limpar: app confirma, usa a RPC sem parametro, trava clique duplo e recarrega a lista', () => {
  const f = grab(/async function dismissInvites\(\) \{[\s\S]*?\n\}/, 'dismissInvites')
  assert.ok(/if \(_inviteDismissBusy \|\| !inviteDismissCount\(_sentInvites\)\) return/.test(f))
  assert.ok(/if \(!confirm\(INVITE_DISMISS_CONFIRM\)\) return/.test(f))
  assert.ok(/sb\.rpc\('dismiss_my_invites'\)/.test(f) && /await loadSentInvites\(\)/.test(f))
  assert.ok(/finally \{\n\s+_inviteDismissBusy = false/.test(f))
  const load = grab(/async function loadSentInvites\(\) \{[\s\S]*?\n\}/, 'loadSentInvites')
  assert.ok(/box\.innerHTML = sentInvitesToolsHTML\(_sentInvites\) \+ sentInvitesHTML\(_sentInvites, Date\.now\(\)\)/.test(load)) })

console.log(fail ? `${n - fail}/${n} testes OK, ${fail} FALHARAM` : `${n}/${n} testes OK`)
process.exit(fail ? 1 : 0)
