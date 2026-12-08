// wfast-webhook: recebe as mensagens do WhatsApp (API oficial da Meta) e responde pelo bot certo.
// GET  = verificação do webhook pela Meta (hub.verify_token igual ao secret WFAST_VERIFY_TOKEN).
// POST = eventos da Meta, assinados com o segredo do app (secret META_APP_SECRET, cabeçalho X-Hub-Signature-256).
// Responde 200 na hora e processa em segundo plano, para a Meta não reenviar o evento.
import { Banco, enviarTexto, GRAPH, servico } from "./comum.ts";
import { Bot, decidir, instrucoesIA, MARCA_ATENDENTE, montarMenu, Resposta } from "./motor.ts";
import { configIA, Fala, perguntarIA } from "./ia.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

async function assinaturaValida(corpo: string, cabecalho: string | null): Promise<boolean> {
  const segredo = Deno.env.get("META_APP_SECRET");
  if (!segredo || !cabecalho?.startsWith("sha256=")) return false;
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const assinatura = new Uint8Array(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(corpo)));
  const esperado = "sha256=" + [...assinatura].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (esperado.length !== cabecalho.length) return false;
  let dif = 0;
  for (let i = 0; i < esperado.length; i++) dif |= esperado.charCodeAt(i) ^ cabecalho.charCodeAt(i);
  return dif === 0;
}

type Msg = {
  from: string; id: string; type: string;
  text?: { body: string }; button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
};

const textoDe = (m: Msg) => m.text?.body || m.button?.text || m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "";

async function historico(db: Banco, conversaId: number): Promise<Fala[]> {
  const { data } = await db.from("wfast_mensagens").select("autor, texto").eq("conversa_id", conversaId)
    .order("criado_em", { ascending: false }).limit(12);
  return (data || []).reverse().map((m) => ({ papel: m.autor === "cliente" ? "cliente" : "bot", texto: m.texto }));
}

async function processarMensagem(db: Banco, bot: Bot & Record<string, any>, respostas: Resposta[], m: Msg, nome: string | null) {
  const texto = textoDe(m);
  const agora = new Date();

  let { data: conversa } = await db.from("wfast_conversas").select("*").eq("bot_id", bot.id).eq("wa_id", m.from).maybeSingle();
  const nova = !conversa;
  if (nova) {
    const r = await db.from("wfast_conversas").insert({ bot_id: bot.id, wa_id: m.from, nome }).select().single();
    if (r.error) { // outra entrega simultânea criou a conversa
      conversa = (await db.from("wfast_conversas").select("*").eq("bot_id", bot.id).eq("wa_id", m.from).single()).data;
    } else conversa = r.data;
  }
  if (!conversa) return;

  // Grava a entrada; se a Meta reenviou o mesmo evento, o wamid repetido barra aqui.
  const ent = await db.from("wfast_mensagens").insert({ conversa_id: conversa.id, direcao: "entrada", autor: "cliente", texto: texto || `[${m.type}]`, wamid: m.id });
  if (ent.error) { if (ent.error.code !== "23505") console.error(ent.error); return; }

  const decisao = decidir({
    bot, respostas, agora, texto, temTexto: !!texto,
    conversa: { nova, estado: conversa.estado, ultima_em: nova ? null : conversa.ultima_em },
  });
  await db.from("wfast_conversas").update({
    nome: nome || conversa.nome, ultima_entrada_em: agora.toISOString(), ultima_em: agora.toISOString(),
    nao_lidas: conversa.nao_lidas + (decisao.motivo === "com_atendente" ? 1 : 0),
  }).eq("id", conversa.id);

  if (!bot.ativo) return; // bot pausado: guarda a conversa e não responde

  const token = (await db.from("wfast_segredos_bot").select("access_token").eq("bot_id", bot.id).maybeSingle()).data?.access_token;
  if (!token) { console.error(`wFAST: bot ${bot.id} sem token da Meta`); return; }

  // Marca como lida (os dois tracinhos azuis). Falha aqui não atrapalha a resposta.
  fetch(`${GRAPH}/${bot.phone_number_id}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: m.id }),
  }).catch(() => {});

  let textos = decisao.textos;
  let autor: "bot" | "ia" = "bot";
  let novoEstado = decisao.novoEstado;
  if (decisao.usarIA) {
    const fallback = [[bot.nao_entendi, montarMenu(bot, respostas)].filter(Boolean).join("\n\n")];
    try {
      const cfg = await configIA(servico());
      const resp = cfg ? await perguntarIA(cfg, instrucoesIA(bot as any, respostas), await historico(db, conversa.id)) : "";
      if (!resp) textos = fallback;
      else if (resp.includes(MARCA_ATENDENTE)) { textos = [bot.msg_atendente]; novoEstado = "atendente"; }
      else { textos = [resp]; autor = "ia"; }
    } catch (e) {
      console.error(e);
      textos = fallback;
    }
  }

  for (const t of textos.filter((x) => x.trim())) {
    try {
      const wamid = await enviarTexto(token, bot.phone_number_id, m.from, t);
      await db.from("wfast_mensagens").insert({ conversa_id: conversa.id, direcao: "saida", autor, texto: t, wamid, status: "sent" });
    } catch (e) { console.error(e); }
  }
  if (novoEstado && novoEstado !== conversa.estado) {
    await db.from("wfast_conversas").update({ estado: novoEstado, nao_lidas: novoEstado === "atendente" ? Math.max(1, conversa.nao_lidas) : 0 }).eq("id", conversa.id);
  }
}

async function processar(evento: any) {
  const db = servico();
  for (const entrada of evento?.entry || []) {
    for (const mudanca of entrada.changes || []) {
      if (mudanca.field !== "messages") continue;
      const v = mudanca.value || {};
      for (const s of v.statuses || []) {
        await db.from("wfast_mensagens").update({ status: s.status }).eq("wamid", s.id);
      }
      if (!v.messages?.length) continue;
      const { data: bot } = await db.from("wfast_bots").select("*").eq("phone_number_id", v.metadata?.phone_number_id).maybeSingle();
      if (!bot) { console.warn(`wFAST: número ${v.metadata?.phone_number_id} sem bot cadastrado`); continue; }
      const { data: respostas } = await db.from("wfast_respostas").select("*").eq("bot_id", bot.id);
      for (const m of v.messages as Msg[]) {
        const nome = (v.contacts || []).find((c: any) => c.wa_id === m.from)?.profile?.name || null;
        try { await processarMensagem(db, bot, (respostas || []) as Resposta[], m, nome); } catch (e) { console.error(e); }
      }
    }
  }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" && Deno.env.get("WFAST_VERIFY_TOKEN") &&
      url.searchParams.get("hub.verify_token") === Deno.env.get("WFAST_VERIFY_TOKEN");
    return ok ? new Response(url.searchParams.get("hub.challenge") || "", { status: 200 }) : new Response("Proibido", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  const corpo = await req.text();
  if (!(await assinaturaValida(corpo, req.headers.get("x-hub-signature-256")))) return new Response("Assinatura inválida", { status: 401 });
  let evento: unknown;
  try { evento = JSON.parse(corpo); } catch { return new Response("JSON inválido", { status: 400 }); }
  EdgeRuntime.waitUntil(processar(evento).catch((e) => console.error(e)));
  return new Response("ok", { status: 200 });
});
