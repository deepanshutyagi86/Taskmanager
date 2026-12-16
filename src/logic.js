// Pure helpers: priority score, dates, quick-add parsing, Claude prompts.

export const COLORS = ['#3B63D9', '#D9622B', '#B98A00', '#C9344E', '#13857F', '#7E44B8', '#C2407E', '#4E8A2E', '#1F7FC4', '#B86E1F'];
export const PERSON_COLORS = ['#D9C2E3', '#5EEAD4', '#FDBA74', '#D8B4FE', '#93C5FD', '#FCA5A5', '#FDE68A', '#A7F3D0'];

export const PRIORITIES = {
  P1: { label: 'Urgent', word: 'Urgent', w: 6, bg: 'var(--red-soft)', fg: 'var(--red)', hint: 'Drop everything' },
  P2: { label: 'High', word: 'High', w: 3.9, bg: 'var(--warn-soft)', fg: 'var(--warn)', hint: 'Soon, this week' },
  P3: { label: 'Normal', word: 'Normal', w: 1.8, bg: 'var(--card-2)', fg: 'var(--muted)', hint: 'Regular work' },
  P4: { label: 'Low', word: 'Low', w: 0, bg: 'transparent', fg: 'var(--faint)', hint: 'Someday, no rush' }
};
export const prioWord = (p) => (PRIORITIES[p] || PRIORITIES.P3).word;

export const STATUSES = [
  { id: 'in_progress', label: 'In progress', color: 'var(--accent)', icon: 'live' },
  { id: 'next', label: 'Up next', color: 'var(--muted)', icon: 'next' },
  { id: 'waiting', label: 'Waiting on others', color: 'var(--warn)', icon: 'wait' },
  { id: 'done', label: 'Done', color: 'var(--ok)', icon: 'check' }
];
export const statusLabel = (id) => (STATUSES.find((s) => s.id === id) || STATUSES[1]).label;

export const uid = () =>
  (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

export const initials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';

// ---- Dates (local time, YYYY-MM-DD strings) ----
export const isoDay = (d) => {
  const x = new Date(d);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
};
export const todayIso = () => isoDay(new Date());
export const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoDay(d); };
export const daysUntil = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const a = new Date(y, m - 1, d), b = new Date(); b.setHours(0, 0, 0, 0);
  return Math.round((a - b) / 86400000);
};

export function dueInfo(task) {
  const n = daysUntil(task.due_date);
  const t = task.due_time ? ', ' + task.due_time : '';
  if (n === null) return { label: 'No date', full: 'No due date', color: 'var(--faint)', pts: 0, n };
  if (n < 0) return { label: n === -1 ? 'Yesterday' : Math.abs(n) + 'd overdue', full: 'Overdue by ' + Math.abs(n) + (Math.abs(n) === 1 ? ' day' : ' days'), color: 'var(--red)', pts: 13, n };
  if (n === 0) return { label: 'Today' + (task.due_time ? ' ' + task.due_time : ''), full: 'Due today' + t, color: 'var(--red)', pts: 11, n };
  if (n === 1) return { label: 'Tomorrow', full: 'Due tomorrow' + t, color: 'var(--warn)', pts: 9, n };
  const d = new Date(task.due_date + 'T00:00');
  const nice = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  if (n <= 3) return { label: nice, full: 'Due ' + nice + t, color: 'var(--text-2)', pts: 6, n };
  if (n <= 7) return { label: nice, full: 'Due ' + nice + t, color: 'var(--muted)', pts: 3, n };
  return { label: nice, full: 'Due ' + nice + t, color: 'var(--faint)', pts: 1, n };
}

// ---- Priority score: higher = do it sooner. Shown to the user with a "why" line. ----
export function score(task) {
  if (task.status === 'done') return { value: -99, why: 'done' };
  const due = dueInfo(task);
  const p = (PRIORITIES[task.priority] || PRIORITIES.P3).w;
  const active = task.status === 'in_progress' ? 4 : 0;
  const waiting = task.status === 'waiting' ? -5 : 0;
  const parts = [];
  if (due.pts) parts.push(due.label.toLowerCase() + ' +' + due.pts);
  if (p) parts.push(prioWord(task.priority).toLowerCase() + ' +' + p);
  if (active) parts.push('in progress +4');
  if (waiting) parts.push('waiting −5');
  return { value: due.pts + p + active + waiting, why: parts.join(' · ') || 'no boosts yet' };
}

export const byScore = (a, b) => score(b).value - score(a).value || (a.created_at < b.created_at ? 1 : -1);

// ---- Quick add: "Send invoice fri p1 @vipul #loud" ----
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function parseQuickAdd(raw, businesses, members, defaults) {
  let text = ' ' + raw + ' ';
  const out = { priority: 'P3', due_date: null, assignee_id: defaults.assignee_id, business_id: defaults.business_id };
  text = text.replace(/\s[pP]([1-4])(?=\s)/, (m, n) => { out.priority = 'P' + n; return ' '; });
  text = text.replace(/\s(urgent|high|low)(?=\s)/i, (m, w) => { out.priority = { urgent: 'P1', high: 'P2', low: 'P4' }[w.toLowerCase()]; return ' '; });
  text = text.replace(/\s(today|tonight)(?=\s)/i, () => { out.due_date = addDays(0); return ' '; });
  text = text.replace(/\s(tomorrow|tmrw|kal)(?=\s)/i, () => { out.due_date = addDays(1); return ' '; });
  text = text.replace(/\snext week(?=\s)/i, () => { out.due_date = addDays(7); return ' '; });
  text = text.replace(/\s(sun|mon|tue|wed|thu|fri|sat)[a-z]*(?=\s)/i, (m, d) => {
    const target = WEEKDAYS.indexOf(d.toLowerCase()); let diff = (target - new Date().getDay() + 7) % 7; if (diff === 0) diff = 7;
    out.due_date = addDays(diff); return ' ';
  });
  text = text.replace(/\s@(\w+)/, (m, n) => {
    const hit = members.find((p) => p.name.toLowerCase().startsWith(n.toLowerCase()));
    if (hit) out.assignee_id = hit.id; return hit ? ' ' : m;
  });
  text = text.replace(/\s#([\w-]+)/, (m, n) => {
    const key = n.toLowerCase().replace(/[^a-z0-9]/g, '');
    const hit = businesses.find((b) => b.name.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(key));
    if (hit) out.business_id = hit.id; return hit ? ' ' : m;
  });
  out.title = text.replace(/\s+/g, ' ').trim();
  return out;
}

// ---- Claude prompts (opened with claude.ai/new?q=...) ----
export function taskContext(task, { businesses, members, updates }) {
  const biz = businesses.find((b) => b.id === task.business_id);
  const who = members.find((m) => m.id === task.assignee_id);
  const req = members.find((m) => m.id === task.requester_id);
  const steps = task.steps || [];
  const done = steps.filter((s) => s.done).map((s) => '- ' + s.text).join('\n') || '- none';
  const left = steps.filter((s) => !s.done).map((s) => '- ' + s.text).join('\n') || '- none';
  const log = updates.filter((u) => u.task_id === task.id).slice(-8)
    .map((u) => '- ' + ((members.find((m) => m.id === u.member_id) || {}).name || 'Someone') + ': ' + u.body).join('\n') || '- none';
  return [
    'Task: ' + task.title,
    'Business: ' + (biz ? biz.name : 'none'),
    'Assigned to: ' + (who ? who.name : 'nobody'),
    'Asked by: ' + (req ? req.name : 'me'),
    'Status: ' + statusLabel(task.status) + ' · Priority ' + task.priority + ' · ' + dueInfo(task).full,
    'Next step: ' + (task.next_step || '-'),
    'Notes: ' + (task.notes || '-'),
    'Steps done:\n' + done,
    'Steps left:\n' + left,
    'Recent updates:\n' + log
  ].join('\n');
}

export function writePrompt(task, ctx, opts, me) {
  return 'I am ' + (me ? me.name : 'the owner') + '. Help me with a task from my task manager.\n\n' + ctx +
    '\n\nWrite a ' + opts.channel.toLowerCase() + (opts.to ? ' to ' + opts.to : '') + '. It should: ' +
    (opts.ask || 'move this task forward based on the next step') + '. Tone: ' + opts.tone + '. Keep it short and ready to send.' +
    (opts.channel === 'Email' ? ' Put the subject line first, on its own line starting with "Subject:".' : '');
}

export function planPrompt(openTasks, ctx) {
  const lines = openTasks.slice(0, 12).map((t, i) => {
    const biz = ctx.businesses.find((b) => b.id === t.business_id);
    const who = ctx.members.find((m) => m.id === t.assignee_id);
    return (i + 1) + '. ' + t.title + ' (' + (biz ? biz.name : 'no business') + ', ' + t.priority + ', ' + dueInfo(t).full +
      ', assigned to ' + (who ? who.name : 'nobody') + '). Next step: ' + (t.next_step || '-');
  });
  return 'Plan my day. These are my open tasks across my businesses, highest priority first:\n\n' + lines.join('\n') +
    '\n\nGive me a realistic order for today with time blocks, and tell me what I should delegate or push.';
}

export const claudeUrl = (prompt) => 'https://claude.ai/new?q=' + encodeURIComponent(prompt.slice(0, 12000));

export function sendUrl(channel, to, subjectFallback, body) {
  const enc = encodeURIComponent;
  let subject = subjectFallback, text = body || '';
  const m = text.match(/^\s*Subject:\s*(.+)\n+/i);
  if (m) { subject = m[1].trim(); text = text.slice(m[0].length); }
  if (channel === 'Email') return 'https://mail.google.com/mail/?view=cm&fs=1&to=' + enc(to || '') + '&su=' + enc(subject) + '&body=' + enc(text);
  if (channel === 'WhatsApp') return 'https://wa.me/' + (to || '').replace(/[^0-9]/g, '') + '?text=' + enc(text);
  return 'sms:' + (to || '').replace(/[^0-9+]/g, '') + '?&body=' + enc(text);
}

// localStorage that never throws (private mode, embedded previews)
export const ls = {
  get: (k, d = null) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
};
