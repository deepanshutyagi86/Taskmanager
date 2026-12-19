// Empire HQ connector tools: what Claude can read and change in your HQ.
// Every query is limited to ONE workspace (yours), found from HQ_OWNER_EMAIL.
// Writes are made as you (the owner) and each change leaves a "✦ Claude" line in the task's thread.

import { PRIORITIES, STATUSES, statusLabel, dueInfo, score, byScore, addDays, todayIso, uid } from '../../src/logic.js';
import {
  KINDS, STATES, r2, inr, gstinValid, autoTax, supplyType, fyOf, quarterOf, quarterRange, monthRange, quarterName,
  summarize, dueCalendar, healthChecks, nextInvoiceNo
} from '../../src/gst.js';

export class UserError extends Error {}
const fail = (msg) => { throw new UserError(msg); };
const now = () => new Date().toISOString();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const short = (id) => String(id).slice(0, 8);
const STATUS_IDS = STATUSES.map((s) => s.id);

// ---------------------------------------------------------------
// Loading the workspace
// ---------------------------------------------------------------
async function q(promise) {
  const { data, error } = await promise;
  if (error) throw new Error('Database error: ' + error.message);
  return data;
}

export async function findOwner(db, { ownerEmail, workspaceId }) {
  let query = db.from('workspace_members').select('*').eq('role', 'owner');
  if (workspaceId) query = query.eq('workspace_id', workspaceId);
  else query = query.eq('email', String(ownerEmail || '').toLowerCase().trim());
  const rows = await q(query.order('created_at', { ascending: true }).limit(1));
  if (!rows.length) fail('No HQ found for ' + (workspaceId || ownerEmail) + '. Sign in to the app once with that email and create your HQ first.');
  return rows[0];
}

async function loadCore(db, ws) {
  const [members, businesses, tasks] = await Promise.all([
    q(db.from('workspace_members').select('*').eq('workspace_id', ws).order('created_at')),
    q(db.from('businesses').select('*').eq('workspace_id', ws).order('position')),
    q(db.from('tasks').select('*').eq('workspace_id', ws))
  ]);
  return { members, businesses, tasks };
}

// ---------------------------------------------------------------
// Resolving names Claude gives us
// ---------------------------------------------------------------
function pickOne(list, text, label, nameOf) {
  const key = norm(text);
  if (!key) fail('Give a ' + label + ' name.');
  const exact = list.filter((x) => norm(nameOf(x)) === key);
  if (exact.length === 1) return exact[0];
  const starts = list.filter((x) => norm(nameOf(x)).startsWith(key));
  if (starts.length === 1) return starts[0];
  const has = list.filter((x) => norm(nameOf(x)).includes(key));
  if (has.length === 1) return has[0];
  const options = list.map(nameOf).join(', ') || 'none yet';
  if (starts.length > 1 || has.length > 1) fail('"' + text + '" matches more than one ' + label + '. Options: ' + options + '.');
  fail('No ' + label + ' called "' + text + '". Options: ' + options + '.');
}
const findBusiness = (ctx, text) => pickOne(ctx.businesses, text, 'business', (b) => b.name);
function findPerson(ctx, text) {
  const t = String(text || '').trim().toLowerCase();
  if (['me', 'myself', 'i', 'owner', 'self'].includes(t)) return ctx.owner;
  const byEmail = ctx.members.find((m) => m.email && m.email === t);
  if (byEmail) return byEmail;
  return pickOne(ctx.members, text, 'person', (m) => m.name);
}
function findTask(ctx, id) {
  const key = String(id || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (key.length < 6) fail('Give the task id (at least the first 6 characters, as shown in brackets).');
  const hits = ctx.tasks.filter((t) => t.id.toLowerCase().startsWith(key));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) fail('That id matches several tasks; give more characters.');
  fail('No task with id ' + id + '. Use hq_list_tasks to find it.');
}

const PRIORITY_WORDS = { urgent: 'P1', high: 'P2', normal: 'P3', medium: 'P3', low: 'P4', someday: 'P4' };
function parsePriority(p) {
  if (p === undefined || p === null || p === '') return undefined;
  const s = String(p).trim();
  if (/^p[1-4]$/i.test(s)) return s.toUpperCase();
  const w = PRIORITY_WORDS[s.toLowerCase()];
  if (w) return w;
  fail('Priority must be P1 (urgent), P2 (high), P3 (normal) or P4 (someday).');
}
const STATUS_WORDS = { 'in progress': 'in_progress', inprogress: 'in_progress', doing: 'in_progress', started: 'in_progress', 'up next': 'next', todo: 'next', 'to do': 'next', open: 'next', blocked: 'waiting', 'waiting on others': 'waiting', complete: 'done', completed: 'done', finished: 'done' };
function parseStatus(s) {
  if (s === undefined || s === null || s === '') return undefined;
  const t = String(s).trim().toLowerCase().replace(/_/g, ' ');
  const id = STATUS_IDS.includes(t.replace(/ /g, '_')) ? t.replace(/ /g, '_') : STATUS_WORDS[t];
  if (!id) fail('Status must be one of: in_progress, next, waiting, done.');
  return id;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export function parseDue(v) {
  if (v === undefined) return undefined;
  if (v === null) return null;
  const s = String(v).trim().toLowerCase();
  if (!s || ['none', 'no date', 'clear', 'remove', 'null'].includes(s)) return null;
  const okDate = (y, m, d) => {
    const x = new Date(Date.UTC(y, m - 1, d));
    if (x.getUTCFullYear() !== y || x.getUTCMonth() !== m - 1 || x.getUTCDate() !== d) fail('"' + v + '" is not a real date.');
    return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  };
  let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return okDate(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return okDate(+m[3], +m[2], +m[1]);
  if (s === 'today' || s === 'tonight') return addDays(0);
  if (s === 'tomorrow' || s === 'tmrw') return addDays(1);
  if (s === 'day after tomorrow') return addDays(2);
  if (s === 'next week') return addDays(7);
  if ((m = s.match(/^(?:in\s+)?(\d{1,3})\s+days?$/))) return addDays(+m[1]);
  if ((m = s.match(/^(?:in\s+)?(\d{1,2})\s+weeks?$/))) return addDays(+m[1] * 7);
  const w = s.replace(/^(next|this)\s+/, '');
  const wd = w.length >= 3 ? WEEKDAYS.findIndex((d) => d.startsWith(w)) : -1;
  if (wd >= 0) { let diff = (wd - new Date().getDay() + 7) % 7; if (diff === 0) diff = 7; return addDays(diff); }
  fail('Couldn\'t read the date "' + v + '". Use YYYY-MM-DD, "today", "tomorrow", a weekday, or "in 3 days".');
}

// ---------------------------------------------------------------
// Formatting for Claude
// ---------------------------------------------------------------
function taskLine(t, ctx) {
  const b = ctx.businesses.find((x) => x.id === t.business_id);
  const who = ctx.members.find((x) => x.id === t.assignee_id);
  const steps = t.steps || [];
  const bits = [b ? b.name : 'No business', who ? who.name : 'Unassigned', t.priority, dueInfo(t).full, statusLabel(t.status)];
  if (steps.length) bits.push(steps.filter((s) => s.done).length + '/' + steps.length + ' steps');
  let line = '• [' + short(t.id) + '] ' + t.title + ' (' + bits.join(' · ') + ')';
  if (t.status !== 'done') line += '\n    Next step: ' + (t.next_step || '(none set)');
  return line;
}

function taskDetail(t, ctx, updates) {
  const b = ctx.businesses.find((x) => x.id === t.business_id);
  const who = ctx.members.find((x) => x.id === t.assignee_id);
  const req = ctx.members.find((x) => x.id === t.requester_id);
  const steps = t.steps || [];
  const sc = score(t);
  const lines = [
    t.title,
    'id: ' + t.id,
    'Business: ' + (b ? b.name : 'none'),
    'Assigned to: ' + (who ? who.name : 'nobody') + ' · Asked by: ' + (req ? req.name : 'nobody'),
    'Status: ' + statusLabel(t.status) + ' · Priority: ' + (PRIORITIES[t.priority] || PRIORITIES.P3).label,
    'Due: ' + dueInfo(t).full,
    'Priority score: ' + sc.value.toFixed(1) + ' (' + sc.why + ')',
    'Next step: ' + (t.next_step || '(none set)'),
    'Notes: ' + (t.notes || '(none)'),
    'Steps:' + (steps.length ? '\n' + steps.map((s, i) => '  ' + (i + 1) + '. [' + (s.done ? 'x' : ' ') + '] ' + s.text).join('\n') : ' none')
  ];
  if (t.time_spent_sec) lines.push('Time logged: ' + Math.round(t.time_spent_sec / 60) + ' min');
  lines.push('Thread (' + updates.length + ' updates' + (updates.length > 25 ? ', latest 25' : '') + '):');
  if (!updates.length) lines.push('  (no updates yet)');
  updates.slice(-25).forEach((u) => {
    const m = ctx.members.find((x) => x.id === u.member_id);
    lines.push('  ' + u.created_at.slice(0, 16).replace('T', ' ') + ' · ' + (m ? m.name : 'Someone') + ': ' + u.body);
  });
  return lines.join('\n');
}

async function logUpdate(db, ctx, taskId, body) {
  await q(db.from('task_updates').insert({ id: uid(), task_id: taskId, workspace_id: ctx.ws, member_id: ctx.owner.id, body: body.slice(0, 5000), created_at: now() }));
}

// ---------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------
const str = (description) => ({ type: 'string', description });
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const TASK_FIELDS = {
  business: str('Business name, e.g. "Loud Cousin". Use hq_workspace to see the list.'),
  assignee: str('Who does it: a person\'s name or email, or "me".'),
  due: str('Due date: YYYY-MM-DD, "today", "tomorrow", a weekday like "friday", "in 3 days", or "none" to clear.'),
  due_time: str('Optional time, e.g. "5 pm".'),
  priority: str('P1 (urgent), P2 (high), P3 (normal) or P4 (someday). Words like "urgent" also work.'),
  status: { type: 'string', enum: ['in_progress', 'next', 'waiting', 'done'], description: 'in_progress, next (up next), waiting (on others) or done.' },
  next_step: str('The very next concrete action.'),
  notes: str('Background notes for the task.')
};

export const TOOLS = [
  {
    name: 'hq_next_move',
    title: 'Next move',
    description: 'The single most important thing to do now across all businesses (highest priority score), plus the next few after it. Start here for "what should I do", "plan my day", or "what\'s urgent".',
    inputSchema: { type: 'object', properties: { person: str('Only tasks assigned to this person ("me" for the owner). Default: everyone.'), business: str('Only this business.'), count: { type: 'integer', minimum: 1, maximum: 20, description: 'How many to show after the top one (default 5).' } } },
    annotations: READ
  },
  {
    name: 'hq_list_tasks',
    title: 'List tasks',
    description: 'List tasks, best first (sorted by priority score), with filters. Each task shows its id in brackets; use that id with the other tools.',
    inputSchema: {
      type: 'object',
      properties: {
        business: str('Only this business.'),
        person: str('Only tasks assigned to this person, or "me".'),
        status: { type: 'string', enum: ['open', 'in_progress', 'next', 'waiting', 'done', 'all'], description: 'Default "open" (everything not done).' },
        due: { type: 'string', enum: ['overdue', 'today', 'this_week', 'no_date', 'any'], description: 'Due-date filter. "today" includes overdue. Default "any".' },
        priority: str('Only this priority, e.g. P1.'),
        search: str('Words to look for in the title, next step or notes.'),
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Default 25.' }
      }
    },
    annotations: READ
  },
  {
    name: 'hq_get_task',
    title: 'Get task',
    description: 'Everything about one task: details, steps, notes and its thread of updates.',
    inputSchema: { type: 'object', properties: { id: str('Task id (first 8 characters are enough).') }, required: ['id'] },
    annotations: READ
  },
  {
    name: 'hq_create_task',
    title: 'Create task',
    description: 'Add a new task. Always give a business and a first next step when you know them. Defaults: assigned to the owner, priority P3, status "next", no due date.',
    inputSchema: {
      type: 'object',
      properties: {
        title: str('What needs to be done (short).'),
        ...TASK_FIELDS,
        steps: { type: 'array', items: { type: 'string' }, description: 'Optional checklist of steps, in order. The first one becomes the next step if next_step is not given.' }
      },
      required: ['title']
    },
    annotations: WRITE
  },
  {
    name: 'hq_update_task',
    title: 'Update task',
    description: 'Change a task: title, business, who does it, due date, priority, status, next step or notes, and/or add checklist steps. Only the fields you pass change. Setting status "done" completes it. A note of what changed is added to the task\'s thread.',
    inputSchema: {
      type: 'object',
      properties: {
        id: str('Task id.'),
        title: str('New title.'),
        ...TASK_FIELDS,
        add_steps: { type: 'array', items: { type: 'string' }, description: 'Steps to add to the end of the checklist.' }
      },
      required: ['id']
    },
    annotations: WRITE
  },
  {
    name: 'hq_complete_step',
    title: 'Complete step',
    description: 'Tick off a checklist step (the first open one unless you name or number one). The next open step becomes the next step. If the task has no open steps, the whole task is marked done.',
    inputSchema: { type: 'object', properties: { id: str('Task id.'), step: str('Optional: step number (1, 2…) or words from the step.') }, required: ['id'] },
    annotations: WRITE
  },
  {
    name: 'hq_add_update',
    title: 'Post update',
    description: 'Post an update in a task\'s thread (what happened, a reply received, a decision). Shown as "✦ Claude: …" under the owner\'s name.',
    inputSchema: { type: 'object', properties: { id: str('Task id.'), text: str('The update.') }, required: ['id', 'text'] },
    annotations: WRITE
  },
  {
    name: 'hq_delete_task',
    title: 'Delete task',
    description: 'Permanently delete a task and its thread. This cannot be undone. Confirm with the user first; marking it done is usually better.',
    inputSchema: { type: 'object', properties: { id: str('Task id.') }, required: ['id'] },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'hq_workspace',
    title: 'Businesses and people',
    description: 'The HQ\'s businesses and team members, with open-task counts. Use it to get exact names.',
    inputSchema: { type: 'object', properties: {} },
    annotations: READ
  },
  {
    name: 'hq_recent_activity',
    title: 'Recent activity',
    description: 'The latest updates posted across all tasks (who did what), newest first.',
    inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 60, description: 'How far back (default 3).' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Default 30.' } } },
    annotations: READ
  },
  {
    name: 'hq_board',
    title: 'Read a board',
    description: 'Read the canvas board of a task, a business, or a box inside one: its boxes (notes, checklists, linked tasks, sub-boards, charts, numbers, links) and the arrows between them. Give exactly one of task, business or board. Add "inside" to go into a board box on it.',
    inputSchema: { type: 'object', properties: { task: str('Task id.'), business: str('Business name.'), board: str('Board id from an earlier hq_board result.'), inside: str('Title of a board box on that board, to read the board inside it (e.g. "Instagram").') } },
    annotations: READ
  },
  {
    name: 'hq_board_add',
    title: 'Add boxes to a board',
    description: 'Add boxes to the canvas board of a task, a business, or a board box inside one, and optionally draw arrows. Creates the board if it does not exist. Use it to lay out a plan the user asked for. Box kinds: note (text; "# heading", "- bullet", "[ ] to-do" work), checklist (items), board (a box that opens its own board, e.g. one per channel), task (link a task by id), link (url), number (value, target, unit).',
    inputSchema: {
      type: 'object',
      properties: {
        task: str('Task id whose board to add to.'), business: str('Business name whose board to add to.'), board: str('Board id.'),
        inside: str('Title of a board box on that board; the boxes go on the board inside it (made if needed).'),
        boxes: {
          type: 'array', minItems: 1, maxItems: 20, description: 'Boxes to add, in order.',
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['note', 'checklist', 'board', 'task', 'link', 'number'] },
              title: str('Box title.'), text: str('Note text, or the short description of a board box.'),
              items: { type: 'array', items: { type: 'string' }, description: 'Checklist items.' },
              task_id: str('For kind task: the task id.'), url: str('For kind link.'),
              value: { type: 'number' }, target: { type: 'number' }, unit: str('For kind number.'),
              from: str('Draw an arrow to this box from an existing box (its title, box id, or for a task box the task id) or an earlier box in this list.'),
              colour: { type: 'string', enum: ['white', 'plum', 'blue', 'green', 'amber', 'red'] }
            },
            required: ['kind']
          }
        }
      },
      required: ['boxes']
    },
    annotations: WRITE
  },
  {
    name: 'hq_gst_summary',
    title: 'GST summary',
    description: 'GST position for a period: sales, output tax, input tax credit, reverse charge, set-off and cash to pay, plus warnings. Owner only. Figures are a working estimate; the GST portal is the final word.',
    inputSchema: { type: 'object', properties: { period: str('"this_quarter" (default), "last_quarter", "this_month", "last_month", "YYYY-MM", or "FY2026-Q3" (FY starting April 2026, quarter 3 = Oct–Dec).') } },
    annotations: READ
  },
  {
    name: 'hq_gst_entries',
    title: 'GST entries',
    description: 'List GST bills and invoices for a period, newest first.',
    inputSchema: { type: 'object', properties: { period: str('Same as hq_gst_summary. Default this_quarter.'), kind: { type: 'string', enum: Object.keys(KINDS), description: 'Only this kind.' }, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Default 50.' } } },
    annotations: READ
  },
  {
    name: 'hq_gst_add_entry',
    title: 'Add GST entry',
    description: 'Record a sale invoice, purchase bill, expense, foreign software/ads bill (reverse charge) or marketplace TCS. Tax is split into IGST or CGST+SGST automatically from the rate and party state unless you give the amounts. Sale invoice numbers are filled in automatically if not given. Read the numbers off the bill; never guess them.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: Object.keys(KINDS), description: Object.entries(KINDS).map(([k, v]) => k + ' = ' + v.label + ' (' + v.hint + ')').join('; ') },
        doc_date: str('Bill/invoice date, YYYY-MM-DD. Default today.'),
        doc_no: str('Invoice / bill number.'),
        party_name: str('Client (for sales) or vendor (for bills).'),
        party_gstin: str('Their 15-character GSTIN, if any.'),
        party_state: str('2-digit GST state code (09 = Uttar Pradesh, 07 = Delhi, 96 = outside India). Taken from the GSTIN if not given.'),
        business: str('Which business this belongs to.'),
        description: str('What it was for.'),
        sac_hsn: str('SAC / HSN code.'),
        taxable: { type: 'number', description: 'Amount before GST, in rupees.' },
        rate: { type: 'number', description: 'GST rate %: 0, 5, 18 or 40. Default 18.' },
        igst: { type: 'number' }, cgst: { type: 'number' }, sgst: { type: 'number' },
        itc: { type: 'string', enum: ['eligible', 'ineligible', 'na'], description: 'Can input tax credit be claimed? Default eligible for purchases.' },
        in_2b: { type: 'boolean', description: 'Bill already shows in GSTR-2B / IMS.' },
        paid: { type: 'boolean', description: 'Has the bill been paid?' },
        with_lut: { type: 'boolean', description: 'Export under LUT (no IGST). Default true.' },
        notes: str('Notes, e.g. payment proof for exports.')
      },
      required: ['kind', 'taxable']
    },
    annotations: WRITE
  },
  {
    name: 'hq_gst_due_dates',
    title: 'GST due dates',
    description: 'GST returns and payments that are overdue or due soon, and whether each is marked filed.',
    inputSchema: { type: 'object', properties: { days: { type: 'integer', minimum: 7, maximum: 365, description: 'Look this many days ahead (default 60).' } } },
    annotations: READ
  },
  {
    name: 'hq_gst_mark_filed',
    title: 'Mark return filed',
    description: 'Record that a GST return was filed, with its ARN. Use the form and period exactly as hq_gst_due_dates shows them.',
    inputSchema: { type: 'object', properties: { form: str('e.g. GSTR-1, GSTR-3B, PMT-06, IFF, GSTR-9, LUT.'), period: str('Period code from hq_gst_due_dates, e.g. FY2026-Q3 or 2026-10.'), arn: str('ARN from the portal.'), filed_on: str('Date filed, YYYY-MM-DD. Default today.'), amount: { type: 'number', description: 'Tax paid with it, in rupees.' } }, required: ['form', 'period'] },
    annotations: WRITE
  }
];

// ---------------------------------------------------------------
// Implementations
// ---------------------------------------------------------------
function filterTasks(ctx, a) {
  let list = ctx.tasks;
  const status = a.status || 'open';
  if (status === 'open') list = list.filter((t) => t.status !== 'done');
  else if (status !== 'all') list = list.filter((t) => t.status === parseStatus(status));
  if (a.business) { const b = findBusiness(ctx, a.business); list = list.filter((t) => t.business_id === b.id); }
  if (a.person) { const p = findPerson(ctx, a.person); list = list.filter((t) => t.assignee_id === p.id); }
  if (a.priority) { const p = parsePriority(a.priority); list = list.filter((t) => t.priority === p); }
  if (a.due && a.due !== 'any') {
    list = list.filter((t) => {
      const n = dueInfo(t).n;
      if (a.due === 'no_date') return n === null;
      if (n === null) return false;
      if (a.due === 'overdue') return n < 0;
      if (a.due === 'today') return n <= 0;
      return n <= 7;
    });
  }
  if (a.search) {
    const words = String(a.search).toLowerCase().split(/\s+/).filter(Boolean);
    list = list.filter((t) => { const hay = (t.title + ' ' + t.next_step + ' ' + t.notes).toLowerCase(); return words.every((w) => hay.includes(w)); });
  }
  return [...list].sort(byScore);
}

function periodRange(period) {
  const p = String(period || 'this_quarter').trim().toLowerCase();
  const today = todayIso();
  const [y, m] = today.split('-').map(Number);
  let r;
  if (p === 'this_quarter' || p === 'current' || p === 'this quarter') { const { fy, q: qq } = quarterOf(today); r = { ...quarterRange(fy, qq), label: quarterName(fy, qq) }; }
  else if (p === 'last_quarter' || p === 'last quarter' || p === 'previous_quarter') {
    let { fy, q: qq } = quarterOf(today); qq -= 1; if (qq === 0) { qq = 4; fy -= 1; }
    r = { ...quarterRange(fy, qq), label: quarterName(fy, qq) };
  } else if (p === 'this_month' || p === 'this month') r = { ...monthRange(y, m), label: today.slice(0, 7) };
  else if (p === 'last_month' || p === 'last month') { const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1; r = { ...monthRange(ly, lm), label: ly + '-' + String(lm).padStart(2, '0') }; }
  else {
    let mm;
    if ((mm = p.match(/^(\d{4})-(\d{1,2})$/))) r = { ...monthRange(+mm[1], +mm[2]), label: mm[1] + '-' + mm[2].padStart(2, '0') };
    else if ((mm = p.match(/^fy\s*(\d{4})(?:-\d{2,4})?\s*-?\s*q([1-4])$/))) r = { ...quarterRange(+mm[1], +mm[2]), label: quarterName(+mm[1], +mm[2]) };
    else fail('Period must be this_quarter, last_quarter, this_month, last_month, YYYY-MM or FY2026-Q3.');
  }
  return r;
}

async function loadGst(db, ws) {
  const [profile, entries, filings] = await Promise.all([
    q(db.from('gst_profile').select('*').eq('workspace_id', ws).maybeSingle()),
    q(db.from('gst_entries').select('*').eq('workspace_id', ws).order('doc_date', { ascending: false })),
    q(db.from('gst_filings').select('*').eq('workspace_id', ws))
  ]);
  return { profile, entries, filings };
}

const HANDLERS = {
  async hq_next_move(db, ctx, a) {
    const list = filterTasks(ctx, { business: a.business, person: a.person });
    if (!list.length) return 'Nothing open' + (a.person || a.business ? ' for that filter' : '') + '. Everything is done.';
    const [top, ...rest] = list;
    const sc = score(top);
    const out = ['YOUR NEXT MOVE: ' + (top.next_step || 'Decide the next step for this task'), 'for ' + taskLine(top, ctx).replace(/^• /, ''), 'Why first: score ' + sc.value.toFixed(1) + ' (' + sc.why + ')'];
    const n = a.count || 5;
    if (rest.length) out.push('', 'After that:', ...rest.slice(0, n).map((t) => taskLine(t, ctx)));
    const overdue = list.filter((t) => (dueInfo(t).n ?? 1) < 0).length;
    out.push('', list.length + ' open tasks' + (overdue ? ', ' + overdue + ' overdue' : '') + '.');
    return out.join('\n');
  },

  async hq_list_tasks(db, ctx, a) {
    const list = filterTasks(ctx, a);
    const limit = a.limit || 25;
    if (!list.length) return 'No tasks match.';
    return list.length + ' task' + (list.length === 1 ? '' : 's') + (list.length > limit ? ' (showing ' + limit + ')' : '') + ', best first:\n' + list.slice(0, limit).map((t) => taskLine(t, ctx)).join('\n');
  },

  async hq_get_task(db, ctx, a) {
    const t = findTask(ctx, a.id);
    const updates = await q(db.from('task_updates').select('*').eq('workspace_id', ctx.ws).eq('task_id', t.id).order('created_at'));
    return taskDetail(t, ctx, updates);
  },

  async hq_create_task(db, ctx, a) {
    const title = String(a.title || '').trim();
    if (!title) fail('A task needs a title.');
    if (title.length > 300) fail('Title is too long (300 characters max).');
    const steps = (a.steps || []).map((s) => String(s).trim()).filter(Boolean).map((text) => ({ text, done: false }));
    const status = parseStatus(a.status) || 'next';
    const row = {
      id: uid(), workspace_id: ctx.ws,
      business_id: a.business ? findBusiness(ctx, a.business).id : null,
      title, status, priority: parsePriority(a.priority) || 'P3',
      due_date: parseDue(a.due) ?? null, due_time: a.due_time ? String(a.due_time).slice(0, 20) : null,
      assignee_id: a.assignee ? findPerson(ctx, a.assignee).id : ctx.owner.id,
      requester_id: ctx.owner.id,
      next_step: String(a.next_step || (steps[0] ? steps[0].text : '')).trim(),
      notes: String(a.notes || ''), steps,
      timer_started_at: null, time_spent_sec: 0, created_by: ctx.owner.id,
      created_at: now(), updated_at: now(), completed_at: status === 'done' ? now() : null
    };
    await q(db.from('tasks').insert(row));
    await logUpdate(db, ctx, row.id, '✦ Claude created this task');
    ctx.tasks.push(row);
    return 'Created:\n' + taskLine(row, ctx);
  },

  async hq_update_task(db, ctx, a) {
    const t = findTask(ctx, a.id);
    const patch = {}, said = [];
    if (a.title !== undefined) { const v = String(a.title).trim(); if (!v) fail('Title can\'t be empty.'); patch.title = v.slice(0, 300); said.push('title → "' + patch.title + '"'); }
    if (a.business !== undefined) {
      if (!a.business || /^(none|clear)$/i.test(a.business)) { patch.business_id = null; said.push('business → none'); }
      else { const b = findBusiness(ctx, a.business); patch.business_id = b.id; said.push('business → ' + b.name); }
    }
    if (a.assignee !== undefined) {
      if (!a.assignee || /^(none|nobody|unassigned)$/i.test(a.assignee)) { patch.assignee_id = null; said.push('unassigned'); }
      else { const p = findPerson(ctx, a.assignee); patch.assignee_id = p.id; said.push('assigned to ' + p.name); }
    }
    if (a.due !== undefined) { patch.due_date = parseDue(a.due); said.push('due → ' + dueInfo({ due_date: patch.due_date }).full.replace(/^Due /, '')); }
    if (a.due_time !== undefined) { patch.due_time = a.due_time ? String(a.due_time).slice(0, 20) : null; said.push('time → ' + (patch.due_time || 'none')); }
    if (a.priority !== undefined) { patch.priority = parsePriority(a.priority); said.push('priority → ' + patch.priority); }
    if (a.status !== undefined) {
      patch.status = parseStatus(a.status);
      patch.completed_at = patch.status === 'done' ? now() : null;
      said.push('status → ' + statusLabel(patch.status));
    }
    if (a.next_step !== undefined) { patch.next_step = String(a.next_step).trim(); said.push('next step → "' + patch.next_step + '"'); }
    if (a.notes !== undefined) { patch.notes = String(a.notes); said.push('notes updated'); }
    if (a.add_steps && a.add_steps.length) {
      const added = a.add_steps.map((s) => String(s).trim()).filter(Boolean).map((text) => ({ text, done: false }));
      patch.steps = [...(t.steps || []), ...added];
      if (!t.next_step && a.next_step === undefined && added[0]) patch.next_step = added[0].text;
      said.push('added ' + added.length + ' step' + (added.length === 1 ? '' : 's'));
    }
    if (!said.length) fail('Nothing to change. Pass at least one field.');
    patch.updated_at = now();
    await q(db.from('tasks').update(patch).eq('id', t.id).eq('workspace_id', ctx.ws));
    await logUpdate(db, ctx, t.id, '✦ Claude: ' + said.join(', '));
    Object.assign(t, patch);
    return 'Updated (' + said.join(', ') + '):\n' + taskLine(t, ctx);
  },

  async hq_complete_step(db, ctx, a) {
    const t = findTask(ctx, a.id);
    const steps = t.steps || [];
    let i;
    if (a.step !== undefined && a.step !== null && String(a.step).trim() !== '') {
      const s = String(a.step).trim();
      if (/^\d+$/.test(s)) { i = +s - 1; if (!steps[i]) fail('This task has ' + steps.length + ' steps.'); }
      else { const key = s.toLowerCase(); i = steps.findIndex((x) => x.text.toLowerCase().includes(key)); if (i < 0) fail('No step containing "' + s + '". Steps: ' + (steps.map((x, j) => j + 1 + '. ' + x.text).join('; ') || 'none')); }
      if (steps[i].done) return 'Step ' + (i + 1) + ' ("' + steps[i].text + '") was already done.';
    } else i = steps.findIndex((s) => !s.done);

    if (i < 0) {
      const patch = { status: 'done', completed_at: now(), updated_at: now() };
      await q(db.from('tasks').update(patch).eq('id', t.id).eq('workspace_id', ctx.ws));
      await logUpdate(db, ctx, t.id, '✦ Claude: marked done');
      Object.assign(t, patch);
      return 'No open steps were left, so the task is marked done:\n' + taskLine(t, ctx);
    }
    const next = steps.map((s, j) => (j === i ? { ...s, done: true } : s));
    const nx = next.find((s) => !s.done);
    const patch = { steps: next, next_step: nx ? nx.text : 'All steps done — mark it complete', status: t.status === 'next' ? 'in_progress' : t.status, updated_at: now() };
    await q(db.from('tasks').update(patch).eq('id', t.id).eq('workspace_id', ctx.ws));
    await logUpdate(db, ctx, t.id, '✦ Claude: done — ' + steps[i].text);
    Object.assign(t, patch);
    return 'Ticked "' + steps[i].text + '". ' + (nx ? 'Next step now: ' + nx.text : 'All steps done; mark the task done when ready.') + '\n' + taskLine(t, ctx);
  },

  async hq_add_update(db, ctx, a) {
    const t = findTask(ctx, a.id);
    const text = String(a.text || '').trim();
    if (!text) fail('The update is empty.');
    await logUpdate(db, ctx, t.id, '✦ Claude: ' + text);
    await q(db.from('tasks').update({ updated_at: now() }).eq('id', t.id).eq('workspace_id', ctx.ws));
    return 'Posted on "' + t.title + '".';
  },

  async hq_delete_task(db, ctx, a) {
    const t = findTask(ctx, a.id);
    await q(db.from('tasks').delete().eq('id', t.id).eq('workspace_id', ctx.ws));
    ctx.tasks = ctx.tasks.filter((x) => x.id !== t.id);
    return 'Deleted "' + t.title + '".';
  },

  async hq_workspace(db, ctx) {
    const open = ctx.tasks.filter((t) => t.status !== 'done');
    const ws = await q(db.from('workspaces').select('name').eq('id', ctx.ws).maybeSingle());
    const out = ['HQ: ' + (ws ? ws.name : '') + ' · today is ' + todayIso() + ' (India time)', '', 'Businesses:'];
    ctx.businesses.forEach((b) => out.push('• ' + b.name + ' — ' + open.filter((t) => t.business_id === b.id).length + ' open'));
    const none = open.filter((t) => !t.business_id).length;
    if (none) out.push('• (no business) — ' + none + ' open');
    out.push('', 'People:');
    ctx.members.forEach((m) => out.push('• ' + m.name + (m.id === ctx.owner.id ? ' (owner, "me")' : '') + (m.email ? ' <' + m.email + '>' : '') + (m.user_id ? '' : ' — invited, not signed in yet') + ' — ' + open.filter((t) => t.assignee_id === m.id).length + ' open'));
    return out.join('\n');
  },

  async hq_recent_activity(db, ctx, a) {
    const since = new Date(Date.now() - (a.days || 3) * 86400000).toISOString();
    const rows = await q(db.from('task_updates').select('*').eq('workspace_id', ctx.ws).gte('created_at', since).order('created_at', { ascending: false }).limit(a.limit || 30));
    if (!rows.length) return 'No updates in the last ' + (a.days || 3) + ' days.';
    return rows.map((u) => {
      const m = ctx.members.find((x) => x.id === u.member_id);
      const t = ctx.tasks.find((x) => x.id === u.task_id);
      return '• ' + new Date(u.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + ' · ' + (m ? m.name : 'Someone') + ' on [' + short(u.task_id) + '] ' + (t ? t.title : '(deleted task)') + ': ' + u.body;
    }).join('\n');
  },

  async hq_gst_summary(db, ctx, a) {
    const r = periodRange(a.period);
    const g = await loadGst(db, ctx.ws);
    const s = summarize(g.entries, r.from, r.to, { only2b: true });
    const t = s.totals;
    const h = (o) => 'IGST ' + inr(o.igst) + ', CGST ' + inr(o.cgst) + ', SGST ' + inr(o.sgst);
    const out = [
      'GST for ' + r.label + ' (' + r.from + ' to ' + r.to + '), ' + s.entries.length + ' entries',
      'Sales: B2B ' + inr(t.b2b) + ' · B2C ' + inr(t.b2c) + ' · Export ' + inr(t.export) + ' · Nil-rated ' + inr(t.nil) + (t.cn ? ' · Credit notes −' + inr(t.cn) : '') + (t.dn ? ' · Debit notes ' + inr(t.dn) : ''),
      'Buying: purchases ' + inr(t.purchases) + ' · expenses without GST ' + inr(t.expenses) + ' · foreign services ' + inr(t.imports),
      'Output tax: ' + inr(s.outTotal) + ' (' + h(s.out) + ')',
      'Reverse charge (paid in cash, then claimable): ' + inr(s.rcmTotal),
      'Input tax credit usable (only bills ticked as in GSTR-2B): ' + inr(s.itcTotal) + (t.itcPending ? ' · waiting for 2B: ' + inr(t.itcPending) : ''),
      'Marketplace TCS credit: ' + inr(s.tcsTotal),
      'CASH TO PAY: ' + inr(s.payTotal) + ' (' + h(s.afterTcs) + ')',
      'Credit carried forward: ' + inr(s.carryTotal)
    ];
    if (!g.profile) out.push('', 'Note: GST Setup isn\'t filled in yet in the app, so due dates and the tax split use defaults (Uttar Pradesh, quarterly).');
    const checks = healthChecks(g.entries, g.profile, g.filings, todayIso()).filter((c) => c.level !== 'info');
    if (checks.length) out.push('', 'Things to fix:', ...checks.slice(0, 8).map((c) => '• ' + c.text));
    out.push('', 'This is a working estimate from your entries. Check against the GST portal before filing.');
    return out.join('\n');
  },

  async hq_gst_entries(db, ctx, a) {
    const r = periodRange(a.period);
    const g = await loadGst(db, ctx.ws);
    let list = g.entries.filter((e) => e.doc_date >= r.from && e.doc_date <= r.to);
    if (a.kind) list = list.filter((e) => e.kind === a.kind);
    if (!list.length) return 'No entries for ' + r.label + '.';
    const lim = a.limit || 50;
    return list.length + ' entries for ' + r.label + (list.length > lim ? ' (showing ' + lim + ')' : '') + ':\n' + list.slice(0, lim).map((e) => {
      const b = ctx.businesses.find((x) => x.id === e.business_id);
      const tax = r2((+e.igst || 0) + (+e.cgst || 0) + (+e.sgst || 0));
      return '• [' + short(e.id) + '] ' + e.doc_date + ' · ' + KINDS[e.kind].label + ' ' + (e.doc_no || '(no number)') + ' · ' + (e.party_name || '—') + ' · taxable ' + inr(e.taxable) + ' + GST ' + inr(tax) + ' @' + Number(e.rate) + '%' + (b ? ' · ' + b.name : '') + (e.kind === 'purchase' ? (e.in_2b ? ' · in 2B' : ' · not in 2B yet') + (e.paid ? ' · paid' : ' · unpaid') : '') + (e.attachment_path ? '' : ' · no file');
    }).join('\n');
  },

  async hq_gst_add_entry(db, ctx, a) {
    if (!KINDS[a.kind]) fail('kind must be one of: ' + Object.keys(KINDS).join(', ') + '.');
    const taxable = Number(a.taxable);
    if (!Number.isFinite(taxable) || taxable < 0) fail('taxable must be a positive amount in rupees.');
    const g = await loadGst(db, ctx.ws);
    const gstin = String(a.party_gstin || '').toUpperCase().replace(/\s/g, '');
    if (gstin && !gstinValid(gstin)) fail('GSTIN "' + gstin + '" isn\'t valid (format or check digit). Check it on the bill.');
    let state = a.party_state ? String(a.party_state).padStart(2, '0') : gstin ? gstin.slice(0, 2) : ((g.profile && g.profile.state_code) || '09');
    if (a.kind === 'import_service') state = '96';
    if (!STATES[state]) fail('Unknown state code ' + state + '.');
    const doc_date = parseDue(a.doc_date || 'today');
    const e = {
      id: uid(), workspace_id: ctx.ws, kind: a.kind, doc_date,
      doc_no: String(a.doc_no || '').trim(),
      party_name: String(a.party_name || '').trim(), party_gstin: gstin, party_state: state,
      with_lut: a.with_lut !== false,
      business_id: a.business ? findBusiness(ctx, a.business).id : null,
      description: String(a.description || ''), sac_hsn: String(a.sac_hsn || ''),
      taxable: r2(taxable), rate: a.rate === undefined ? (a.kind === 'expense' || a.kind === 'tcs' ? 0 : 18) : Number(a.rate),
      itc: a.itc || (a.kind === 'purchase' || a.kind === 'import_service' || a.kind === 'rcm' ? 'eligible' : 'na'),
      in_2b: Boolean(a.in_2b), paid: Boolean(a.paid), paid_on: a.paid ? todayIso() : null,
      notes: String(a.notes || ''), created_by: ctx.owner.id, created_at: now(), updated_at: now()
    };
    e.supply_type = supplyType(e, g.profile);
    if (e.kind === 'sale' && !e.doc_no) e.doc_no = nextInvoiceNo(g.entries, g.profile);
    if (e.kind === 'sale' && e.doc_no && g.entries.some((x) => x.kind === 'sale' && x.doc_no === e.doc_no)) fail('Sale invoice number ' + e.doc_no + ' is already used. Every invoice needs a unique number.');
    const given = ['igst', 'cgst', 'sgst'].some((k) => a[k] !== undefined);
    const auto = autoTax(e, g.profile);
    if (given || !auto) { e.igst = r2(a.igst || 0); e.cgst = r2(a.cgst || 0); e.sgst = r2(a.sgst || 0); }
    else Object.assign(e, auto);
    await q(db.from('gst_entries').insert(e));
    const tax = r2(e.igst + e.cgst + e.sgst);
    return 'Added ' + KINDS[e.kind].label + (e.doc_no ? ' ' + e.doc_no : '') + ' dated ' + e.doc_date + (e.party_name ? ' · ' + e.party_name : '') + ' · taxable ' + inr(e.taxable) + ' · GST ' + inr(tax) + ' (IGST ' + inr(e.igst) + ', CGST ' + inr(e.cgst) + ', SGST ' + inr(e.sgst) + ') · total ' + inr(e.taxable + tax) + '. Attach the bill file in the app (GST → Bills).';
  },

  async hq_gst_due_dates(db, ctx, a) {
    const g = await loadGst(db, ctx.ws);
    const today = todayIso();
    const until = addDays(a.days || 60);
    const cal = dueCalendar(g.profile, new Date());
    const filed = (c) => g.filings.find((f) => f.form === c.form && f.period === c.period);
    const late = cal.filter((c) => c.due < today && !filed(c) && !c.optional && c.form !== 'PMT-06');
    const soon = cal.filter((c) => c.due >= today && c.due <= until);
    const line = (c) => { const f = filed(c); return '• ' + c.due + ' · ' + c.label + ' [form ' + c.form + ', period ' + c.period + ']' + (c.optional ? ' (optional)' : '') + ' — ' + (f ? 'FILED' + (f.arn ? ' ARN ' + f.arn : '') : c.what); };
    const out = [];
    out.push(late.length ? 'Overdue and not marked filed (' + late.length + '):' : 'Nothing overdue is unmarked.');
    late.forEach((c) => out.push(line(c)));
    out.push('', 'Coming up (to ' + until + '):');
    if (!soon.length) out.push('• nothing');
    soon.forEach((c) => out.push(line(c)));
    if (!g.profile) out.push('', 'GST Setup isn\'t filled in the app yet, so these use defaults (quarterly QRMP, Uttar Pradesh, liable from 1 Mar 2026).');
    return out.join('\n');
  },

  async hq_gst_mark_filed(db, ctx, a) {
    const form = String(a.form || '').trim().toUpperCase();
    const period = String(a.period || '').trim();
    if (!form || !period) fail('Give the form and period as hq_gst_due_dates shows them.');
    const filed_on = parseDue(a.filed_on || 'today');
    const g = await loadGst(db, ctx.ws);
    const existing = g.filings.find((f) => f.form === form && f.period === period);
    const vals = { filed_on, arn: String(a.arn || '').trim(), amount: r2(a.amount || 0) };
    if (existing) await q(db.from('gst_filings').update(vals).eq('id', existing.id).eq('workspace_id', ctx.ws));
    else await q(db.from('gst_filings').insert({ id: uid(), workspace_id: ctx.ws, form, period, ...vals, created_at: now() }));
    return 'Marked ' + form + ' for ' + period + ' as filed on ' + filed_on + (vals.arn ? ' (ARN ' + vals.arn + ')' : '') + '.';
  }
};

// ---------------------------------------------------------------
// Canvas boards
// ---------------------------------------------------------------
const BOX_KIND = { note: 'note', checklist: 'list', board: 'board', task: 'task', link: 'link', number: 'metric', chart: 'chart', stats: 'stats', list: 'list', metric: 'metric' };
const KIND_WORD = { note: 'note', list: 'checklist', board: 'board', task: 'task', link: 'link', metric: 'number', chart: 'chart', stats: 'live stats' };

async function resolveBoard(db, ctx, a, create) {
  const given = ['task', 'business', 'board'].filter((k) => a[k]);
  if (given.length !== 1) fail('Give exactly one of task, business or board.');
  let b;
  if (a.board) {
    const key = String(a.board).trim().toLowerCase();
    const rows = (await q(db.from('boards').select('*').eq('workspace_id', ctx.ws))).filter((x) => x.id.startsWith(key));
    if (rows.length !== 1) fail(rows.length ? 'That board id matches several boards; give more characters.' : 'No board with id ' + a.board + '.');
    b = rows[0];
  } else {
    const scope = a.task ? 'task' : 'business';
    const ref = a.task ? findTask(ctx, a.task) : findBusiness(ctx, a.business);
    const rows = await q(db.from('boards').select('*').eq('workspace_id', ctx.ws).eq('scope', scope).eq('ref_id', ref.id));
    b = rows[0];
    if (!b) {
      if (!create) return { missing: true, label: (scope === 'task' ? 'task "' + ref.title + '"' : ref.name) };
      b = { id: uid(), workspace_id: ctx.ws, scope, ref_id: ref.id, parent_id: null, title: ref.title || ref.name, nodes: [], edges: [], updated_by: ctx.owner.id, created_at: now(), updated_at: now() };
      await q(db.from('boards').insert(b));
    }
  }
  if (a.inside) {
    const box = pickOne((b.nodes || []).filter((n) => n.kind === 'board'), a.inside, 'board box', (n) => n.title);
    let child = box.boardId ? (await q(db.from('boards').select('*').eq('workspace_id', ctx.ws).eq('id', box.boardId)))[0] : null;
    if (!child) {
      if (!create) return { missing: true, label: 'the "' + box.title + '" box' };
      child = { id: uid(), workspace_id: ctx.ws, scope: 'box', ref_id: null, parent_id: b.id, title: box.title, nodes: [], edges: [], updated_by: ctx.owner.id, created_at: now(), updated_at: now() };
      await q(db.from('boards').insert(child));
      const nodes = b.nodes.map((n) => (n.id === box.id ? { ...n, boardId: child.id } : n));
      await q(db.from('boards').update({ nodes, updated_by: ctx.owner.id, updated_at: now() }).eq('id', b.id).eq('workspace_id', ctx.ws));
    }
    b = child;
  }
  return b;
}

function boardTitle(b, ctx) {
  if (b.scope === 'task') { const t = ctx.tasks.find((x) => x.id === b.ref_id); return 'Board for task "' + (t ? t.title : '?') + '"'; }
  if (b.scope === 'business') { const z = ctx.businesses.find((x) => x.id === b.ref_id); return 'Board for ' + (z ? z.name : '?'); }
  return 'Board "' + (b.title || 'Untitled') + '"';
}
function boxTitle(n, ctx) {
  if (n.kind === 'task') { const t = ctx.tasks.find((x) => x.id === n.taskId); return t ? t.title : n.title || 'Task'; }
  return n.title || KIND_WORD[n.kind] || 'Box';
}
function describeBoard(b, ctx) {
  const nodes = b.nodes || []; const edges = b.edges || [];
  const out = [boardTitle(b, ctx) + ' [board ' + short(b.id) + '] — ' + nodes.length + ' boxes, ' + edges.length + ' arrows'];
  if (!nodes.length) out.push('(empty)');
  const ordered = [...nodes].sort((x, y) => (Math.round(x.y / 80) - Math.round(y.y / 80)) || x.x - y.x);
  ordered.forEach((n) => {
    let line = '• ' + boxTitle(n, ctx) + ' (' + KIND_WORD[n.kind] + ', box ' + short(n.id) + ')';
    if (n.kind === 'note' && n.body) line += ': ' + n.body.replace(/\n+/g, ' / ').slice(0, 400);
    if (n.kind === 'list') line += ': ' + (n.items || []).map((i) => (i.done ? '[x] ' : '[ ] ') + i.text).join('; ');
    if (n.kind === 'task') { const t = ctx.tasks.find((x) => x.id === n.taskId); line += t ? ': ' + statusLabel(t.status) + ', ' + PRIORITIES[t.priority].word + ' [' + short(t.id) + ']' : ': (no task linked)'; }
    if (n.kind === 'board') line += (n.body ? ': ' + n.body : '') + ' — opens its own board (use inside: "' + n.title + '")';
    if (n.kind === 'link') line += ': ' + (n.url || '(no url)');
    if (n.kind === 'metric') line += ': ' + n.value + (n.unit ? ' ' + n.unit : '') + (Number(n.target) ? ' of ' + n.target : '');
    if (n.kind === 'chart') line += ': ' + (n.rows || []).map((r) => r.label + ' ' + r.value).join(', ');
    out.push(line);
  });
  if (edges.length) {
    const by = Object.fromEntries(nodes.map((n) => [n.id, n]));
    out.push('Arrows:');
    edges.forEach((e) => { if (by[e.from] && by[e.to]) out.push('  ' + boxTitle(by[e.from], ctx) + ' → ' + boxTitle(by[e.to], ctx) + (e.label ? ' (' + e.label + ')' : '')); });
  }
  return out.join('\n');
}

Object.assign(HANDLERS, {
  async hq_board(db, ctx, a) {
    const b = await resolveBoard(db, ctx, a, false);
    if (b.missing) return 'No board yet for ' + b.label + '. Use hq_board_add to start one.';
    return describeBoard(b, ctx);
  },

  async hq_board_add(db, ctx, a) {
    const list = Array.isArray(a.boxes) ? a.boxes.slice(0, 20) : [];
    if (!list.length) fail('Give at least one box.');
    const b = await resolveBoard(db, ctx, a, true);
    const nodes = [...(b.nodes || [])]; const edges = [...(b.edges || [])];
    const H = 170; const GAP = 60; const Wd = 260;
    const bottom = nodes.length ? Math.max(...nodes.map((n) => n.y)) + H + GAP : 40;
    const left = nodes.length ? Math.min(...nodes.map((n) => n.x)) : 40;
    const made = []; const byTitle = {};
    const findFrom = (ref) => {
      const key = norm(ref);
      const low = String(ref).trim().toLowerCase();
      const all = [...made, ...nodes];
      const hit = made.find((m) => norm(m.title) === key) || nodes.find((n) => norm(boxTitle(n, ctx)) === key)
        || all.find((n) => low.length >= 6 && (n.id.startsWith(low) || (n.taskId && n.taskId.startsWith(low))));
      if (!hit) fail('No box called "' + ref + '" to draw an arrow from.');
      return hit;
    };
    list.forEach((box, i) => {
      const kind = BOX_KIND[String(box.kind || '').toLowerCase()];
      if (!kind) fail('Unknown box kind "' + box.kind + '".');
      const n = { id: uid(), kind, x: left + (i % 4) * (Wd + 60), y: bottom + Math.floor(i / 4) * (H + GAP), w: Wd, tone: box.colour || (kind === 'board' ? 'plum' : 'white'), title: String(box.title || '').slice(0, 200) };
      if (kind === 'note') n.body = String(box.text || '');
      if (kind === 'board') { n.body = String(box.text || ''); n.boardId = null; if (!n.title) n.title = 'Board'; }
      if (kind === 'list') n.items = (box.items || []).map((t) => ({ id: uid(), text: String(t), done: false }));
      if (kind === 'task') { const t = findTask(ctx, box.task_id); n.taskId = t.id; n.title = t.title; }
      if (kind === 'link') n.url = String(box.url || '');
      if (kind === 'metric') { n.value = Number(box.value) || 0; n.target = Number(box.target) || 0; n.unit = String(box.unit || ''); }
      if (box.from) {
        const src = findFrom(box.from);
        n.x = src.x + (src.w || Wd) + 90; n.y = src.y + made.filter((m) => m._from === src.id).length * (H + 30);
        n._from = src.id;
        edges.push({ id: uid(), from: src.id, to: n.id, label: '' });
      }
      made.push(n); byTitle[norm(n.title)] = n;
    });
    const clean = made.map(({ _from, ...n }) => n);
    const allNodes = [...nodes, ...clean];
    await q(db.from('boards').update({ nodes: allNodes, edges, updated_by: ctx.owner.id, updated_at: now() }).eq('id', b.id).eq('workspace_id', ctx.ws));
    return 'Added ' + clean.length + ' box' + (clean.length === 1 ? '' : 'es') + '. It shows in the app right away.\n\n' + describeBoard({ ...b, nodes: allNodes, edges }, ctx);
  }
});

export async function callTool(db, config, name, args) {
  const fn = HANDLERS[name];
  if (!fn) throw new UserError('Unknown tool ' + name + '.');
  const owner = await findOwner(db, config);
  const ws = owner.workspace_id;
  const core = await loadCore(db, ws);
  const ctx = { ws, owner, ...core };
  return fn(db, ctx, args || {});
}
