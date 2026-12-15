// Empire HQ connector for Claude (Model Context Protocol, Streamable HTTP, stateless).
// URL: https://hq.deepanshutyagi.live/api/mcp
//
// Vercel environment variables (server-only; never prefix these with VITE_):
//   HQ_MCP_TOKEN          long random secret; Claude must send it (see README "Connect Claude")
//   HQ_OWNER_EMAIL        the email you sign in to HQ with; the connector works on that person's HQ only
//   SUPABASE_SECRET_KEY   Supabase secret key (sb_secret_…) or legacy service_role key
//   SUPABASE_URL          optional; falls back to VITE_SUPABASE_URL
//   HQ_WORKSPACE_ID       optional; pick a workspace by id instead of by owner email

process.env.TZ = 'Asia/Kolkata'; // "today", "tomorrow" and due dates are in India time

import { createClient } from '@supabase/supabase-js';
import { timingSafeEqual, createHash } from 'node:crypto';
import { TOOLS, callTool, UserError } from './_lib/tools.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER = { name: 'empire-hq', title: 'Empire HQ', version: '1.0.0' };
const INSTRUCTIONS = [
  'Empire HQ is the owner\'s own task manager across his businesses, plus a GST register for his proprietorship.',
  'Tasks rank themselves by a priority score (due date + priority + status). Every task has a business, an assignee, a next step, optional checklist steps, notes and a thread of updates.',
  'Start with hq_next_move or hq_list_tasks; use hq_workspace for exact business and people names. Task ids are shown in [brackets]; the first 8 characters are enough.',
  'When creating tasks, set the business and a concrete next step. Prefer marking tasks done over deleting; confirm before hq_delete_task.',
  'For GST entries, only use amounts read from an actual bill or given by the user. GST figures are estimates; the GST portal is the final word.',
  'Dates are India time (IST).'
].join(' ');

const sha = (s) => createHash('sha256').update(String(s)).digest();
const sameSecret = (a, b) => Boolean(a) && Boolean(b) && timingSafeEqual(sha(a), sha(b));

function config() {
  return {
    url: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
    token: process.env.HQ_MCP_TOKEN,
    ownerEmail: process.env.HQ_OWNER_EMAIL,
    workspaceId: process.env.HQ_WORKSPACE_ID
  };
}

let client = null;
function db(cfg) {
  if (!client) client = createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return client;
}

function presentedToken(req) {
  const auth = req.headers['authorization'] || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (m) return m[1].trim();
  if (req.headers['x-hq-token']) return String(req.headers['x-hq-token']).trim();
  const url = new URL(req.url, 'http://x');
  return url.searchParams.get('key') || '';
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null && !(typeof req.body === 'string' && req.body === '')) {
    if (typeof req.body === 'string') return JSON.parse(req.body);
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString('utf8'));
    return req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > 1_000_000) throw new Error('too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handleMessage(msg, cfg) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg && msg.id, -32600, 'Invalid request');
  const isNotification = msg.id === undefined || msg.id === null;
  if (isNotification) return null; // notifications/initialized, cancelled… nothing to do (stateless)

  const { id, method, params = {} } = msg;
  switch (method) {
    case 'initialize': {
      const asked = params.protocolVersion;
      return ok(id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS });
    case 'tools/call': {
      const name = params.name;
      if (!TOOLS.some((t) => t.name === name)) return err(id, -32602, 'Unknown tool: ' + name);
      try {
        const text = await callTool(db(cfg), cfg, name, params.arguments || {});
        return ok(id, { content: [{ type: 'text', text }], isError: false });
      } catch (e) {
        const known = e instanceof UserError;
        if (!known) console.error('[hq-mcp]', name, e);
        return ok(id, { content: [{ type: 'text', text: known ? e.message : 'Something went wrong on the HQ server: ' + e.message }], isError: true });
      }
    }
    case 'resources/list': return ok(id, { resources: [] });
    case 'prompts/list': return ok(id, { prompts: [] });
    default:
      return err(id, -32601, 'Method not found: ' + method);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, mcp-protocol-version, mcp-session-id, x-hq-token');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  const cfg = config();
  const send = (status, body) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };

  if (!cfg.token || !cfg.url || !cfg.key || (!cfg.ownerEmail && !cfg.workspaceId)) {
    return send(503, err(null, -32000, 'Empire HQ connector is not set up yet: add HQ_MCP_TOKEN, HQ_OWNER_EMAIL and SUPABASE_SECRET_KEY in Vercel and redeploy.'));
  }
  if (!sameSecret(presentedToken(req), cfg.token)) {
    return send(401, err(null, -32001, 'Unauthorized: wrong or missing HQ connector token.'));
  }
  if (req.method === 'GET') { res.statusCode = 405; res.setHeader('Allow', 'POST'); return res.end(); } // no server-initiated stream
  if (req.method !== 'POST') { res.statusCode = 405; res.setHeader('Allow', 'POST'); return res.end(); }

  let body;
  try { body = await readBody(req); } catch { return send(400, err(null, -32700, 'Parse error')); }

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleMessage(m, cfg)))).filter(Boolean);
    if (!out.length) { res.statusCode = 202; return res.end(); }
    return send(200, out);
  }
  const reply = await handleMessage(body, cfg);
  if (!reply) { res.statusCode = 202; return res.end(); }
  return send(200, reply);
}
