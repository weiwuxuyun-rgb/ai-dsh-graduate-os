#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const readline = require('node:readline');
const crypto = require('node:crypto');

const LIBRARY_PATH = process.env.LITERATURE_LIBRARY_PATH
  || path.join(process.cwd(), '.grad-os', 'literature', 'library.json');
const ZOTERO_BASE = (process.env.ZOTERO_API_BASE || 'http://127.0.0.1:23119/api/users/0').replace(/\/+$/, '');
const SERVER_NAME = 'literature-local';
const SERVER_VERSION = '1.0.0';

function log(...args) {
  process.stderr.write('[literature-mcp] ' + args.join(' ') + '\n');
}

function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n');
}

function ok(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function fail(id, message) {
  send({ jsonrpc: '2.0', id, error: { code: -32000, message: String(message || 'unknown error') } });
}

async function zoteroFetch(endpoint, params) {
  const url = new URL(ZOTERO_BASE + endpoint);
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && String(value) !== '') url.searchParams.set(key, String(value));
  }
  let response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(12000),
      headers: { 'Zotero-API-Version': '3', Accept: 'application/json' },
    });
  } catch (error) {
    throw new Error(`无法连接 Zotero 本地 API（${ZOTERO_BASE}）：${error.message}。请确认 Zotero 正在运行，并在 设置 → 高级 中开启“允许其他应用与 Zotero 通信”。`);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Zotero 本地 API ${response.status}: ${body.slice(0, 300)}`);
  }
  const total = Number(response.headers.get('Total-Results') || 0);
  const data = await response.json();
  return { data, total };
}

function creatorName(creator) {
  if (!creator || typeof creator !== 'object') return '';
  if (creator.name) return String(creator.name);
  return [creator.firstName, creator.lastName].filter(Boolean).join(' ');
}

function mapZoteroItem(item) {
  const data = item && item.data ? item.data : {};
  return {
    key: item.key,
    version: item.version,
    type: data.itemType || '',
    title: data.title || '',
    authors: (data.creators || []).map(creatorName).filter(Boolean),
    date: data.date || '',
    doi: data.DOI || '',
    url: data.url || '',
    abstract: data.abstractNote || '',
    tags: (data.tags || []).map((tag) => tag.tag).filter(Boolean),
    collections: data.collections || [],
    source: 'zotero',
  };
}

function mapCrossrefItem(item) {
  const authors = (item.author || []).map((author) => [author.given, author.family].filter(Boolean).join(' ')).filter(Boolean);
  const abstract = String(item.abstract || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const year = item.issued && item.issued['date-parts'] && item.issued['date-parts'][0]
    ? item.issued['date-parts'][0][0]
    : '';
  return {
    title: Array.isArray(item.title) ? item.title[0] : (item.title || ''),
    authors,
    year,
    date: year ? String(year) : '',
    doi: item.DOI || '',
    url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : ''),
    abstract,
    journal: Array.isArray(item['container-title']) ? item['container-title'][0] : (item['container-title'] || ''),
    type: item.type || '',
    source: 'crossref',
  };
}

async function ensureLibrary() {
  await fsp.mkdir(path.dirname(LIBRARY_PATH), { recursive: true });
  try {
    const raw = await fsp.readFile(LIBRARY_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return { version: 1, items: [] };
    return parsed;
  } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, items: [] };
    throw new Error(`本地文献库读取失败：${error.message}`);
  }
}

async function saveLibrary(library) {
  await fsp.mkdir(path.dirname(LIBRARY_PATH), { recursive: true });
  const temp = LIBRARY_PATH + '.tmp-' + process.pid;
  await fsp.writeFile(temp, JSON.stringify(library, null, 2), 'utf8');
  await fsp.rename(temp, LIBRARY_PATH);
}

function normalizeAuthors(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(/[;；,，、]/).map((item) => item.trim()).filter(Boolean);
  return [];
}

function normalizeTags(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(/[;；,，、]/).map((item) => item.trim()).filter(Boolean);
  return [];
}

function findLibraryItems(library, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return library.items;
  return library.items.filter((item) => {
    const haystack = [item.title, item.abstract, item.doi, (item.authors || []).join(' '), (item.tags || []).join(' '), item.notes]
      .filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(needle);
  });
}

function bibtexEscape(value) {
  return String(value || '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}

function makeBibKey(item) {
  const first = (item.authors && item.authors[0]) || 'ref';
  const surname = first.split(/\s+/).pop() || 'ref';
  const year = String(item.year || item.date || '').match(/\d{4}/)?.[0] || 'n.d.';
  const word = String(item.title || 'work').split(/\s+/).find((part) => part.length > 2) || 'work';
  return (surname + year + word).replace(/[^A-Za-z0-9]/g, '').slice(0, 60) || 'ref';
}

function toBibtex(item) {
  const type = item.type === 'journal-article' || item.journal ? 'article' : 'misc';
  const fields = [
    ['title', item.title],
    ['author', (item.authors || []).join(' and ')],
    ['year', item.year || (String(item.date || '').match(/\d{4}/) || [''])[0]],
    ['journal', item.journal],
    ['doi', item.doi],
    ['url', item.url],
    ['note', item.notes],
  ].filter(([, value]) => value);
  return `@${type}{${makeBibKey(item)},\n` + fields.map(([key, value]) => `  ${key} = {${bibtexEscape(value)}}`).join(',\n') + '\n}';
}

async function executeTool(name, args) {
  const input = args || {};
  if (name === 'zotero_status') {
    const { data, total } = await zoteroFetch('/items', { limit: 1 });
    return {
      ok: true,
      api: ZOTERO_BASE,
      totalItems: total,
      sampleCount: Array.isArray(data) ? data.length : 0,
      libraryPath: LIBRARY_PATH,
    };
  }
  if (name === 'zotero_search') {
    const limit = Math.max(1, Math.min(50, Number(input.limit) || 20));
    const params = { limit, sort: 'dateModified', direction: 'desc' };
    if (input.query) params.q = String(input.query);
    const { data, total } = await zoteroFetch('/items', params);
    return { ok: true, total, returned: data.length, items: data.map(mapZoteroItem) };
  }
  if (name === 'zotero_item') {
    const key = String(input.key || '').trim();
    if (!key) throw new Error('缺少 Zotero item key');
    const { data } = await zoteroFetch('/items/' + encodeURIComponent(key));
    return { ok: true, item: mapZoteroItem(data) };
  }
  if (name === 'zotero_collections') {
    const { data } = await zoteroFetch('/collections', { limit: 100 });
    return {
      ok: true,
      collections: data.map((item) => ({
        key: item.key,
        name: item.data && item.data.name,
        parentCollection: item.data && item.data.parentCollection,
      })),
    };
  }
  if (name === 'literature_list') {
    const library = await ensureLibrary();
    const limit = Math.max(1, Math.min(200, Number(input.limit) || 50));
    return { ok: true, total: library.items.length, items: library.items.slice(0, limit) };
  }
  if (name === 'literature_search') {
    const library = await ensureLibrary();
    const limit = Math.max(1, Math.min(200, Number(input.limit) || 50));
    const items = findLibraryItems(library, input.query).slice(0, limit);
    return { ok: true, total: items.length, items, libraryPath: LIBRARY_PATH };
  }
  if (name === 'literature_add') {
    const title = String(input.title || '').trim();
    if (!title) throw new Error('缺少文献标题');
    const library = await ensureLibrary();
    const item = {
      id: 'lit-' + Date.now().toString(36) + '-' + crypto.randomUUID().slice(0, 6),
      title,
      authors: normalizeAuthors(input.authors),
      year: String(input.year || '').trim(),
      date: String(input.date || input.year || '').trim(),
      doi: String(input.doi || '').trim(),
      url: String(input.url || '').trim(),
      journal: String(input.journal || '').trim(),
      abstract: String(input.abstract || '').trim(),
      notes: String(input.notes || '').trim(),
      tags: normalizeTags(input.tags),
      zoteroKey: String(input.zoteroKey || '').trim(),
      source: String(input.source || 'manual').trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    library.items.unshift(item);
    await saveLibrary(library);
    return { ok: true, item, total: library.items.length, libraryPath: LIBRARY_PATH };
  }
  if (name === 'literature_import_zotero') {
    const key = String(input.key || '').trim();
    if (!key) throw new Error('缺少 Zotero item key');
    const { data } = await zoteroFetch('/items/' + encodeURIComponent(key));
    const mapped = mapZoteroItem(data);
    const library = await ensureLibrary();
    const existing = library.items.find((item) => item.zoteroKey === key);
    if (existing) return { ok: true, alreadyExists: true, item: existing, total: library.items.length };
    const item = {
      id: 'lit-' + Date.now().toString(36) + '-' + crypto.randomUUID().slice(0, 6),
      title: mapped.title,
      authors: mapped.authors,
      year: (mapped.date.match(/\d{4}/) || [''])[0],
      date: mapped.date,
      doi: mapped.doi,
      url: mapped.url,
      journal: '',
      abstract: mapped.abstract,
      notes: String(input.notes || '').trim(),
      tags: mapped.tags,
      zoteroKey: key,
      source: 'zotero',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    library.items.unshift(item);
    await saveLibrary(library);
    return { ok: true, item, total: library.items.length, libraryPath: LIBRARY_PATH };
  }
  if (name === 'literature_remove') {
    const id = String(input.id || '').trim();
    if (!id) throw new Error('缺少文献 id');
    const library = await ensureLibrary();
    const before = library.items.length;
    library.items = library.items.filter((item) => item.id !== id);
    if (library.items.length === before) throw new Error('未找到该文献 id');
    await saveLibrary(library);
    return { ok: true, removed: id, total: library.items.length };
  }
  if (name === 'literature_export_bibtex') {
    const library = await ensureLibrary();
    const items = findLibraryItems(library, input.query);
    return { ok: true, count: items.length, bibtex: items.map(toBibtex).join('\n\n') };
  }
  if (name === 'external_search') {
    const query = String(input.query || '').trim();
    if (!query) throw new Error('缺少检索关键词');
    const limit = Math.max(1, Math.min(20, Number(input.limit) || 8));
    let response;
    try {
      response = await fetch('https://api.crossref.org/works?query=' + encodeURIComponent(query) + '&rows=' + limit, {
        signal: AbortSignal.timeout(15000),
        headers: { 'User-Agent': 'GraduateOS-LiteratureMCP/1.0 (mailto:local@example.invalid)' },
      });
    } catch (error) {
      throw new Error(`Crossref 检索失败（当前网络可能不可达）：${error.message}。可先用 zotero_search 检索本地 Zotero 库。`);
    }
    if (!response.ok) throw new Error(`Crossref HTTP ${response.status}`);
    const payload = await response.json();
    const items = (payload.message && payload.message.items || []).map(mapCrossrefItem);
    return { ok: true, query, total: payload.message && payload.message['total-results'], returned: items.length, items };
  }
  throw new Error('未知工具：' + name);
}

let toolChain = Promise.resolve();
function callTool(name, args) {
  const run = toolChain.then(() => executeTool(name, args));
  toolChain = run.catch(() => {});
  return run;
}

const tools = [
  {
    name: 'zotero_status',
    description: '检查 Zotero 本地 API 是否可用，并返回库中条目总数。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'zotero_search',
    description: '在本地 Zotero 文献库中按关键词搜索条目，返回标题、作者、年份、DOI、摘要、标签。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索词；留空则按最近修改排序' },
        limit: { type: 'number', description: '返回条数，1-50，默认 20' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'zotero_item',
    description: '按 Zotero item key 读取单条文献的完整元数据。',
    inputSchema: {
      type: 'object',
      properties: { key: { type: 'string', description: 'Zotero item key' } },
      required: ['key'],
      additionalProperties: false,
    },
  },
  {
    name: 'zotero_collections',
    description: '列出 Zotero 分类/文件夹。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'literature_list',
    description: '列出本地项目文献库中的条目（与 Zotero 分离，适合项目阅读清单）。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '返回条数，默认 50' } },
      additionalProperties: false,
    },
  },
  {
    name: 'literature_search',
    description: '在本地项目文献库中搜索标题、作者、摘要、标签或笔记。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索词' },
        limit: { type: 'number', description: '返回条数，默认 50' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'literature_add',
    description: '把一条文献加入本地项目文献库，可保存标题、作者、年份、DOI、URL、期刊、摘要、笔记和标签。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '标题' },
        authors: { type: 'array', items: { type: 'string' }, description: '作者列表' },
        year: { type: 'string', description: '年份' },
        doi: { type: 'string', description: 'DOI' },
        url: { type: 'string', description: 'URL' },
        journal: { type: 'string', description: '期刊/会议' },
        abstract: { type: 'string', description: '摘要' },
        notes: { type: 'string', description: '阅读笔记' },
        tags: { type: 'array', items: { type: 'string' }, description: '标签' },
      },
      required: ['title'],
      additionalProperties: false,
    },
  },
  {
    name: 'literature_import_zotero',
    description: '把一条 Zotero 条目导入本地项目文献库，保留 Zotero key 用于回溯。',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Zotero item key' },
        notes: { type: 'string', description: '可选笔记' },
      },
      required: ['key'],
      additionalProperties: false,
    },
  },
  {
    name: 'literature_remove',
    description: '按 id 从本地项目文献库删除一条文献。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: '本地文献 id' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'literature_export_bibtex',
    description: '把本地项目文献库导出为 BibTeX；可按关键词过滤。',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: '可选过滤词' } },
      additionalProperties: false,
    },
  },
  {
    name: 'external_search',
    description: '通过 Crossref 检索外部文献元数据（需要联网）；当前网络不可达时会返回明确错误。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '检索词' },
        limit: { type: 'number', description: '返回条数，1-20，默认 8' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
];

async function handle(message) {
  if (!message || message.jsonrpc !== '2.0') return;
  const { id, method, params } = message;
  if (method === 'initialize') {
    ok(id, {
      protocolVersion: (params && params.protocolVersion) || '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
    });
    return;
  }
  if (method === 'notifications/initialized') return;
  if (method === 'ping') { ok(id, {}); return; }
  if (method === 'tools/list') {
    ok(id, { tools });
    return;
  }
  if (method === 'tools/call') {
    const toolName = params && params.name;
    try {
      const value = await callTool(toolName, params && params.arguments);
      const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
      ok(id, { content: [{ type: 'text', text }], isError: false });
    } catch (error) {
      ok(id, { content: [{ type: 'text', text: '错误：' + (error && error.message ? error.message : String(error)) }], isError: true });
    }
    return;
  }
  if (method === 'shutdown') { ok(id, {}); return; }
  if (typeof id !== 'undefined') fail(id, 'Unsupported method: ' + method);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let pending = 0;
let ended = false;
function maybeExit() {
  if (ended && pending === 0) {
    setTimeout(() => process.exit(0), 80);
  }
}
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try { message = JSON.parse(trimmed); } catch (error) {
    log('invalid JSON:', error.message);
    return;
  }
  pending += 1;
  Promise.resolve(handle(message))
    .catch((error) => {
      log('handler error:', error && error.stack ? error.stack : error);
    })
    .finally(() => {
      pending -= 1;
      maybeExit();
    });
});
process.stdin.on('end', () => {
  ended = true;
  maybeExit();
});
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));
log('started; library=' + LIBRARY_PATH + '; zotero=' + ZOTERO_BASE);
