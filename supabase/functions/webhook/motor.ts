// Motor do wFAST: decide o que responder a cada mensagem. Sem banco e sem rede, para dar para testar.
// Ordem: atendimento humano em andamento → pedido de atendente → saudação/menu → número do menu → palavra-chave → IA → "não entendi".

export type Bot = {
  nome: string;
  boas_vindas: string;
  menu_titulo: string;
  nao_entendi: string;
  fora_horario: string;
  horario: Record<string, [string, string]>;
  fuso: string;
  palavras_atendente: string[];
  msg_atendente: string;
  devolver_horas: number;
  ia_ativa: boolean;
};

export type Resposta = {
  tipo: "menu" | "palavra";
  opcao: number | null;
  titulo: string;
  gatilhos: string[];
  texto: string;
  acao: "responder" | "atendente";
  ordem: number;
  ativo: boolean;
};

export type Conversa = { nova: boolean; estado: "bot" | "atendente" | "encerrada"; ultima_em: string | null };

export type Decisao = {
  textos: string[];
  novoEstado?: "bot" | "atendente";
  usarIA?: boolean;
  motivo: string; // para o registro e os testes
};

const SAUDACOES = ["oi", "ola", "oie", "menu", "inicio", "voltar", "0", "bom dia", "boa tarde", "boa noite", "hello", "opa", "e ai"];
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];

/** Minúsculas, sem acentos e sem pontuação, com espaços simples. */
export function normalizar(t: string): string {
  return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

/** A frase (já normalizada) contém a palavra ou expressão inteira? */
export function contem(frase: string, termo: string): boolean {
  const t = normalizar(termo);
  if (!t) return false;
  return ` ${frase} `.includes(` ${t} `);
}

/** O momento `agora` está dentro do horário de atendimento do bot? Sem horário cadastrado = sempre aberto. */
export function dentroDoHorario(horario: Bot["horario"], fuso: string, agora: Date): boolean {
  if (!horario || !Object.keys(horario).length) return true;
  const partes = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: fuso || "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(agora).map((p) => [p.type, p.value]));
  const dia = DIAS[["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(partes.weekday)];
  const faixa = horario[dia];
  if (!faixa) return false;
  const hm = `${partes.hour}:${partes.minute}`;
  return hm >= faixa[0] && hm < faixa[1];
}

const ativas = (rs: Resposta[]) => rs.filter((r) => r.ativo).sort((a, b) => a.ordem - b.ordem);
const doMenu = (rs: Resposta[]) => ativas(rs).filter((r) => r.tipo === "menu" && r.opcao != null).sort((a, b) => a.opcao! - b.opcao!);

/** Texto do menu numerado (vazio se o bot não tem opções). */
export function montarMenu(bot: Bot, respostas: Resposta[]): string {
  const itens = doMenu(respostas);
  if (!itens.length) return "";
  return `${bot.menu_titulo}\n${itens.map((r) => `*${r.opcao}* · ${r.titulo}`).join("\n")}`;
}

const juntar = (...partes: string[]) => partes.map((p) => (p || "").trim()).filter(Boolean).join("\n\n");

export function decidir(p: { bot: Bot; respostas: Resposta[]; conversa: Conversa; texto: string; temTexto: boolean; agora: Date }): Decisao {
  const { bot, respostas, agora } = p;
  const conversa = { ...p.conversa };
  const t = normalizar(p.texto);
  const aberto = dentroDoHorario(bot.horario, bot.fuso, agora);
  const menu = montarMenu(bot, respostas);

  // 1. Atendimento humano em andamento: o bot fica quieto, a não ser que a conversa tenha parado há muito tempo.
  if (conversa.estado === "atendente") {
    const horas = conversa.ultima_em ? (agora.getTime() - new Date(conversa.ultima_em).getTime()) / 3600000 : Infinity;
    if (horas < bot.devolver_horas) return { textos: [], motivo: "com_atendente" };
    conversa.estado = "bot";
    conversa.nova = true;
  }

  const transferir = (texto: string, motivo: string): Decisao =>
    ({ textos: [juntar(texto || bot.msg_atendente, aberto ? "" : bot.fora_horario)], novoEstado: "atendente", motivo });

  // 2. Pedido de atendente.
  if (t && bot.palavras_atendente.some((w) => contem(t, w))) return transferir(bot.msg_atendente, "pedido_atendente");

  // 3. Saudação, conversa nova ou volta ao menu.
  if (conversa.nova || conversa.estado === "encerrada" || SAUDACOES.includes(t)) {
    return { textos: [juntar(aberto ? "" : bot.fora_horario, bot.boas_vindas, menu)], novoEstado: "bot", motivo: "saudacao" };
  }

  if (!p.temTexto) {
    return { textos: [juntar("Por aqui o atendimento automático entende só mensagens de texto.", menu || bot.nao_entendi)], motivo: "sem_texto" };
  }

  const aplicar = (r: Resposta, motivo: string): Decisao =>
    r.acao === "atendente" ? transferir(r.texto, motivo) : { textos: [r.texto], motivo };

  // 4. Número do menu.
  if (/^\d{1,2}$/.test(t)) {
    const r = doMenu(respostas).find((x) => x.opcao === Number(t));
    if (r) return aplicar(r, `menu_${r.opcao}`);
  }

  // 5. Palavra-chave (gatilhos de qualquer resposta ativa, na ordem cadastrada).
  const r = ativas(respostas).find((x) => (x.gatilhos || []).some((g) => contem(t, g)));
  if (r) return aplicar(r, "palavra");

  // 6. IA, se ligada para este bot.
  if (bot.ia_ativa) return { textos: [], usarIA: true, motivo: "ia" };

  // 7. Não entendi.
  return { textos: [juntar(bot.nao_entendi, menu)], motivo: "nao_entendi" };
}

export const MARCA_ATENDENTE = "[ATENDENTE]";

/** Instruções para a IA, com as informações do negócio e as respostas prontas do bot. */
export function instrucoesIA(bot: Bot & { ia_contexto: string }, respostas: Resposta[]): string {
  const prontas = ativas(respostas).filter((r) => r.acao === "responder" && r.texto)
    .map((r) => `- ${r.titulo}: ${r.texto}`).join("\n");
  return [
    `Você é o atendimento automático de "${bot.nome}" no WhatsApp.`,
    "Responda em português do Brasil, de forma cordial e direta, em no máximo 3 frases curtas. Pode usar *negrito* do WhatsApp com moderação.",
    "Use só as informações abaixo. Não invente preços, prazos, endereços, promoções nem dados que não estejam aqui.",
    `Se não souber a resposta, se a pessoa pedir para falar com alguém, fizer reclamação, quiser fechar pedido ou negociar, responda apenas ${MARCA_ATENDENTE}.`,
    "Nunca peça senhas, dados de cartão ou documentos.",
    "",
    "INFORMAÇÕES DO NEGÓCIO:",
    bot.ia_contexto?.trim() || "(sem informações cadastradas)",
    prontas ? `\nRESPOSTAS PRONTAS:\n${prontas}` : "",
  ].join("\n");
}
