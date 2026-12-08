// Código comum às Edge Functions do wFAST (wfast-webhook e wfast-painel).
// Fonte: supabase/functions/_compartilhado/. Cópias idênticas em webhook/ e painel/ (o deploy envia cada pasta sozinha);
// o teste testes/copias.test.mjs confere que as cópias são iguais.
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

// Cliente do banco em qualquer área (schema).
// deno-lint-ignore no-explicit-any
export type Banco = SupabaseClient<any, any, any>;

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export class Erro extends Error {
  constructor(public status: number, mensagem: string) { super(mensagem); }
}

export function resposta(dados: unknown, status = 200) {
  return new Response(JSON.stringify(dados), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

/** Cliente com a chave de serviço. O wFAST é uma subárea da BK: as tabelas ficam na área equipe, com o prefixo wfast_. */
export function servico(area = "equipe"): Banco {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    db: { schema: area },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Versão da Graph API da Meta. Cada versão vale cerca de dois anos; ao trocar, teste o envio pela Área da Equipe.
export const GRAPH = "https://graph.facebook.com/v23.0";

/** Token da Meta de um bot (fica em equipe.wfast_segredos_bot, que só a chave de serviço lê). */
export async function tokenDoBot(db: Banco, botId: string): Promise<string> {
  const { data } = await db.from("wfast_segredos_bot").select("access_token").eq("bot_id", botId).maybeSingle();
  if (!data?.access_token) throw new Erro(400, "Este bot ainda não tem o token da Meta. Salve o token na Área da Equipe.");
  return data.access_token;
}

/** Envia uma mensagem de texto pelo número do bot. Devolve o id da mensagem na Meta (wamid). */
export async function enviarTexto(token: string, phoneNumberId: string, para: string, texto: string): Promise<string | null> {
  const r = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: para, type: "text", text: { preview_url: false, body: texto.slice(0, 4096) } }),
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Erro(502, `A Meta recusou o envio: ${j?.error?.message || r.status}`);
  return j?.messages?.[0]?.id ?? null;
}
