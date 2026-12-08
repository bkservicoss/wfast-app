// wfast-painel: ações da Área da Equipe que precisam do token da Meta (que o site nunca vê).
// Quem chama precisa estar logado e ter a área "wfast" no módulo BK (equipe.pode('wfast', 'bk')).
// Ações: salvar_token, testar, enviar (resposta da equipe numa conversa) e info (endereço do webhook).
import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS, enviarTexto, Erro, GRAPH, resposta, servico, tokenDoBot } from "./comum.ts";

async function usuarioComAcesso(req: Request): Promise<string> {
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+/i.test(auth)) throw new Erro(401, "Faça login para continuar.");
  const usuario = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    db: { schema: "equipe" }, global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error } = await usuario.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
  if (error || !u.user) throw new Erro(401, "Sessão expirada. Entre de novo.");
  const { data: pode } = await usuario.rpc("pode", { p_area: "wfast", p_modulo: "bk" });
  if (!pode) throw new Erro(403, "Você não tem acesso ao wFAST.");
  return u.user.id;
}

const ACOES: Record<string, (c: any, userId: string) => Promise<unknown>> = {
  async info() {
    return {
      webhook: `${Deno.env.get("SUPABASE_URL")}/functions/v1/wfast-webhook`,
      verificacao_pronta: !!Deno.env.get("WFAST_VERIFY_TOKEN"),
      segredo_app_pronto: !!Deno.env.get("META_APP_SECRET"),
    };
  },

  async salvar_token(c) {
    const token = String(c.token || "").trim();
    if (token.length < 20 || /\s/.test(token)) throw new Erro(400, "Esse token não parece válido. Copie de novo na Meta.");
    const db = servico();
    const { data: bot } = await db.from("wfast_bots").select("id").eq("id", c.bot_id).maybeSingle();
    if (!bot) throw new Erro(404, "Bot não encontrado.");
    const { error } = await db.from("wfast_segredos_bot").upsert({ bot_id: bot.id, access_token: token, atualizado_em: new Date().toISOString() });
    if (error) throw new Erro(500, error.message);
    return { ok: true };
  },

  async testar(c) {
    const db = servico();
    const { data: bot } = await db.from("wfast_bots").select("id, phone_number_id").eq("id", c.bot_id).maybeSingle();
    if (!bot) throw new Erro(404, "Bot não encontrado.");
    if (!bot.phone_number_id) throw new Erro(400, "Preencha a identificação do número de telefone antes de testar.");
    const token = await tokenDoBot(db, bot.id);
    const r = await fetch(`${GRAPH}/${bot.phone_number_id}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Erro(400, `A Meta não aceitou: ${j?.error?.message || r.status}`);
    return { numero: j.display_phone_number, nome: j.verified_name, qualidade: j.quality_rating, verificacao: j.code_verification_status };
  },

  async enviar(c, userId) {
    const texto = String(c.texto || "").trim();
    if (!texto) throw new Erro(400, "Escreva a mensagem.");
    const db = servico();
    const { data: conv } = await db.from("wfast_conversas").select("*, wfast_bots(id, phone_number_id)").eq("id", c.conversa_id).maybeSingle();
    if (!conv) throw new Erro(404, "Conversa não encontrada.");
    const desde = conv.ultima_entrada_em ? Date.now() - new Date(conv.ultima_entrada_em).getTime() : Infinity;
    if (desde > 24 * 3600000) {
      throw new Erro(400, "A janela de 24 horas da Meta fechou. Só dá para responder depois que o cliente mandar uma nova mensagem.");
    }
    const token = await tokenDoBot(db, conv.bot_id);
    const wamid = await enviarTexto(token, conv.wfast_bots.phone_number_id, conv.wa_id, texto);
    await db.from("wfast_mensagens").insert({ conversa_id: conv.id, direcao: "saida", autor: "equipe", user_id: userId, texto, wamid, status: "sent" });
    await db.from("wfast_conversas").update({ estado: "atendente", responsavel: conv.responsavel || userId, nao_lidas: 0, ultima_em: new Date().toISOString() }).eq("id", conv.id);
    return { ok: true };
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);
  try {
    const corpo = await req.json().catch(() => ({}));
    const acao = ACOES[corpo?.acao];
    if (!acao) throw new Erro(400, "Ação desconhecida.");
    const userId = await usuarioComAcesso(req);
    return resposta(await acao(corpo, userId));
  } catch (e) {
    const status = e instanceof Erro ? e.status : 500;
    if (status === 500) console.error(e);
    return resposta({ erro: e instanceof Erro ? e.message : "Erro interno. Tente de novo." }, status);
  }
});
