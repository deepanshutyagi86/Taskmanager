import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { useBoardOpener } from './boardctx.js';
import { PRIORITIES, STATUSES, dueInfo, score, taskContext, writePrompt, claudeUrl, sendUrl, statusLabel } from './logic.js';

// Text field that saves when you leave it (or press Enter), so typing doesn't spam the database.
export function EditText({ value, onCommit, multiline, className, placeholder, ariaLabel }) {
  const [v, setV] = useState(value || '');
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setV(value || ''); }, [value, focused]);
  const commit = () => { setFocused(false); if ((v || '') !== (value || '')) onCommit(v); };
  const common = { value: v, placeholder, 'aria-label': ariaLabel, className, onFocus: () => setFocused(true), onBlur: commit, onChange: (e) => setV(e.target.value) };
  return multiline
    ? <textarea {...common} />
    : <input {...common} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setV(value || ''); e.currentTarget.blur(); } }} />;
}

export function Avatar({ member, size = 26 }) {
  if (!member) return <span className="av" style={{ width: size, height: size, background: 'var(--card-2)', color: 'var(--muted)', fontSize: size * 0.38 }}>–</span>;
  const ini = member.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span className="av" title={member.name} style={{ width: size, height: size, background: member.color, fontSize: size * 0.38, borderRadius: size * 0.3 }}>{ini}</span>;
}

const fmtSpent = (sec) => { const m = Math.round(sec / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h ' + (m % 60) + 'm'; };
const ago = (iso) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};
export { ago };

export default function TaskCard({ task, ctx, actions, open, tab, onToggle, onTab, onQuick, isFocus }) {
  const boards = useBoardOpener();
  const { businesses, members, updates, me } = ctx;
  const biz = businesses.find((b) => b.id === task.business_id);
  const who = members.find((m) => m.id === task.assignee_id);
  const req = members.find((m) => m.id === task.requester_id);
  const due = dueInfo(task);
  const sc = score(task);
  const done = task.status === 'done';
  const steps = task.steps || [];
  const nDone = steps.filter((s) => s.done).length;
  const thread = updates.filter((u) => u.task_id === task.id);
  const pr = PRIORITIES[task.priority] || PRIORITIES.P3;
  const set = (patch) => actions.updateTask(task.id, patch);

  return (
    <article className={'tcard' + (open ? ' open' : '')}>
      <div className="thead">
        <button className={'check' + (done ? ' done' : '')} aria-label={done ? 'Reopen task' : 'Mark task done'}
          onClick={() => set({ status: done ? 'next' : 'done', ...(task.timer_started_at ? stopTimer(task) : {}) })}>{done ? '✓' : ''}</button>
        <button className="tbtn" aria-expanded={open} onClick={onToggle}>
          <span className="two">
            <span className="ttitle" style={done ? { color: 'var(--faint)', textDecoration: 'line-through' } : null}>{task.title}</span>
            <span className="tmeta">
              <span className="row" style={{ gap: 5, color: 'var(--text-2)' }}><span className="sq" style={{ background: biz ? biz.color : 'var(--line-3)' }} />{biz ? biz.name : 'No business'}</span>
              {task.next_step ? <span>Next: {task.next_step}</span> : <span style={{ color: 'var(--warn)' }}>No next step yet</span>}
              {task.timer_started_at ? <span style={{ color: 'var(--accent)', fontWeight: 600 }}>● timer on</span> : null}{isFocus ? <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Your focus</span> : null}
            </span>
          </span>
          <span style={{ fontSize: 12, fontWeight: 600, color: done ? 'var(--faint)' : due.color, whiteSpace: 'nowrap' }}>{due.label}</span>
          <span className="pr hide-sm" style={{ background: pr.bg, color: pr.fg }}>{pr.word}</span>
          <Avatar member={who} />
        </button>
        {onQuick && <button className="tquick" onClick={onQuick} aria-label={'Change priority, status or due date: ' + task.title} title="Change priority, status, due, business or focus"><Icon name="edit" size={16} /></button>}
      </div>

      {open && (
        <div className="tbody">
          <p className="story">
            <b>{who ? (me && who.id === me.id ? 'You are' : who.name + ' is') : 'Nobody is'}</b> {done ? 'done with this' : 'on this'} for{' '}
            <b style={{ color: biz ? biz.color : 'var(--text)' }}>{biz ? biz.name : 'no business'}</b>, asked by <b>{req ? (me && req.id === me.id ? 'you' : req.name) : 'you'}</b>.{' '}
            {due.full}. {steps.length ? `${nDone} of ${steps.length} steps done.` : 'No steps yet.'} {task.time_spent_sec ? `${fmtSpent(task.time_spent_sec)} logged.` : ''}
          </p>
          <div className="tabs" role="tablist">
            {[['overview', 'Overview'], ['steps', `Steps${steps.length ? ' ' + nDone + '/' + steps.length : ''}`], ['thread', `Thread${thread.length ? ' ' + thread.length : ''}`], ['send', 'Send with Claude']].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={(tab === k ? 'on' : '') + (k === 'send' ? ' ai' : '')} onClick={() => onTab(k)}>{l}</button>
            ))}
            <button className="tabboard" onClick={() => boards.task(task.id)}><Icon name="layers" size={15} />Open board</button>
          </div>
          {tab === 'overview' && <Overview task={task} ctx={ctx} set={set} actions={actions} sc={sc} />}
          {tab === 'steps' && <Steps task={task} set={set} />}
          {tab === 'thread' && <Thread task={task} ctx={ctx} actions={actions} thread={thread} />}
          {tab === 'send' && <Send task={task} ctx={ctx} actions={actions} />}
        </div>
      )}
    </article>
  );
}

export const stopTimer = (task) => ({
  timer_started_at: null,
  time_spent_sec: (task.time_spent_sec || 0) + Math.max(0, Math.round((Date.now() - new Date(task.timer_started_at).getTime()) / 1000))
});

function Overview({ task, ctx, set, actions, sc }) {
  const running = Boolean(task.timer_started_at);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <label className="field nextfield">Next step
        <EditText className="input" value={task.next_step} placeholder="What exactly is the next thing to do?" onCommit={(v) => set({ next_step: v })} />
      </label>
      <div className="props">
        <label className="field">Title<EditText className="input" value={task.title} onCommit={(v) => v.trim() && set({ title: v.trim() })} /></label>
        <label className="field">Status
          <select className="select" value={task.status} onChange={(e) => set({ status: e.target.value })}>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select></label>
        <label className="field">Priority
          <select className="select" value={task.priority} onChange={(e) => set({ priority: e.target.value })}>
            {Object.entries(PRIORITIES).map(([k, p]) => <option key={k} value={k}>{p.label} · {p.hint}</option>)}
          </select></label>
        <label className="field">Due date<input className="input" type="date" value={task.due_date || ''} onChange={(e) => set({ due_date: e.target.value || null })} /></label>
        <label className="field">Time (optional)<input className="input" type="time" value={task.due_time || ''} onChange={(e) => set({ due_time: e.target.value || null })} /></label>
        <label className="field">Assigned to
          <select className="select" value={task.assignee_id || ''} onChange={(e) => set({ assignee_id: e.target.value || null })}>
            <option value="">Nobody</option>
            {ctx.members.map((m) => <option key={m.id} value={m.id}>{m.name}{ctx.me && m.id === ctx.me.id ? ' (you)' : ''}</option>)}
          </select></label>
        <label className="field">Asked by
          <select className="select" value={task.requester_id || ''} onChange={(e) => set({ requester_id: e.target.value || null })}>
            <option value="">—</option>
            {ctx.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select></label>
        <label className="field">Business
          <select className="select" value={task.business_id || ''} onChange={(e) => set({ business_id: e.target.value || null })}>
            <option value="">No business</option>
            {ctx.businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
      </div>
      <label className="field">Notes
        <EditText multiline className="textarea" value={task.notes} placeholder="Context, links, anything worth remembering…" onCommit={(v) => set({ notes: v })} />
      </label>
      <div className="row">
        <button className="btn sm" style={running ? { background: 'var(--accent-soft)', borderColor: 'var(--accent-line)', color: 'var(--accent)' } : null}
          onClick={() => set(running ? stopTimer(task) : { timer_started_at: new Date().toISOString(), status: task.status === 'done' ? 'in_progress' : task.status === 'next' ? 'in_progress' : task.status })}>
          {running ? '● Timer running · Stop' : 'Start timer'}
        </button>
        <span className="sub" style={{ flex: 1, fontSize: 12 }}>Score {task.status === 'done' ? '—' : sc.value.toFixed(1)} = {sc.why}</span>
        <ConfirmButton label="Delete" confirmLabel="Tap again to delete" onConfirm={() => actions.deleteTask(task.id)} />
      </div>
    </div>
  );
}

function Steps({ task, set }) {
  const [draft, setDraft] = useState('');
  const steps = task.steps || [];
  const nDone = steps.filter((s) => s.done).length;
  const save = (next) => {
    const firstOpen = next.find((s) => !s.done);
    const nextStepFollows = !task.next_step || steps.some((s) => s.text === task.next_step);
    set({ steps: next, ...(nextStepFollows ? { next_step: firstOpen ? firstOpen.text : '' } : {}) });
  };
  const add = () => { if (!draft.trim()) return; save([...steps, { text: draft.trim(), done: false }]); setDraft(''); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 600 }}>
      <div className="bar" style={{ height: 5 }}><span style={{ width: steps.length ? (nDone / steps.length) * 100 + '%' : 0, background: 'var(--accent)' }} /></div>
      {steps.map((s, i) => (
        <label key={i} className={'step' + (s.done ? ' done' : '')}>
          <input type="checkbox" checked={s.done} onChange={() => save(steps.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} />
          <span>{s.text}</span>
          <button className="x" aria-label="Remove step" onClick={(e) => { e.preventDefault(); save(steps.filter((_, j) => j !== i)); }}>✕</button>
        </label>
      ))}
      <label className="row" style={{ flexWrap: 'nowrap' }}>
        <span className="sr">New step</span>
        <input className="input" style={{ borderStyle: 'dashed', background: 'transparent' }} value={draft} placeholder="+ Add a step and press Enter"
          onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      </label>
      <span className="sub" style={{ fontSize: 12 }}>Ticking a step moves "Next step" to the next open one automatically.</span>
    </div>
  );
}

function Thread({ task, ctx, actions, thread }) {
  const [draft, setDraft] = useState('');
  const post = () => { if (!draft.trim()) return; actions.addUpdate(task.id, draft); setDraft(''); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 680 }}>
      {thread.length === 0 && <span className="sub">No updates yet. Write what you did, or @mention someone.</span>}
      {thread.map((u) => {
        const m = ctx.members.find((x) => x.id === u.member_id);
        return (
          <div key={u.id} className="msg">
            <Avatar member={m} size={30} />
            <div className="body"><span style={{ fontSize: 13, color: 'var(--text)' }}><b>{m ? m.name : 'Someone'}</b> <span className="muted" style={{ fontSize: 12 }}>{ago(u.created_at)}</span></span><span>{u.body}</span></div>
          </div>
        );
      })}
      <label className="row" style={{ flexWrap: 'nowrap' }}>
        <span className="sr">Post an update</span>
        <input className="input" style={{ height: 40 }} value={draft} placeholder="Post an update, or @mention someone…" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && post()} />
        <button className="btn sm" style={{ height: 40, background: 'var(--text)', color: 'var(--accent-ink)', borderColor: 'var(--text)' }} onClick={post}>Post</button>
      </label>
    </div>
  );
}

function Send({ task, ctx, actions }) {
  const req = ctx.members.find((m) => m.id === task.requester_id);
  const [o, setO] = useState({ channel: 'Email', to: req && req.email && (!ctx.me || req.id !== ctx.me.id) ? req.email : '', ask: '', tone: 'friendly', reply: '' });
  const [copied, setCopied] = useState(false);
  const prompt = writePrompt(task, taskContext(task, ctx), o, ctx.me);
  const up = (k) => (e) => setO((x) => ({ ...x, [k]: e.target.value }));
  const copy = async () => { try { await navigator.clipboard.writeText(prompt); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt('Copy this prompt:', prompt); } };
  const label = o.channel === 'Email' ? 'Open in Gmail →' : o.channel === 'WhatsApp' ? 'Open WhatsApp →' : 'Open Messages →';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="row">{['Email', 'WhatsApp', 'Text message'].map((c) => <button key={c} className={'pill' + (o.channel === c ? ' on' : '')} onClick={() => setO((x) => ({ ...x, channel: c }))}>{c}</button>)}</div>
      <div className="props" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))' }}>
        <label className="field">To<input className="input" value={o.to} onChange={up('to')} placeholder={o.channel === 'Email' ? 'name@email.com' : 'Phone with country code, e.g. 9198…'} /></label>
        <label className="field">Tone
          <select className="select" value={o.tone} onChange={up('tone')}>
            <option value="friendly">Friendly</option><option value="professional">Professional</option>
            <option value="short and direct">Short and direct</option><option value="Hinglish, casual">Hinglish, casual</option>
          </select></label>
      </div>
      <label className="field">What should it say?<input className="input" style={{ height: 42, fontSize: 14 }} value={o.ask} onChange={up('ask')} placeholder="e.g. share the December report and ask for a call on Friday" /></label>
      <div className="aibox">
        <span style={{ fontSize: 12, color: 'var(--accent)' }}>Claude gets the whole task as context: business, people, steps, notes and the latest updates.</span>
        <div className="row">
          <a className="btn sm violet-solid" href={claudeUrl(prompt)} target="_blank" rel="noopener noreferrer"><Icon name="spark" size={15} />Write it in Claude</a>
          <button className="btn sm violet" onClick={copy}>{copied ? 'Prompt copied ✓' : 'Copy prompt'}</button>
        </div>
      </div>
      <label className="field">Final message: paste Claude's draft here and edit it
        <textarea className="textarea" style={{ minHeight: 110 }} value={o.reply} onChange={up('reply')} placeholder={o.channel === 'Email' ? 'Subject: …\n\nHi …' : 'Your message…'} />
      </label>
      <div className="row">
        <a className={'btn sm lime'} href={sendUrl(o.channel, o.to, task.title, o.reply)} target="_blank" rel="noopener noreferrer">{label}</a>
        <button className="btn sm" disabled={!o.reply.trim()} onClick={() => {
          actions.addUpdate(task.id, 'Sent ' + o.channel.toLowerCase() + (o.to ? ' to ' + o.to : '') + ':\n' + o.reply.trim());
          setO((x) => ({ ...x, reply: '', ask: '' }));
        }}>Save to thread as sent</button>
      </div>
      <span className="sub" style={{ fontSize: 12 }}>Status now: {statusLabel(task.status)}. Agent mode (Claude doing the step for you) comes with the HQ connector in the next phase.</span>
    </div>
  );
}

// Two-tap delete button (no browser confirm dialogs, which some embeds block).
export function ConfirmButton({ label = 'Delete', confirmLabel = 'Tap again to confirm', onConfirm, className = 'btn sm danger' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return undefined; const t = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(t); }, [armed]);
  return <button className={className} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>{armed ? confirmLabel : label}</button>;
}
