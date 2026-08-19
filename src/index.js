#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE = "http://api.bukvarix.com/v1";
const API_KEY = process.env.BUKVARIX_API_KEY || "free";

// Regions enum per docs
const REGIONS = ["msk","gmsk","spb","rus","nsk","ekb","kzn","nnv","kry","che","sam","ufa","rnd","krr","oms","vrn","prm","vlg","sar","tmn","tom","gkiev","minsk","gminsk","nursul"];

// ---- helpers ----
async function bukvarixFetch(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  // strip BOM
  const body = text.replace(/^\uFEFF/, "");
  if (!res.ok) {
    throw new Error(`Bukvarix ${res.status} ${res.statusText}: ${body.slice(0, 2000)}`);
  }
  return body;
}

function parseJsonBody(body, jsonType = "object") {
  try {
    const j = JSON.parse(body);
    return j;
  } catch {
    return body;
  }
}

function formatToContent(body, format) {
  // for txt/csv/tsv return as text, for json try pretty
  if (format === "json") {
    try {
      const j = JSON.parse(body.replace(/^\uFEFF/, ""));
      return JSON.stringify(j, null, 2).slice(0, 50000);
    } catch { return body.slice(0, 50000); }
  }
  return body.slice(0, 50000);
}

// csv/json column docs
const KW_COLS = "keyword | words_count | chars_count | broad_freq (Весь мир) | exact_freq (\"!точная\")";
const DOMAIN_COLS = "keyword | freq? | words | chars | ... (see header=1 for exact cols; varies by report)";

const server = new McpServer({ name: "bukvarix-mcp", version: "1.0.0" });

// ---------- 1. keywords (simple) ----------
server.tool(
  "bukvarix_keywords",
  `Простой поиск ключевых слов по одной фразе (GET /v1/keywords/). Возвращает список фраз с частотностями. Колонки: ${KW_COLS}. Поддерживает синтаксис Букварикса: * (шаблон), !точная, ~ и т.д.`,
  {
    q: z.string().describe("Ключевое слово/фраза для поиска (напр. 'пластиковые окна', 'строител* товары', '!пластиковые !окна')"),
    num: z.number().int().min(1).max(1000000).optional().describe("Кол-во строк (дефолт 250, макс 1000000 на free)"),
    format: z.enum(["txt","json","csv","tsv"]).optional().describe("Формат ответа (дефолт json)"),
    header: z.boolean().optional().describe("Включать заголовки (для csv/tsv, дефолт true)"),
    json_type: z.enum(["object","array"]).optional().describe("Тип json (дефолт object)"),
    result_count: z.boolean().optional().describe("Если true — вернуть только общее кол-во результатов"),
    report_type: z.enum(["report","word_analysis"]).optional().describe("report (дефолт) или word_analysis (разбор слов)"),
    api_key: z.string().optional().describe("API ключ (дефолт env BUKVARIX_API_KEY или 'free')"),
  },
  async (p) => {
    const key = p.api_key || API_KEY;
    const fmt = p.format || "json";
    const params = new URLSearchParams({ q: p.q, api_key: key });
    if (p.num) params.set("num", String(p.num));
    params.set("format", fmt);
    if (p.header !== undefined) params.set("header", p.header ? "1" : "0");
    if (p.json_type) params.set("json_type", p.json_type);
    if (p.result_count) params.set("result_count", "1");
    if (p.report_type) params.set("report_type", p.report_type);
    const url = `${BASE}/keywords/?${params}`;
    const body = await bukvarixFetch(url);
    const preview = formatToContent(body, fmt);
    const hint = fmt === "json" ? `Колонки: ${KW_COLS}` : "";
    return { content: [{ type: "text", text: `${hint}\nURL: ${url}\n\n${preview}` }] };
  }
);

// ---------- 2. mkeywords (extended) ----------
server.tool(
  "bukvarix_mkeywords",
  `Расширенный поиск по списку фраз (POST /v1/mkeywords/). До 100 фраз в q, до 250 в q2 (исключения) на free. Каждая фраза — с новой строки.`,
  {
    q: z.string().describe("Список фраз для поиска, каждая с новой строки (до 100 на free, напр. 'пластиковые окна\\nдеревянные окна')"),
    q2: z.string().optional().describe("Список фраз-исключений, каждая с новой строки (до 250 на free)"),
    num: z.number().int().min(1).max(1000000).optional().describe("Кол-во строк"),
    format: z.enum(["txt","json","csv","tsv"]).optional().describe("Формат (дефолт json)"),
    header: z.boolean().optional().describe("Заголовки для csv/tsv"),
    json_type: z.enum(["object","array"]).optional().describe("Тип json"),
    result_count: z.boolean().optional().describe("Только кол-во результатов"),
    report_type: z.enum(["report","word_analysis"]).optional().describe("report | word_analysis"),
    api_key: z.string().optional().describe("API ключ"),
  },
  async (p) => {
    const key = p.api_key || API_KEY;
    const fmt = p.format || "json";
    const form = new URLSearchParams();
    form.set("q", p.q);
    form.set("api_key", key);
    if (p.q2) form.set("q2", p.q2);
    form.set("format", fmt);
    if (p.num) form.set("num", String(p.num));
    if (p.header !== undefined) form.set("header", p.header ? "1" : "0");
    if (p.json_type) form.set("json_type", p.json_type);
    if (p.result_count) form.set("result_count", "1");
    if (p.report_type) form.set("report_type", p.report_type);
    const body = await bukvarixFetch(`${BASE}/mkeywords/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const preview = formatToContent(body, fmt);
    return { content: [{ type: "text", text: `POST ${BASE}/mkeywords/  q=${p.q.split("\n").length} фраз${p.q2 ? `, q2=${p.q2.split("\n").length} исключений` : ""}\nКолонки: ${KW_COLS}\n\n${preview}` }] };
  }
);

// ---------- 3. site (1 domain) ----------
server.tool(
  "bukvarix_site",
  `Ключевые слова одного домена (GET /v1/site/). Домен без протокола: wildberries.ru или sub.example.com. Кириллические — кириллицей (percent-encode автоматически).`,
  {
    q: z.string().describe("Домен (напр. wildberries.ru)"),
    num: z.number().int().min(1).max(1000000).optional().describe("Кол-во строк (дефолт 250)"),
    format: z.enum(["txt","json","csv","tsv"]).optional().describe("Формат (дефолт json)"),
    region: z.enum(REGIONS).optional().describe("Регион (msk дефолт; rus, spb, gmsk и т.д.)"),
    header: z.boolean().optional().describe("Заголовки csv/tsv"),
    json_type: z.enum(["object","array"]).optional().describe("Тип json"),
    result_count: z.boolean().optional().describe("Только кол-во результатов"),
    api_key: z.string().optional().describe("API ключ"),
  },
  async (p) => {
    const key = p.api_key || API_KEY;
    const fmt = p.format || "json";
    const params = new URLSearchParams({ q: p.q, api_key: key });
    if (p.num) params.set("num", String(p.num));
    params.set("format", fmt);
    if (p.region) params.set("region", p.region);
    if (p.header !== undefined) params.set("header", p.header ? "1" : "0");
    if (p.json_type) params.set("json_type", p.json_type);
    if (p.result_count) params.set("result_count", "1");
    const url = `${BASE}/site/?${params}`;
    const body = await bukvarixFetch(url);
    return { content: [{ type: "text", text: `URL: ${url}\nКолонки: ${DOMAIN_COLS}\n\n${formatToContent(body, fmt)}` }] };
  }
);

// ---------- 4. site_cmp (2 domains) ----------
server.tool(
  "bukvarix_site_cmp",
  `Сравнение двух доменов (GET /v1/site_cmp/). comparison_type: intersect (общие, дефолт), domain1_uniq, domain2_uniq.`,
  {
    q: z.string().describe("Первый домен"),
    q2: z.string().describe("Второй домен"),
    comparison_type: z.enum(["intersect","domain1_uniq","domain2_uniq"]).optional().describe("Тип сравнения (дефолт intersect)"),
    num: z.number().int().min(1).max(1000000).optional().describe("Кол-во строк"),
    format: z.enum(["txt","json","csv","tsv"]).optional().describe("Формат (дефолт json)"),
    region: z.enum(REGIONS).optional().describe("Регион"),
    header: z.boolean().optional().describe("Заголовки csv/tsv"),
    json_type: z.enum(["object","array"]).optional().describe("Тип json"),
    result_count: z.boolean().optional().describe("Только кол-во"),
    api_key: z.string().optional().describe("API ключ"),
  },
  async (p) => {
    const key = p.api_key || API_KEY;
    const fmt = p.format || "json";
    const params = new URLSearchParams({ q: p.q, q2: p.q2, api_key: key });
    if (p.comparison_type) params.set("comparison_type", p.comparison_type);
    if (p.num) params.set("num", String(p.num));
    params.set("format", fmt);
    if (p.region) params.set("region", p.region);
    if (p.header !== undefined) params.set("header", p.header ? "1" : "0");
    if (p.json_type) params.set("json_type", p.json_type);
    if (p.result_count) params.set("result_count", "1");
    const url = `${BASE}/site_cmp/?${params}`;
    const body = await bukvarixFetch(url);
    return { content: [{ type: "text", text: `URL: ${url}\ncomparison_type=${p.comparison_type || "intersect"}\n\n${formatToContent(body, fmt)}` }] };
  }
);

// ---------- 5. site_mcmp (N domains, POST) ----------
server.tool(
  "bukvarix_site_mcmp",
  `Сравнение нескольких доменов — 3..10 (POST /v1/site_mcmp/). Домены — каждый с новой строки в q.`,
  {
    q: z.string().describe("Список доменов, каждый с новой строки (3..10, напр. 'wildberries.ru\\nlamoda.ru\\nozon.ru')"),
    num: z.number().int().min(1).max(1000000).optional().describe("Кол-во строк"),
    format: z.enum(["txt","json","csv","tsv"]).optional().describe("Формат (дефолт json)"),
    region: z.enum(REGIONS).optional().describe("Регион"),
    header: z.boolean().optional().describe("Заголовки csv/tsv"),
    json_type: z.enum(["object","array"]).optional().describe("Тип json"),
    api_key: z.string().optional().describe("API ключ"),
  },
  async (p) => {
    const key = p.api_key || API_KEY;
    const fmt = p.format || "json";
    const form = new URLSearchParams();
    form.set("q", p.q);
    form.set("api_key", key);
    form.set("format", fmt);
    if (p.num) form.set("num", String(p.num));
    if (p.region) form.set("region", p.region);
    if (p.header !== undefined) form.set("header", p.header ? "1" : "0");
    if (p.json_type) form.set("json_type", p.json_type);
    const body = await bukvarixFetch(`${BASE}/site_mcmp/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const domains = p.q.split("\n").filter(Boolean);
    return { content: [{ type: "text", text: `POST ${BASE}/site_mcmp/  domains=${domains.join(", ")}\n\n${formatToContent(body, fmt)}` }] };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
main().catch((e) => { console.error(e); process.exit(1); });
