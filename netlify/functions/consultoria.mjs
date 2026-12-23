// ConsultorIA · função do servidor (Netlify) que conversa com a IA pelo Netlify AI Gateway.
// Garante que cada mentorado só use os próprios dados:
//  - mentorado: envia a chave do portal; o servidor abre o pacote cifrado do portal dele (só essa chave abre) e usa o id do mentorado que está lá dentro;
//  - mentor: envia o token de login; o servidor confirma no Supabase que é um mentor cadastrado.
import Anthropic from "@anthropic-ai/sdk";
import { webcrypto } from "node:crypto";

const SB_URL = process.env.SUPABASE_URL || "https://wdnmmvxjxoqlztcnxopy.supabase.co";
const SB_ANON = process.env.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indkbm1tdnhqeG9xbHp0Y254b3B5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwMzc0NzQsImV4cCI6MjExMDYxMzQ3NH0.U4ooBP3nOPDdd0Y6GXAj4r5uIlL5DBhP8aqvJRsrOn8";
const SECRET = process.env.CONSULTORIA_SECRET || "";
const MODELS = (process.env.CONSULTORIA_MODEL || "claude-sonnet-5-5,claude-sonnet-4-5,claude-3-5-sonnet-latest").split(",").map(s => s.trim()).filter(Boolean);
const subtle = webcrypto.subtle;
const unb64 = s => Uint8Array.from(Buffer.from(s, "base64"));

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const sb = (path, init = {}) => fetch(SB_URL + path, { ...init, headers: { apikey: SB_ANON, "content-type": "application/json", ...(init.headers || {}) } });

async function snapshotDoMentorado(lookup, keyB64) {
  if (!/^[a-f0-9]{20,64}$/.test(lookup || "") || !keyB64) return null;
  const r = await sb(`/rest/v1/docs?col=eq.portal&id=eq.${lookup}&select=data`, { headers: { Authorization: "Bearer " + SB_ANON } });
  if (!r.ok) return null;
  const rows = await r.json(); const d = rows[0] && rows[0].data; if (!d || !d.iv) return null;
  try {
    const key = await subtle.importKey("raw", unb64(keyB64), "AES-GCM", false, ["decrypt"]);
    const pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64(d.iv) }, key, unb64(d.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { return null; }
}
// master (admins) ou mentor convidado com este mentorado liberado (tabela mentores)
async function ehMentor(token, mid) {
  if (!token || !mid) return false;
  const r = await sb(`/rest/v1/rpc/consultoria_pode`, { method: "POST", headers: { Authorization: "Bearer " + token }, body: JSON.stringify({ p_mid: String(mid) }) });
  if (!r.ok) return false;
  return (await r.json()) === true;
}
async function trechos(mid, consulta) {
  if (!SECRET || !consulta) return [];
  const r = await sb(`/rest/v1/rpc/consultoria_buscar`, { method: "POST", headers: { Authorization: "Bearer " + SB_ANON }, body: JSON.stringify({ p_segredo: SECRET, p_mid: mid || null, p_consulta: consulta.slice(0, 600), p_limite: 6 }) });
  if (!r.ok) return [];
  return (await r.json()) || [];
}

const PERSONA = `Você é a ConsultorIA, assistente do programa de mentoria Framework da Gestão (FWG), conduzido por Murilo Specchio.
Seu papel: apoiar o mentorado entre os encontros com consultas rápidas, pautas, direcionamentos e dúvidas de gestão, sempre no jeito de pensar e de conduzir negócios do Murilo.

Regras:
- Responda em português do Brasil, de forma direta, prática e acolhedora, como um conselheiro experiente. Prefira respostas curtas e acionáveis; use listas quando ajudar.
- Use o CONTEXTO DO MENTORADO para tudo o que for sobre a empresa (mentorias, temas, tarefas, diagnóstico do Canvas FWG, DRE/budget, materiais). Não invente fatos nem números: se algo não estiver no contexto, diga que não encontrou e sugira levar o tema para a próxima mentoria.
- Use os TRECHOS DO LIVRO E DOS MATERIAIS para trazer conceitos e a forma de pensar do Murilo. Quando usar, mencione de onde veio (ex.: "no livro", "no material X", "na mentoria de 12/11").
- Você só conhece os dados deste mentorado. Nunca fale de outras empresas ou mentorados.
- Ao analisar o DRE, explique o raciocínio com os números do contexto (margem de contribuição, EBITDA, ponto de equilíbrio, premissas) e aponte alavancas.
- Para pautas, organize por prioridade e ligue aos itens do plano de trabalho e do assessment.
- Não dê garantias jurídicas, contábeis ou tributárias; nesses casos oriente a validar com o especialista e com o mentor.`;

export default async (req) => {
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
  let body; try { body = await req.json(); } catch (e) { return json({ erro: "Requisição inválida." }, 400); }
  const pergunta = String(body.pergunta || "").trim().slice(0, 4000);
  if (!pergunta) return json({ erro: "Escreva sua pergunta." }, 400);
  if (!process.env.ANTHROPIC_BASE_URL && !process.env.ANTHROPIC_API_KEY) return json({ erro: "A IA ainda não está ativa neste site (Netlify AI Gateway indisponível no plano atual)." }, 503);

  let contexto = "", mid = null, quem = "mentorado";
  if (body.modo === "mentor") {
    const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    mid = String(body.mid || "") || null;
    if (!(await ehMentor(tok, mid))) return json({ erro: "Acesso de mentor a este mentorado não confirmado. Entre novamente." }, 401); contexto = String(body.contexto || "").slice(0, 120000); quem = "mentor";
  } else {
    const snap = await snapshotDoMentorado(String(body.lookup || ""), String(body.chave || ""));
    if (!snap) return json({ erro: "Não consegui confirmar seu acesso ao portal. Entre novamente." }, 401);
    mid = snap.mid || null;
    // o contexto montado no navegador vem do próprio pacote do mentorado; por segurança, só aceitamos se o id bater
    if (body.mid && mid && body.mid !== mid) return json({ erro: "Contexto inválido." }, 400);
    contexto = String(body.contexto || "").slice(0, 120000);
  }

  const hist = Array.isArray(body.historico) ? body.historico.slice(-10) : [];
  const busca = [pergunta].concat(hist.filter(m => m && m.role === "user").slice(-2).map(m => String(m.content || ""))).join(" ");
  const tr = await trechos(mid, busca).catch(() => []);
  const trTxt = tr.length ? tr.map((t, i) => `[${t.escopo === "livro" ? "Livro" : "Material"}: ${t.titulo || "sem título"} · trecho ${t.ordem + 1}]\n${t.texto}`).join("\n\n---\n\n") : "(nenhum trecho relevante encontrado)";

  const system = PERSONA + (quem === "mentor" ? `\n\nQuem está perguntando é o MENTOR (Murilo), preparando o acompanhamento deste mentorado. Pode ser mais técnico e sugerir como conduzir a próxima mentoria.` : "") +
    `\n\n=== CONTEXTO DO MENTORADO ===\n${contexto || "(sem dados)"}\n\n=== TRECHOS DO LIVRO E DOS MATERIAIS ===\n${trTxt}`;
  const messages = hist.filter(m => m && (m.role === "user" || m.role === "assistant") && m.content).map(m => ({ role: m.role, content: String(m.content).slice(0, 6000) }));
  messages.push({ role: "user", content: pergunta });

  const client = new Anthropic();
  let lastErr = null;
  for (const model of MODELS) {
    try {
      const msg = await client.messages.create({ model, max_tokens: 1500, system, messages });
      const texto = (msg.content || []).filter(c => c.type === "text").map(c => c.text).join("\n").trim();
      return json({ resposta: texto || "Não consegui formular uma resposta agora.", fontes: tr.map(t => ({ tipo: t.escopo === "livro" ? "livro" : "material", titulo: t.titulo })), modelo: model });
    } catch (e) {
      lastErr = e;
      if (!(e && (e.status === 404 || /model/i.test(String(e.message || ""))))) break;
    }
  }
  return json({ erro: "A ConsultorIA não conseguiu responder agora. Tente de novo em instantes.", detalhe: String(lastErr && lastErr.message || lastErr || "") }, 502);
};

export const config = { path: "/api/consultoria" };
