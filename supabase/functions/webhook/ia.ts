// IA do wFAST: usa o provedor, o modelo e a chave da BK, salvos na Área da Equipe (Administrativo → IA, módulo BK).
// A chave fica em equipe.segredos e só a chave de serviço lê.
import type { Banco } from "./comum.ts";

export type Fala = { papel: "cliente" | "bot"; texto: string };

const PADRAO = { gemini: "gemini-2.5-flash", anthropic: "claude-haiku-5-5" };

export async function configIA(dbEquipe: Banco) {
  const { data } = await dbEquipe.from("segredos").select("chave, valor").like("chave", "ia_%");
  const s = Object.fromEntries((data || []).map((r) => [r.chave, r.valor])) as Record<string, string>;
  const provedor = (s.ia_provedor === "anthropic" ? "anthropic" : "gemini") as "gemini" | "anthropic";
  const chave = s[`ia_chave_${provedor}`];
  if (!chave) return null;
  return { provedor, chave, modelo: s[`ia_modelo_${provedor}`] || PADRAO[provedor] };
}

/** Junta falas seguidas do mesmo lado (as duas APIs pedem alternância) e garante que começa pelo cliente. */
function alternar(historico: Fala[]): Fala[] {
  const saida: Fala[] = [];
  for (const f of historico) {
    if (!f.texto.trim()) continue;
    const ult = saida[saida.length - 1];
    if (ult && ult.papel === f.papel) ult.texto += `\n${f.texto}`;
    else saida.push({ ...f });
  }
  while (saida.length && saida[0].papel !== "cliente") saida.shift();
  return saida;
}

export async function perguntarIA(cfg: NonNullable<Awaited<ReturnType<typeof configIA>>>, instrucoes: string, historico: Fala[]): Promise<string> {
  const falas = alternar(historico).slice(-12);
  if (!falas.length) return "";
  const sinal = AbortSignal.timeout(20000);
  if (cfg.provedor === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: sinal,
      headers: { "x-api-key": cfg.chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: cfg.modelo, max_tokens: 400, system: instrucoes,
        messages: falas.map((f) => ({ role: f.papel === "cliente" ? "user" : "assistant", content: f.texto })),
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`IA (Anthropic): ${j?.error?.message || r.status}`);
    return (j.content || []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("").trim();
  }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.modelo)}:generateContent`, {
    method: "POST", signal: sinal,
    headers: { "x-goog-api-key": cfg.chave, "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instrucoes }] },
      contents: falas.map((f) => ({ role: f.papel === "cliente" ? "user" : "model", parts: [{ text: f.texto }] })),
      generationConfig: { maxOutputTokens: 400, temperature: 0.4 },
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`IA (Gemini): ${j?.error?.message || r.status}`);
  return (j.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || "").join("").trim();
}
