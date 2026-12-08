// Testes do motor do wFAST. Rodam no GitHub Actions (rotina "Testes") com Node 22: node --test testes/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidir, dentroDoHorario, normalizar, contem, montarMenu, instrucoesIA, MARCA_ATENDENTE } from '../supabase/functions/_compartilhado/motor.ts';

const bot = {
  nome: 'Padaria Exemplo',
  boas_vindas: 'Olá! Bem-vindo à Padaria Exemplo.',
  menu_titulo: 'Responda com o número:',
  nao_entendi: 'Não entendemos.',
  fora_horario: 'Estamos fechados agora.',
  horario: { seg: ['08:00', '18:00'], ter: ['08:00', '18:00'], qua: ['08:00', '18:00'], qui: ['08:00', '18:00'], sex: ['08:00', '18:00'] },
  fuso: 'America/Sao_Paulo',
  palavras_atendente: ['atendente', 'falar com alguem'],
  msg_atendente: 'Vamos chamar alguém.',
  devolver_horas: 12,
  ia_ativa: false,
  ia_contexto: 'Rua das Flores, 10. Pão francês sai às 7h.',
};
const r = (o) => ({ tipo: 'menu', opcao: null, titulo: 'x', gatilhos: [], texto: '', acao: 'responder', ordem: 0, ativo: true, ...o });
const respostas = [
  r({ opcao: 1, titulo: 'Horários', texto: 'Abrimos das 8h às 18h.', gatilhos: ['horario', 'que horas'], ordem: 1 }),
  r({ opcao: 2, titulo: 'Encomendas', texto: 'Um atendente vai anotar.', acao: 'atendente', ordem: 2 }),
  r({ tipo: 'palavra', titulo: 'Endereço', texto: 'Rua das Flores, 10.', gatilhos: ['endereco', 'onde fica'], ordem: 3 }),
  r({ opcao: 3, titulo: 'Desativada', texto: 'nunca', ativo: false, ordem: 4 }),
];
// Quarta-feira, 10h em Brasília (13h UTC) e domingo, 10h.
const aberto = new Date('2026-12-09T13:00:00Z');
const fechado = new Date('2026-12-13T13:00:00Z');
const velha = { nova: false, estado: 'bot', ultima_em: '2026-12-09T12:50:00Z' };
const d = (texto, extra = {}) => decidir({ bot, respostas, conversa: velha, texto, temTexto: !!texto, agora: aberto, ...extra });

test('normaliza acentos, maiúsculas e pontuação', () => {
  assert.equal(normalizar('  Olá, Endereço?! '), 'ola endereco');
  assert.ok(contem('qual o endereco da loja', 'Endereço'));
  assert.ok(!contem('enderecos', 'endereco'));
});

test('horário de atendimento no fuso do bot', () => {
  assert.equal(dentroDoHorario(bot.horario, bot.fuso, aberto), true);
  assert.equal(dentroDoHorario(bot.horario, bot.fuso, fechado), false);
  assert.equal(dentroDoHorario(bot.horario, bot.fuso, new Date('2026-12-09T21:00:00Z')), false); // 18h em ponto já fechou
  assert.equal(dentroDoHorario({}, bot.fuso, fechado), true);
});

test('menu só com opções ativas, em ordem', () => {
  assert.equal(montarMenu(bot, respostas), 'Responda com o número:\n*1* · Horários\n*2* · Encomendas');
});

test('conversa nova recebe boas-vindas e menu', () => {
  const x = d('qualquer coisa', { conversa: { nova: true, estado: 'bot', ultima_em: null } });
  assert.equal(x.motivo, 'saudacao');
  assert.match(x.textos[0], /^Olá! Bem-vindo[\s\S]*\*1\* · Horários/);
});

test('fora do horário avisa antes das boas-vindas', () => {
  const x = d('oi', { agora: fechado });
  assert.match(x.textos[0], /^Estamos fechados agora\.\n\nOlá!/);
});

test('saudação e "menu" mostram o menu de novo', () => {
  assert.equal(d('Bom dia!').motivo, 'saudacao');
  assert.equal(d('menu').motivo, 'saudacao');
});

test('número do menu responde a opção', () => {
  assert.deepEqual(d('1').textos, ['Abrimos das 8h às 18h.']);
  assert.equal(d('3').motivo, 'nao_entendi'); // opção desativada
});

test('opção com ação de atendente transfere', () => {
  const x = d('2');
  assert.equal(x.novoEstado, 'atendente');
  assert.deepEqual(x.textos, ['Um atendente vai anotar.']);
});

test('palavra-chave em qualquer parte da frase', () => {
  assert.deepEqual(d('Onde fica a padaria?').textos, ['Rua das Flores, 10.']);
  assert.deepEqual(d('que horas abre amanhã').textos, ['Abrimos das 8h às 18h.']);
});

test('pedido de atendente transfere e avisa se está fechado', () => {
  const x = d('quero falar com alguém', { agora: fechado });
  assert.equal(x.novoEstado, 'atendente');
  assert.equal(x.textos[0], 'Vamos chamar alguém.\n\nEstamos fechados agora.');
});

test('com atendente o bot fica quieto; depois do prazo volta ao menu', () => {
  const comAtendente = { nova: false, estado: 'atendente', ultima_em: '2026-12-09T10:00:00Z' };
  assert.deepEqual(d('1', { conversa: comAtendente }).textos, []);
  const antiga = { ...comAtendente, ultima_em: '2026-12-08T10:00:00Z' };
  const x = d('1', { conversa: antiga });
  assert.equal(x.motivo, 'saudacao');
  assert.equal(x.novoEstado, 'bot');
});

test('sem texto (áudio, foto) explica e mostra o menu', () => {
  const x = decidir({ bot, respostas, conversa: velha, texto: '', temTexto: false, agora: aberto });
  assert.equal(x.motivo, 'sem_texto');
  assert.match(x.textos[0], /só mensagens de texto/);
});

test('sem resposta: IA quando ligada, senão "não entendi" com menu', () => {
  assert.equal(d('vocês fazem bolo de pote?').motivo, 'nao_entendi');
  assert.match(d('vocês fazem bolo de pote?').textos[0], /^Não entendemos\.\n\nResponda/);
  const x = decidir({ bot: { ...bot, ia_ativa: true }, respostas, conversa: velha, texto: 'bolo de pote?', temTexto: true, agora: aberto });
  assert.equal(x.usarIA, true);
});

test('instruções da IA levam o negócio, as respostas prontas e a marca de atendente', () => {
  const t = instrucoesIA(bot, respostas);
  assert.ok(t.includes('Padaria Exemplo') && t.includes('Rua das Flores') && t.includes(MARCA_ATENDENTE));
  assert.ok(t.includes('- Horários: Abrimos'));
  assert.ok(!t.includes('Encomendas:')); // ação de atendente não vira resposta pronta
});
