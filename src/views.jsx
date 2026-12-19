import { useEffect, useMemo, useRef, useState } from 'react';
import TaskCard, { Avatar, EditText, ago, ConfirmButton, stopTimer } from './TaskCard.jsx';
import { useBoardOpener } from './boardctx.js';
import Icon, { STATUS_ICON } from './Icon.jsx';
import { COLORS, PERSON_COLORS, PRIORITIES, STATUSES, byScore, dueInfo, parseQuickAdd, planPrompt, claudeUrl, score, ls, addDays, prioWord } from './logic.js';
import { isCloud } from './store.js';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const firstName = (m) => (m ? m.name.split(' ')[0] : '');

/* ------------------------------ HOME ------------------------------ */
export function Home({ ctx, actions, go, openTask, openNew, state }) {
  const { tasks, businesses, members, me } = ctx;
  const open = tasks.filter((t) => t.status !== 'done').sort(byScore);
  const mine = open.filter((t) => t.assignee_id === me.id);
  const top = mine[0] || open[0];
  const dueToday = open.filter((t) => { const n = dueInfo(t).n; return n !== null && n <= 0; });
  const today = open.filter((t) => { const n = dueInfo(t).n; return (n !== null && n <= 0) || t.status === 'in_progress'; });
  const waiting = open.filter((t) => t.status === 'waiting').length;
  const withTeam = open.filter((t) => t.assignee_id && t.assignee_id !== me.id).length;

  const stepDone = (t) => {
    const steps = t.steps || [];
    const i = steps.findIndex((s) => !s.done);
    if (i < 0) { actions.updateTask(t.id, { status: 'done' }); actions.addUpdate(t.id, 'Marked done'); return; }
    const next = steps.map((s, j) => (j === i ? { ...s, done: true } : s));
    const nx = next.find((s) => !s.done);
    actions.updateTask(t.id, { steps: next, next_step: nx ? nx.text : 'All steps done — mark it complete', status: t.status === 'next' ? 'in_progress' : t.status });
    actions.addUpdate(t.id, 'Done: ' + steps[i].text);
  };

  const [pin, setPin] = useFocusPin(me);
  const [sheet, setSheet] = useState(null);
  const pinned = pin ? open.find((t) => t.id === pin) : null;
  const focus = pinned || top;
  const pool = (mine.length ? mine : open).filter((t) => !focus || t.id !== focus.id);
  const queue = pool.slice(0, 3);
  const sheetTask = sheet && tasks.find((t) => t.id === sheet);

  return (
    <>
      <header className="homehead">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span className="sub">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · {greet()}, {firstName(me)}</span>
          <h1 className="greet">Now</h1>
          <div className="statline">
            <span className={dueToday.length ? 'stat hot' : 'stat'}><b>{dueToday.length}</b> due today</span>
            <span className="stat"><b>{open.filter((t) => t.status === 'in_progress').length}</b> in progress</span>
            <span className="stat"><b>{waiting}</b> waiting on others</span>
            {withTeam > 0 && <span className="stat"><b>{withTeam}</b> with your team</span>}
          </div>
        </div>
        <div className="homeactions">
          {open.length > 0 && <a className="btn" href={claudeUrl(planPrompt(open, ctx))} target="_blank" rel="noopener noreferrer"><Icon name="spark" size={16} />Plan my day with Claude</a>}
          {me.role === 'owner' && <button className="btn mobile-only" onClick={() => go('gst')} aria-label="GST"><Icon name="rupee" size={18} /><span className="gstlabel">GST</span></button>}
          <button className="btn mobile-only" onClick={() => go('settings')} aria-label="Settings"><Icon name="settings" size={18} /></button>
        </div>
      </header>

      {!top && <GettingStarted ctx={ctx} state={state} go={go} openNew={openNew} />}

      {focus ? (
        <div className="nowgrid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
            <FocusCard t={focus} ctx={ctx} actions={actions} pinned={Boolean(pinned)} onUnpin={() => setPin(null)}
              onStepDone={() => stepDone(focus)} onOpen={() => openTask(focus.id)} onSend={() => openTask(focus.id, 'send')}
              onChange={() => setSheet(focus.id)} onSkip={queue[0] ? () => setPin(queue[0].id) : null} />
            {queue.length > 0 && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }} aria-label="Up next">
                <div className="row" style={{ justifyContent: 'space-between' }}><h2>Up next</h2><button className="btn sm ghost" onClick={() => go('tasks')}>All tasks<Icon name="chevron" size={14} /></button></div>
                <div className="queue">
                  {queue.map((t) => <QueueCard key={t.id} t={t} ctx={ctx} onOpen={() => openTask(t.id)} onFocus={() => setPin(t.id)} onChange={() => setSheet(t.id)} />)}
                </div>
              </section>
            )}
          </div>
          <BusinessRank ctx={ctx} go={go} />
        </div>
      ) : (
        <div className="focuscard"><span className="eyebrow">Focus · now</span><span className="big">Nothing open. Add your first task.</span>
          <div><button className="btn lime" onClick={() => openNew({})}><Icon name="plus" size={16} />Add a task</button></div></div>
      )}

      {sheetTask && <TaskQuickSheet t={sheetTask} ctx={ctx} actions={actions} openTask={openTask} onClose={() => setSheet(null)}
        isFocus={focus && focus.id === sheetTask.id} onFocus={() => setPin(sheetTask.id)} />}

      <HomeBoard ctx={ctx} actions={actions} openTask={openTask} openNew={openNew} go={go} />

      {top && <GettingStarted ctx={ctx} state={state} go={go} openNew={openNew} />}

      <div className="grid">
        <section className="card">
          <h2>Today</h2>
          {today.length === 0 && <span className="sub">Nothing due today.</span>}
          {today.map((t) => { const b = businesses.find((x) => x.id === t.business_id); const w = members.find((x) => x.id === t.assignee_id); const d = dueInfo(t); const pr = PRIORITIES[t.priority];
            return (
              <button key={t.id} className="listbtn" onClick={() => openTask(t.id)}>
                <span className="time" style={{ color: d.color }}>{d.n !== null && d.n <= 0 ? (t.due_time || d.label) : 'Ongoing'}</span>
                <span className="stripe" style={{ background: b ? b.color : 'var(--line-3)' }} />
                <span className="two"><b>{t.title}</b><small>{b ? b.name : 'No business'} · {w ? w.name : 'Unassigned'}</small></span>
                <span className="pr" style={{ background: pr.bg, color: pr.fg }}>{pr.word}</span>
              </button>);
          })}
        </section>
        <section className="card">
          <h2>Team right now</h2>
          {members.map((m) => { const theirs = open.filter((t) => t.assignee_id === m.id); const cur = theirs.find((t) => t.status === 'in_progress') || theirs[0];
            return (
              <div key={m.id} className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
                <Avatar member={m} size={34} />
                <span className="two"><b>{m.id === me.id ? 'You' : m.name}</b><small>{cur ? (cur.status === 'in_progress' ? 'Working on: ' : cur.status === 'waiting' ? 'Waiting on: ' : 'Up next: ') + cur.title : 'Nothing assigned'}</small></span>
                <span className="sub">{theirs.length} open</span>
              </div>);
          })}
          {members.length < 2 && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => go('settings')}>+ Add people</button>}
        </section>
      </div>

    </>
  );
}

function HomeBoard({ ctx, actions, openTask, openNew, go }) {
  const key = 'empirehq:home-board-hidden:' + (ctx.me ? ctx.me.id : '');
  const [hidden, setHidden] = useState(() => ls.get(key, '') === '1');
  const toggle = () => { ls.set(key, hidden ? '' : '1'); setHidden(!hidden); };
  const [order] = useBoardOrder();
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Your businesses</h2>
        <span className="row" style={{ gap: 6 }}>
          {!hidden && <button className="btn sm ghost" onClick={() => go('board')}>Open board</button>}
          <button className="btn sm ghost" onClick={toggle} aria-expanded={!hidden}>{hidden ? 'Show' : 'Hide'}</button>
        </span>
      </div>
      {!hidden && <BusinessBoard ctx={ctx} actions={actions} openTask={openTask} openNew={openNew} go={go} limit={6} order={order} />}
    </section>
  );
}

function GettingStarted({ ctx, state, go, openNew }) {
  const key = 'empirehq:guide-hidden:' + (ctx.me ? ctx.me.id : '');
  const [hidden, setHidden] = useState(() => ls.get(key, '') === '1');
  const owner = ctx.me.role === 'owner';
  const steps = [
    { done: ctx.businesses.length > 0, title: 'Check your businesses', sub: 'Rename, recolour or remove them in Settings', act: () => go('settings') },
    { done: ctx.tasks.length > 0, title: 'Add your first task', sub: 'Tap "+ New task": name it, pick the business, set a due date', act: () => openNew({}) },
    { done: ctx.tasks.some((t) => t.next_step), title: 'Give a task a first step', sub: 'The first step is what Home tells you to do next', act: () => go('tasks') },
    ...(owner ? [{ done: ctx.members.length > 1, title: 'Add your team (optional)', sub: 'Settings → People: name + email, then assign them tasks', act: () => go('settings') }] : []),
    ...(owner ? [{ done: Boolean(state && state.gstProfile), title: 'Set up GST (optional)', sub: 'Your GSTIN and which businesses are under it', act: () => go('gst') }] : [])
  ];
  const left = steps.filter((x) => !x.done).length;
  if (hidden || left === 0) return null;
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>Getting started <span className="sub" style={{ fontWeight: 400 }}>· {steps.length - left} of {steps.length} done</span></h2>
        <button className="btn sm ghost" onClick={() => { ls.set(key, '1'); setHidden(true); }}>Hide</button>
      </div>
      <div className="checklist">
        {steps.map((x) => (
          <button key={x.title} className="checkrow" onClick={x.act}>
            <span className={'tick' + (x.done ? ' on' : '')}>{x.done ? '✓' : ''}</span>
            <span className="two"><b style={x.done ? { color: 'var(--faint)', textDecoration: 'line-through' } : null}>{x.title}</b><small>{x.sub}</small></span>
            {!x.done && <span className="muted">→</span>}
          </button>
        ))}
      </div>
    </section>
  );
}

export function bizStats(b, tasks) {
  const ts = tasks.filter((t) => t.business_id === b.id);
  const open = ts.filter((t) => t.status !== 'done').sort(byScore);
  const done = ts.length - open.length;
  const urgent = open.filter((t) => { const n = dueInfo(t).n; return n !== null && n <= 0; }).length;
  return { total: ts.length, open: open.length, done, urgent, pct: ts.length ? Math.round((done / ts.length) * 100) : 0, next: open[0] ? (open[0].next_step || open[0].title) : 'Nothing open' };
}

/* Pinned focus: you can override the automatic order and say "this one now". Shared between Now, Board and Tasks. */
export function useFocusPin(me) {
  const key = 'empirehq:focus:' + (me ? me.id : '');
  const [pin, setPinState] = useState(() => ls.get(key, '') || null);
  useEffect(() => {
    const h = () => setPinState(ls.get(key, '') || null);
    window.addEventListener('hq-focus', h);
    return () => window.removeEventListener('hq-focus', h);
  }, [key]);
  const setPin = (id) => { ls.set(key, id || ''); setPinState(id || null); window.dispatchEvent(new Event('hq-focus')); };
  return [pin, setPin];
}

function useTick(on) {
  const [, setN] = useState(0);
  useEffect(() => { if (!on) return undefined; const i = setInterval(() => setN((n) => n + 1), 1000); return () => clearInterval(i); }, [on]);
}
const mmss = (sec) => { const m = Math.floor(sec / 60); const s2 = sec % 60; return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : m) + ':' + String(s2).padStart(2, '0'); };

export function PrioChip({ p, onClick }) {
  const pr = PRIORITIES[p] || PRIORITIES.P3;
  const body = <>{p === 'P1' && <Icon name="flame" size={13} />}{pr.word}</>;
  return onClick
    ? <button type="button" className="pr prbtn" style={{ background: pr.bg, color: pr.fg }} onClick={onClick} aria-label={'Priority: ' + pr.word + '. Change'}>{body}</button>
    : <span className="pr" style={{ background: pr.bg, color: pr.fg }}>{body}</span>;
}
export function StatusChip({ status, onClick }) {
  const st = STATUSES.find((x) => x.id === status) || STATUSES[1];
  const body = <><Icon name={STATUS_ICON[st.id]} size={14} />{st.label}</>;
  return onClick
    ? <button type="button" className="stchip" style={{ color: st.color }} onClick={onClick} aria-label={'Status: ' + st.label + '. Change'}>{body}</button>
    : <span className="stchip" style={{ color: st.color }}>{body}</span>;
}

function FocusCard({ t, ctx, actions, pinned, onUnpin, onStepDone, onOpen, onSend, onChange, onSkip }) {
  const boards = useBoardOpener();
  const b = ctx.businesses.find((x) => x.id === t.business_id);
  const req = ctx.members.find((x) => x.id === t.requester_id);
  const steps = t.steps || []; const n = steps.filter((s) => s.done).length; const d = dueInfo(t);
  const cur = steps.findIndex((s) => !s.done);
  const running = Boolean(t.timer_started_at);
  useTick(running);
  const elapsed = running ? Math.max(0, Math.round((Date.now() - new Date(t.timer_started_at).getTime()) / 1000)) : 0;
  const toggleStep = (i) => {
    const next = steps.map((s, j) => (j === i ? { ...s, done: !s.done } : s));
    const nx = next.find((s) => !s.done);
    actions.updateTask(t.id, { steps: next, next_step: nx ? nx.text : t.next_step, status: t.status === 'next' ? 'in_progress' : t.status });
  };
  const timer = () => actions.updateTask(t.id, running ? stopTimer(t) : { timer_started_at: new Date().toISOString(), status: t.status === 'in_progress' ? t.status : 'in_progress' });
  return (
    <section className="focuscard" aria-label="Your focus now">
      <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
        <span className="eyebrow"><Icon name={pinned ? 'pin' : 'live'} size={14} />{pinned ? 'Focus · pinned by you' : 'Focus · now'}
          {pinned && <button type="button" className="linkbtn" style={{ marginLeft: 8, fontSize: 12, textTransform: 'none', letterSpacing: 0 }} onClick={onUnpin}>Unpin (back to auto)</button>}</span>
        <span className="row" style={{ gap: 6 }}>
          <PrioChip p={t.priority} onClick={onChange} />
          <button type="button" className="duechip" style={{ color: d.color }} onClick={onChange} aria-label={d.full + '. Change'}><Icon name="cal" size={13} />{d.label}</button>
          <StatusChip status={t.status} onClick={onChange} />
        </span>
      </div>
      <h2 className="focustitle"><button type="button" className="linkplain" onClick={onOpen}>{t.title}</button></h2>
      <span className="sub" style={{ fontSize: 14 }}>
        <span className="sq" style={{ background: b ? b.color : 'var(--line-3)', marginRight: 6, display: 'inline-block' }} />{b ? b.name : 'No business'} · asked by {req ? (req.id === ctx.me.id ? 'you' : req.name) : 'you'}{steps.length ? ' · step ' + Math.min(n + 1, steps.length) + ' of ' + steps.length : ''}
      </span>
      {steps.length > 0 ? (
        <ol className="focussteps">
          {steps.map((s, i) => (
            <li key={i}>
              <button type="button" className={'focusstep' + (i === cur ? ' cur' : '') + (s.done ? ' done' : '')} onClick={() => toggleStep(i)} aria-pressed={s.done}>
                <span className="fsbox">{s.done && <Icon name="check" size={12} stroke={3} />}</span>
                <span className="fstext">{s.text}</span>
                {i === cur && <span className="fsnow">Now</span>}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <div className="fsnext">
          <span className="eyebrow" style={{ fontSize: 11 }}>Next step</span>
          <EditText className="input" value={t.next_step} placeholder="What exactly is the next thing to do?" ariaLabel="Next step" onCommit={(v) => actions.updateTask(t.id, { next_step: v })} />
        </div>
      )}
      <div className="row" style={{ gap: 8 }}>
        <button className="btn lime btn-lg" onClick={onStepDone}><Icon name="check" size={18} />{steps.some((s) => !s.done) ? 'Step done' : 'Mark task done'}</button>
        <button className={'btn btn-lg' + (running ? ' running' : '')} onClick={timer}><Icon name={running ? 'stop' : 'timer'} size={18} />{running ? 'Stop · ' + mmss(elapsed) : 'Start focus timer'}</button>
        <button className="btn btn-lg" onClick={onSend}><Icon name="spark" size={18} />Write with Claude</button>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={() => boards.task(t.id)}><Icon name="layers" size={16} />Board</button>
        <button className="btn ghost" onClick={onChange}><Icon name="edit" size={16} />Change</button>
        {onSkip && <button className="btn ghost" onClick={onSkip}>Next task<Icon name="skip" size={16} /></button>}
      </div>
    </section>
  );
}

function QueueCard({ t, ctx, onOpen, onFocus, onChange }) {
  const b = ctx.businesses.find((x) => x.id === t.business_id); const d = dueInfo(t);
  return (
    <article className="qcard">
      <span className="row" style={{ gap: 6, fontSize: 12, color: 'var(--muted)', flexWrap: 'nowrap' }}><span className="sq" style={{ background: b ? b.color : 'var(--line-3)' }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b ? b.name : 'No business'}</span></span>
      <button type="button" className="qtitle" onClick={onOpen}>{t.title}</button>
      <span className="row" style={{ gap: 8 }}><PrioChip p={t.priority} onClick={onChange} /><span className="duechip static" style={{ color: d.color }}><Icon name="cal" size={13} />{d.label}</span>{t.status !== 'next' && <StatusChip status={t.status} />}</span>
      <span className="row" style={{ gap: 6, marginTop: 'auto' }}>
        <button className="btn sm" onClick={onFocus}><Icon name="pin" size={14} />Focus on this</button>
        <button className="btn sm ghost" onClick={onChange} aria-label={'Change ' + t.title}><Icon name="edit" size={14} />Change</button>
      </span>
    </article>
  );
}

function BusinessRank({ ctx, go }) {
  const { cols, quiet } = businessColumns(ctx, 'smart');
  return (
    <aside className="bizrank" aria-label="Businesses, busiest first">
      <h2>Businesses <span className="sub" style={{ fontWeight: 400 }}>· busiest first</span></h2>
      {cols.map((c) => { const total = c.items.length + c.done;
        return (
          <button key={c.key} type="button" className="bizrow" onClick={() => c.key !== '_none' && go('tasks', { biz: c.key })}>
            <span className="row" style={{ gap: 8, flexWrap: 'nowrap', fontWeight: 700, fontSize: 14 }}><span className="sq" style={{ width: 9, height: 9, background: c.color }} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span><Icon name="chevron" size={14} /></span>
            <span className="meter"><span style={{ width: (total ? Math.round((c.done / total) * 100) : 0) + '%', background: c.color }} /></span>
            <span className="colmeta">
              {c.live > 0 && <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{c.live} in progress</span>}
              {c.due > 0 && <span style={{ color: 'var(--red)', fontWeight: 600 }}>{c.due} due</span>}
              <span>{c.items.length} open</span>
            </span>
          </button>);
      })}
      {quiet.length > 0 && <span className="sub" style={{ fontSize: 12 }}>Nothing open: {quiet.map((q) => q.name).join(', ')}</span>}
    </aside>
  );
}

/* The one place to change a task fast: priority, status, due date, business, focus. Works with a tap on phones. */
export function TaskQuickSheet({ t, ctx, actions, openTask, onClose, isFocus, onFocus }) {
  const boards = useBoardOpener();
  const set = (patch) => actions.updateTask(t.id, patch);
  const d = dueInfo(t);
  const DUE = [['Today', 0], ['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]];
  return (
    <Sheet title={t.title} onClose={onClose} labelId="qs-title">
      {onFocus && (
        <button className={'sheetbtn' + (isFocus ? ' on' : '')} aria-pressed={Boolean(isFocus)} onClick={() => { onFocus(); onClose(); }}>
          <Icon name="pin" size={18} />{isFocus ? 'This is your focus now' : 'Make this my focus now'}<span className="sub" style={{ marginLeft: 'auto', fontWeight: 500 }}>overrides the auto order</span>
        </button>)}
      <div className="field">How important?
        <div className="sheetgrid">
          {Object.entries(PRIORITIES).map(([k, p]) => (
            <button key={k} className={'sheetbtn' + (t.priority === k ? ' on' : '')} aria-pressed={t.priority === k} onClick={() => set({ priority: k })}>
              <span className="pr" style={{ background: p.bg, color: p.fg }}>{k === 'P1' && <Icon name="flame" size={13} />}{p.word}</span><span className="sub" style={{ fontWeight: 500, fontSize: 12 }}>{p.hint}</span>
            </button>))}
        </div>
      </div>
      <div className="field">Status
        <div className="sheetgrid">
          {STATUSES.map((s) => (
            <button key={s.id} className={'sheetbtn' + (t.status === s.id ? ' on' : '')} aria-pressed={t.status === s.id} onClick={() => set({ status: s.id })}>
              <span style={{ color: s.color, display: 'inline-flex' }}><Icon name={STATUS_ICON[s.id]} size={18} /></span>{s.label}
            </button>))}
        </div>
      </div>
      <div className="field">Due <span className="sub" style={{ fontWeight: 400 }}>· now {d.full.toLowerCase()}</span>
        <div className="row" style={{ gap: 6, marginTop: 4 }}>
          {DUE.map(([l, n]) => { const v = addDays(n); return <button key={l} className={'pill' + (t.due_date === v ? ' on' : '')} aria-pressed={t.due_date === v} onClick={() => set({ due_date: v })}>{l}</button>; })}
          <button className={'pill' + (!t.due_date ? ' on' : '')} aria-pressed={!t.due_date} onClick={() => set({ due_date: null })}>No date</button>
          <input className="input" type="date" aria-label="Pick a date" style={{ width: 170 }} value={t.due_date || ''} onChange={(e) => set({ due_date: e.target.value || null })} />
        </div>
      </div>
      <div className="field">Business
        <div className="sheetlist">
          {ctx.businesses.map((b) => <button key={b.id} className={'sheetbtn' + (t.business_id === b.id ? ' on' : '')} aria-pressed={t.business_id === b.id} onClick={() => set({ business_id: b.id })}><span className="sq" style={{ width: 10, height: 10, background: b.color }} />{b.name}{t.business_id === b.id && <span style={{ marginLeft: 'auto', display: 'inline-flex' }}><Icon name="check" size={16} /></span>}</button>)}
        </div>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn lime" onClick={onClose}><Icon name="check" size={16} />Done editing</button>
        <button className="btn" onClick={() => { onClose(); openTask(t.id); }}>Open full task</button>
        <button className="btn" onClick={() => { onClose(); boards.task(t.id); }}><Icon name="layers" size={16} />Open board</button>
      </div>
    </Sheet>
  );
}

/* ------------------------------ TASKS ------------------------------ */
export function Tasks({ ctx, actions, biz, setBiz, openId, openTab, setOpen, focusSignal, openNew }) {
  const boards = useBoardOpener();
  const { tasks, businesses, members, me } = ctx;
  const [group, setGroup] = useState(() => ls.get('empirehq:group', 'business'));
  const [collapsed, setCollapsed] = useState({ done: true });
  const [draft, setDraft] = useState('');
  const [sheet, setSheet] = useState(null);
  const [pin, setPin] = useFocusPin(me);
  const sheetTask = sheet && tasks.find((t) => t.id === sheet);
  const inputRef = useRef(null);
  useEffect(() => { ls.set('empirehq:group', group); }, [group]);
  useEffect(() => { if (focusSignal && inputRef.current) inputRef.current.focus(); }, [focusSignal]);

  const scoped = tasks.filter((t) => biz === 'all' || t.business_id === biz).sort(byScore);
  const openT = scoped.filter((t) => t.status !== 'done');
  const doneT = scoped.filter((t) => t.status === 'done').sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || '')).slice(0, 50);
  let groups;
  if (group === 'status') groups = STATUSES.map((s) => ({ key: s.id, name: s.label, color: s.color, items: s.id === 'done' ? doneT : openT.filter((t) => t.status === s.id) }));
  else if (group === 'person') groups = [...members.map((m) => ({ key: 'p' + m.id, name: m.id === me.id ? m.name + ' (you)' : m.name, color: m.color, items: openT.filter((t) => t.assignee_id === m.id) })),
    { key: 'none', name: 'Unassigned', color: 'var(--line-3)', items: openT.filter((t) => !t.assignee_id) }, { key: 'done', name: 'Done', color: 'var(--ok)', items: doneT }];
  else groups = [...businesses.map((b) => ({ key: 'b' + b.id, name: b.name, color: b.color, items: openT.filter((t) => t.business_id === b.id) })),
    { key: 'nobiz', name: 'No business', color: 'var(--line-3)', items: openT.filter((t) => !t.business_id) }, { key: 'done', name: 'Done', color: 'var(--ok)', items: doneT }];
  groups = groups.filter((g) => g.items.length);

  const add = () => {
    if (!draft.trim()) return;
    const p = parseQuickAdd(draft, businesses, members, { assignee_id: me.id, business_id: biz === 'all' ? null : biz });
    const id = actions.addTask({ ...p, title: p.title || 'New task' });
    setDraft(''); setOpen(id, 'overview');
  };
  const current = businesses.find((b) => b.id === biz);

  return (
    <>
      <header className="row" style={{ gap: 12 }}>
        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h1>{current ? current.name : 'All tasks'}</h1>
          <span className="sub">{openT.length} open · ranked by priority score · click a task to open it</span>
        </div>
        <button className="btn lime" onClick={() => openNew(biz !== 'all' ? { business_id: biz } : {})}>+ New task</button>
        <div className="seg" role="group" aria-label="Group by">
          {[['business', 'Business'], ['status', 'Status'], ['person', 'Person']].map(([k, l]) => <button key={k} className={group === k ? 'on' : ''} onClick={() => setGroup(k)}>{l}</button>)}
        </div>
      </header>
      <div className="mobile-biz">
        <button className={'pill' + (biz === 'all' ? ' on' : '')} onClick={() => setBiz('all')}>All</button>
        {businesses.map((b) => <button key={b.id} className={'pill' + (biz === b.id ? ' on' : '')} onClick={() => setBiz(b.id)} style={{ whiteSpace: 'nowrap' }}>{b.name}</button>)}
      </div>
      <div className="composer">
        <label>
          <span className="sr">New task</span>
          <span className="plusbox">+</span>
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder={current ? `Quick add to ${current.name}…` : 'Quick add a task…'} />
          <button className={'btn sm' + (draft.trim() ? ' lime' : '')} onClick={add}>Add ↵</button>
        </label>
        <div className="hints" style={{ fontFamily: 'inherit' }}>Quick add: type and press Enter. Optional shortcuts: <span>tomorrow</span><span>urgent</span><span>high</span> <span>@name</span> (assign) <span>#business</span></div>
      </div>
      {groups.length === 0 && <div className="empty">No tasks here yet. Use "+ New task", or type one above and press Enter.</div>}
      {groups.map((g) => {
        const isCol = collapsed[g.key];
        return (
          <section key={g.key} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <button className="grouphead" style={{ flex: 1 }} onClick={() => setCollapsed((c) => ({ ...c, [g.key]: !c[g.key] }))}>
                <span style={{ width: 14, color: 'var(--faint)', display: 'inline-flex', transform: isCol ? 'none' : 'rotate(90deg)' }}><Icon name="chevron" size={14} /></span><span className="sq" style={{ width: 9, height: 9, background: g.color }} />{g.name}<span className="n">{g.items.length}</span>
              </button>
              {ctx.businesses.some((b) => b.id === g.key) && <button className="btn sm ghost" onClick={() => boards.business(g.key)}><Icon name="layers" size={14} />Board</button>}
            </div>
            {!isCol && g.items.map((t) => (
              <TaskCard key={t.id} task={t} ctx={ctx} actions={actions} open={openId === t.id} tab={openId === t.id ? openTab : 'overview'}
                onToggle={() => setOpen(openId === t.id ? null : t.id, 'overview')} onTab={(k) => setOpen(t.id, k)} onQuick={() => setSheet(t.id)} isFocus={pin === t.id} />
            ))}
          </section>
        );
      })}
      {sheetTask && <TaskQuickSheet t={sheetTask} ctx={ctx} actions={actions} openTask={(id) => setOpen(id, 'overview')} onClose={() => setSheet(null)} isFocus={pin === sheetTask.id} onFocus={() => setPin(sheetTask.id)} />}
    </>
  );
}

/* ------------------------------ BOARD ------------------------------ */
// Order inside a column: In progress first, then Up next, then Waiting; ties by priority score.
const STATUS_RANK = { in_progress: 0, next: 1, waiting: 2, done: 3 };
export const workOrder = (a, b) => ((STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9)) || byScore(a, b);
// Drag only with a mouse/trackpad. On phones dragging fights with scrolling, so cards get a Move button instead.
const finePointer = () => { try { return window.matchMedia('(pointer: fine)').matches; } catch { return true; } };

function BoardCard({ t, ctx, openTask, show, onMove }) {
  const boards = useBoardOpener();
  const { businesses, members } = ctx;
  const b = businesses.find((x) => x.id === t.business_id); const w = members.find((x) => x.id === t.assignee_id);
  const pr = PRIORITIES[t.priority] || PRIORITIES.P3; const d = dueInfo(t); const st = STATUSES.find((x) => x.id === t.status);
  const drag = finePointer();
  return (
    <div className={'bcard' + (t.status === 'in_progress' ? ' live' : '')} draggable={drag}
      onDragStart={drag ? (e) => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; } : undefined}>
      <button className="bcard-open" onClick={() => openTask(t.id)} aria-label={'Open ' + t.title}>
        {show === 'business'
          ? <span className="row" style={{ gap: 6, fontSize: 12, color: 'var(--text-2)' }}><span className="sq" style={{ background: b ? b.color : 'var(--line-3)' }} />{b ? b.name : 'No business'}</span>
          : <StatusChip status={t.status} />}
        <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>{t.title}</span>
        {t.next_step && t.status !== 'done' && <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4 }}>Next: {t.next_step}</span>}
        <span className="row" style={{ gap: 6, width: '100%', flexWrap: 'nowrap' }}><PrioChip p={t.priority} /><span className="duechip static" style={{ flex: 1, color: d.color }}><Icon name="cal" size={13} />{d.label}</span><Avatar member={w} size={22} /></span>
      </button>
      <button className="cardmove cardboard" onClick={() => boards.task(t.id)} aria-label={'Open board for ' + t.title} title="Open this task's board"><Icon name="layers" size={16} /></button>
      {onMove && <button className="cardmove" onClick={() => onMove(t)} aria-label={'Change priority, status or business: ' + t.title} title="Change priority, status, due or business"><Icon name="edit" size={16} /></button>}
    </div>);
}

function useEsc(onClose) { useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]); }

function Sheet({ title, onClose, children, labelId }) {
  useEsc(onClose);
  return (
    <div className="overlay sheetwrap" onMouseDown={onClose}>
      <div className="dialog sheet" role="dialog" aria-modal="true" aria-labelledby={labelId} onMouseDown={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><b id={labelId} style={{ fontSize: 16 }}>{title}</b><button className="btn sm ghost" onClick={onClose}>Close</button></div>
        {children}
      </div>
    </div>);
}

/* Board cards open the same quick sheet as Now and Tasks. */
function MoveSheet({ t, ctx, actions, openTask, onClose }) {
  const [pin, setPin] = useFocusPin(ctx.me);
  return <TaskQuickSheet t={t} ctx={ctx} actions={actions} openTask={openTask} onClose={onClose} isFocus={pin === t.id} onFocus={() => setPin(t.id)} />;
}

/* Manual order of businesses: tap arrows (works on phones), saved to the database so every device sees it. */
function ArrangeSheet({ ctx, actions, onClose }) {
  const list = [...ctx.businesses].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const move = (i, dir) => {
    const j = i + dir; if (j < 0 || j >= list.length) return;
    const next = [...list]; [next[i], next[j]] = [next[j], next[i]];
    next.forEach((b, k) => { if (b.position !== k) actions.updateBusiness(b.id, { position: k }); });
  };
  return (
    <Sheet title="Arrange businesses" onClose={onClose} labelId="ar-title">
      <span className="sub">This order is used when the board is set to “My order”. It syncs to all your devices.</span>
      <div className="sheetlist">
        {list.map((b, i) => (
          <div key={b.id} className="arrangerow">
            <span className="muted" style={{ width: 18, textAlign: 'right' }}>{i + 1}</span>
            <span className="sq" style={{ width: 10, height: 10, background: b.color }} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{b.name}</span>
            <button className="iconbtn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={'Move ' + b.name + ' up'}>↑</button>
            <button className="iconbtn" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={'Move ' + b.name + ' down'}>↓</button>
          </div>))}
      </div>
      <button className="btn lime" onClick={onClose}>Done</button>
    </Sheet>);
}

function useDrop(onDropId) {
  const [over, setOver] = useState(null);
  const bind = (key) => ({
    onDragOver: (e) => { e.preventDefault(); if (over !== key) setOver(key); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); },
    onDrop: (e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData('text/plain'); if (id) onDropId(id, key); }
  });
  return [over, bind];
}

/* Chips above the board: shows every column and jumps to it. Keeps the last business 1 tap away on a phone. */
function JumpBar({ cols, boardRef }) {
  const [active, setActive] = useState(cols[0] ? cols[0].key : null);
  useEffect(() => {
    const el = boardRef.current; if (!el) return;
    const onScroll = () => {
      const kids = [...el.querySelectorAll(':scope > .col')]; const x = el.scrollLeft + 24;
      let cur = kids[0]; kids.forEach((k) => { if (k.offsetLeft - el.offsetLeft <= x) cur = k; });
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 && kids.length) cur = kids[kids.length - 1];
      if (cur) setActive(cur.dataset.key);
    };
    onScroll(); el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [boardRef, cols.length]);
  const jump = (key) => {
    const el = boardRef.current; const col = el && el.querySelector(':scope > .col[data-key="' + key + '"]');
    if (col) el.scrollTo({ left: col.offsetLeft - el.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft || 0), behavior: 'smooth' });
    setActive(key);
  };
  return (
    <div className="jumpbar" role="tablist" aria-label="Jump to business">
      {cols.map((c) => (
        <button key={c.key} role="tab" aria-selected={active === c.key} className={'jump' + (active === c.key ? ' on' : '')} onClick={() => jump(c.key)}>
          <span className="sq" style={{ width: 8, height: 8, background: c.color }} />{c.name}<span className={'jcount' + (c.live ? ' live' : c.due ? ' due' : '')}>{c.items.length}</span>
        </button>))}
    </div>);
}

export function businessColumns(ctx, order) {
  const { tasks, businesses } = ctx;
  const open = tasks.filter((t) => t.status !== 'done').sort(workOrder);
  let cols = businesses.map((b) => {
    const items = open.filter((t) => t.business_id === b.id);
    return { key: b.id, name: b.name, color: b.color, position: b.position ?? 0, items,
      done: tasks.filter((t) => t.business_id === b.id && t.status === 'done').length,
      live: items.filter((t) => t.status === 'in_progress').length,
      due: items.filter((t) => { const n = dueInfo(t).n; return n !== null && n <= 0; }).length,
      top: items.reduce((m, t) => Math.max(m, score(t).value), -Infinity) };
  });
  const loose = open.filter((t) => !t.business_id || !businesses.some((b) => b.id === t.business_id));
  if (loose.length) cols.push({ key: '_none', name: 'No business', color: 'var(--line-3)', position: 9999, items: loose, done: 0, live: loose.filter((t) => t.status === 'in_progress').length, due: 0, top: loose.reduce((m, t) => Math.max(m, score(t).value), -Infinity) });
  if (order === 'mine') return { cols: cols.sort((a, b) => a.position - b.position), quiet: [] };
  // Smart: businesses with work in progress first, then by most urgent task, then by how much is open. Empty ones go to the end.
  const busy = cols.filter((c) => c.items.length).sort((a, b) => (Number(b.live > 0) - Number(a.live > 0)) || (b.top - a.top) || (b.items.length - a.items.length) || (a.position - b.position));
  return { cols: busy, quiet: cols.filter((c) => !c.items.length).sort((a, b) => a.position - b.position) };
}

/* One column per business. */
export function BusinessBoard({ ctx, actions, openTask, openNew, go, only, limit, order = 'smart' }) {
  const boards = useBoardOpener();
  const [moving, setMoving] = useState(null);
  const boardRef = useRef(null);
  const [over, bind] = useDrop((id, key) => { const t = ctx.tasks.find((x) => x.id === id); const bid = key === '_none' ? null : key; if (t && t.business_id !== bid) actions.updateTask(id, { business_id: bid }); });
  let { cols, quiet } = businessColumns(ctx, order);
  if (only && only !== 'all') { cols = [...cols, ...quiet].filter((c) => c.key === only); quiet = []; }
  if (!cols.length && !quiet.length) return <div className="empty">No businesses yet. {go && <button className="btn sm" onClick={() => go('settings')}>Add one</button>}</div>;
  const movingTask = moving && ctx.tasks.find((x) => x.id === moving.id);
  return (
    <>
      {cols.length > 1 && <JumpBar cols={cols} boardRef={boardRef} />}
      <div className="board" ref={boardRef}>
        {cols.length === 0 && <div className="empty" style={{ flex: '1 0 100%' }}>Nothing open in any business. Add a task with + below.</div>}
        {cols.map((c) => {
          const total = c.items.length + c.done; const shown = limit ? c.items.slice(0, limit) : c.items;
          return (
            <section key={c.key} data-key={c.key} className={'col' + (over === c.key ? ' drop' : '')} aria-label={c.name} {...bind(c.key)}>
              <div className="colhead" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                <span className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
                  <span className="sq" style={{ width: 10, height: 10, background: c.color }} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                  {c.key !== '_none' && <button className="colplus" title={'Open the ' + c.name + ' board'} aria-label={'Open the ' + c.name + ' board'} onClick={() => boards.business(c.key)}><Icon name="layers" size={15} /></button>}
                  {openNew && c.key !== '_none' && <button className="colplus" title={'New task in ' + c.name} aria-label={'New task in ' + c.name} onClick={() => openNew({ business_id: c.key })}>+</button>}
                </span>
                <span className="colmeta">
                  {c.live > 0 && <span style={{ color: 'var(--accent)' }}>{c.live} in progress</span>}
                  {c.due > 0 && <span style={{ color: 'var(--red)' }}>{c.due} due</span>}
                  <span>{c.items.length} open</span>
                  {c.done > 0 && <span>{c.done} done</span>}
                </span>
                {total > 0 && <span className="bar" style={{ height: 3 }}><span style={{ width: Math.round((c.done / total) * 100) + '%', background: c.color }} /></span>}
              </div>
              {c.items.length === 0 && <span className="colempty">{c.done ? 'All done here ✓' : 'No tasks yet'}</span>}
              {shown.map((t) => <BoardCard key={t.id} t={t} ctx={ctx} openTask={openTask} show="status" onMove={setMoving} />)}
              {limit && c.items.length > limit && <button className="btn sm ghost" onClick={() => go('board')}>+{c.items.length - limit} more</button>}
            </section>);
        })}
        {quiet.length > 0 && (
          <section className="col quiet" data-key="_quiet" aria-label="Businesses with nothing open">
            <div className="colhead"><span style={{ flex: 1 }}>Nothing open</span><span className="muted" style={{ fontWeight: 500 }}>{quiet.length}</span></div>
            {quiet.map((c) => (
              <div key={c.key} className="quietrow" {...bind(c.key)} style={over === c.key ? { borderColor: 'var(--lime-line)' } : undefined}>
                <span className="sq" style={{ width: 9, height: 9, background: c.color }} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                {c.done > 0 && <span className="muted" style={{ fontSize: 12 }}>{c.done} done</span>}
                <button className="colplus" aria-label={'Open the ' + c.name + ' board'} title={'Open the ' + c.name + ' board'} onClick={() => boards.business(c.key)}><Icon name="layers" size={15} /></button>
                {openNew && <button className="colplus" aria-label={'New task in ' + c.name} onClick={() => openNew({ business_id: c.key })}>+</button>}
              </div>))}
          </section>)}
      </div>
      {movingTask && <MoveSheet t={movingTask} ctx={ctx} actions={actions} openTask={openTask} onClose={() => setMoving(null)} />}
    </>
  );
}

/* Columns by status (Up next, In progress, Waiting, Done). */
function StatusBoard({ ctx, actions, biz, openTask }) {
  const [moving, setMoving] = useState(null);
  const scoped = ctx.tasks.filter((t) => biz === 'all' || t.business_id === biz).sort(byScore);
  const [over, bind] = useDrop((id, key) => actions.updateTask(id, { status: key }));
  const order = ['in_progress', 'next', 'waiting', 'done'];
  const movingTask = moving && ctx.tasks.find((x) => x.id === moving.id);
  return (
    <>
      <div className="board">
        {order.map((id) => STATUSES.find((s) => s.id === id)).filter(Boolean).map((s) => {
          const items = s.id === 'done' ? scoped.filter((t) => t.status === 'done').slice(0, 20) : scoped.filter((t) => t.status === s.id);
          return (
            <section key={s.id} data-key={s.id} className={'col' + (over === s.id ? ' drop' : '')} aria-label={s.label} {...bind(s.id)}>
              <div className="colhead"><span className="dot" style={{ background: s.color, width: 8, height: 8 }} /><span style={{ flex: 1 }}>{s.label}</span><span className="muted" style={{ fontWeight: 500 }}>{items.length}</span></div>
              {items.length === 0 && <span className="colempty">Nothing here</span>}
              {items.map((t) => <BoardCard key={t.id} t={t} ctx={ctx} openTask={openTask} show="business" onMove={setMoving} />)}
            </section>);
        })}
      </div>
      {movingTask && <MoveSheet t={movingTask} ctx={ctx} actions={actions} openTask={openTask} onClose={() => setMoving(null)} />}
    </>
  );
}

export function useBoardOrder() {
  const [order, setOrder] = useState(() => ls.get('empirehq:board-order', 'smart'));
  useEffect(() => { ls.set('empirehq:board-order', order); }, [order]);
  return [order, setOrder];
}

export function Board({ ctx, actions, biz, openTask, openNew, go }) {
  const [mode, setMode] = useState(() => ls.get('empirehq:board-mode', 'business'));
  const [order, setOrder] = useBoardOrder();
  const [arranging, setArranging] = useState(false);
  useEffect(() => { ls.set('empirehq:board-mode', mode); }, [mode]);
  return (
    <>
      <header className="boardhead">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <h1>Board</h1>
          <span className="sub">{mode === 'business'
            ? (order === 'smart' ? 'Businesses with work in progress come first, then the most urgent. In progress tasks sit at the top of each column.' : 'Your own business order. In progress tasks sit at the top of each column.')
            : 'Tasks by status. Tap the pencil on a card to change its status, priority or business (or drag it on a computer).'}</span>
        </div>
        <div className="boardctl">
          <div className="seg" role="group" aria-label="Board view">
            {[['business', 'By business'], ['status', 'By status']].map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}
          </div>
          {mode === 'business' && (
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <div className="seg" role="group" aria-label="Business order">
                {[['smart', 'Smart order'], ['mine', 'My order']].map(([k, l]) => <button key={k} className={order === k ? 'on' : ''} aria-pressed={order === k} onClick={() => setOrder(k)}>{l}</button>)}
              </div>
              {order === 'mine' && <button className="btn sm" onClick={() => setArranging(true)}>Arrange</button>}
            </div>)}
        </div>
      </header>
      {mode === 'business'
        ? <BusinessBoard ctx={ctx} actions={actions} openTask={openTask} openNew={openNew} go={go} only={biz} order={order} />
        : <StatusBoard ctx={ctx} actions={actions} biz={biz} openTask={openTask} />}
      {arranging && <ArrangeSheet ctx={ctx} actions={actions} onClose={() => setArranging(false)} />}
    </>
  );
}

/* ------------------------------ INBOX ------------------------------ */
export function useInbox(ctx) {
  const { tasks, updates, members, me } = ctx;
  return useMemo(() => {
    if (!me) return [];
    const items = [];
    const mention = new RegExp('@' + firstName(me).replace(/[^\w]/g, ''), 'i');
    const mineIds = new Set(tasks.filter((t) => t.assignee_id === me.id || t.requester_id === me.id || t.created_by === me.id).map((t) => t.id));
    updates.forEach((u) => {
      if (u.member_id === me.id) return;
      if (!mineIds.has(u.task_id) && !mention.test(u.body)) return;
      const t = tasks.find((x) => x.id === u.task_id); if (!t) return;
      items.push({ id: 'u' + u.id, at: u.created_at, who: members.find((m) => m.id === u.member_id), text: (mention.test(u.body) ? 'mentioned you: ' : 'posted: ') + u.body, task: t });
    });
    tasks.forEach((t) => {
      if (t.assignee_id === me.id && t.created_by && t.created_by !== me.id) items.push({ id: 'a' + t.id, at: t.created_at, who: members.find((m) => m.id === t.created_by), text: 'assigned you a task', task: t });
      if (t.status === 'done' && t.completed_at && t.requester_id === me.id && t.assignee_id && t.assignee_id !== me.id) items.push({ id: 'd' + t.id, at: t.completed_at, who: members.find((m) => m.id === t.assignee_id), text: 'finished it', task: t });
    });
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80);
  }, [tasks, updates, members, me]);
}

export function Inbox({ items, lastRead, markRead, openTask }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 780 }}>
      <header className="row" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><h1>Inbox</h1><span className="sub">Mentions, new assignments and finished work on your tasks</span></div>
        <button className="btn sm" onClick={markRead}>Mark all read</button>
      </header>
      {items.length === 0 ? <div className="empty">All quiet. When someone updates your tasks, it shows up here.</div> : (
        <div className="card" style={{ padding: 0, gap: 0 }}>
          {items.map((i) => { const unread = i.at > lastRead;
            return (
              <button key={i.id} className="listbtn" style={{ margin: 0, width: '100%', padding: '14px 16px', borderRadius: 0, borderBottom: '1px solid var(--card-2)' }} onClick={() => openTask(i.task.id, 'thread')}>
                <span className="dot" style={{ width: 8, height: 8, background: unread ? 'var(--red)' : 'transparent' }} />
                <Avatar member={i.who} size={32} />
                <span className="two"><span style={{ fontSize: 14, fontWeight: unread ? 600 : 400, whiteSpace: 'pre-wrap' }}><b>{i.who ? i.who.name : 'Someone'}</b> {i.text}</span><small>{i.task.title}</small></span>
                <span className="sub" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{ago(i.at)}</span>
              </button>);
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ SETTINGS ------------------------------ */
export function Settings({ ctx, actions, state }) {
  const { businesses, members, me, workspace } = ctx;
  const owner = me.role === 'owner';
  const [bizDraft, setBizDraft] = useState('');
  const [p, setP] = useState({ name: '', email: '' });
  const fileRef = useRef(null);

  const download = () => {
    const blob = new Blob([actions.exportJson()], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'empire-hq-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 820 }}>
      <h1>Settings</h1>
      <AccountCard state={state} actions={actions} me={me} />

      <section className="card">
        <h2>Workspace</h2>
        <label className="field">Name{owner ? <EditText className="input" value={workspace.name} onCommit={(v) => v.trim() && actions.renameWorkspace(v.trim())} /> : <span>{workspace.name}</span>}</label>
        <label className="field">Your name<EditText className="input" value={me.name} onCommit={(v) => v.trim() && actions.updateMember(me.id, { name: v.trim() })} /></label>
        <span className="sub">Mode: {isCloud ? 'Synced — signed in as ' + (state.session ? state.session.user.email : '') : 'This device only (data is saved in this browser). Connect Supabase to sync with your phone.'}</span>
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>Businesses</h2><span className="sub">{businesses.length} total</span></div>
        {businesses.map((b) => (
          <div key={b.id} className="setrow">
            <span className="sq" style={{ width: 12, height: 12, background: b.color }} />
            {owner ? <EditText className="input" value={b.name} ariaLabel="Business name" onCommit={(v) => v.trim() && actions.updateBusiness(b.id, { name: v.trim() })} /> : <span style={{ flex: 1 }}>{b.name}</span>}
            {owner && <div className="swatches">{COLORS.map((c) => <button key={c} aria-label={'Colour ' + c} className={'swatch' + (b.color === c ? ' on' : '')} style={{ background: c }} onClick={() => actions.updateBusiness(b.id, { color: c })} />)}</div>}
            {owner && <ConfirmButton label="Remove" confirmLabel="Tap again (tasks stay)" onConfirm={() => actions.deleteBusiness(b.id)} />}
          </div>
        ))}
        {owner && (
          <label className="row" style={{ flexWrap: 'nowrap' }}><span className="sr">New business</span>
            <input className="input" value={bizDraft} placeholder="Add a business…" onChange={(e) => setBizDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && bizDraft.trim()) { actions.addBusiness(bizDraft.trim()); setBizDraft(''); } }} />
            <button className="btn sm" onClick={() => { if (bizDraft.trim()) { actions.addBusiness(bizDraft.trim()); setBizDraft(''); } }}>Add</button>
          </label>
        )}
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2>People</h2><span className="sub">{members.length} total</span></div>
        {members.map((m) => (
          <div key={m.id} className="setrow">
            <Avatar member={m} size={28} />
            {owner || m.id === me.id ? <EditText className="input" value={m.name} ariaLabel="Name" onCommit={(v) => v.trim() && actions.updateMember(m.id, { name: v.trim() })} /> : <span style={{ flex: 1 }}>{m.name}</span>}
            <span className="sub" style={{ minWidth: 150, fontSize: 12 }}>{m.role === 'owner' ? 'Owner' : m.user_id ? 'Joined · ' + m.email : m.email ? 'Invited · ' + m.email : 'Not invited'}</span>
            {owner && <div className="swatches">{PERSON_COLORS.slice(0, 6).map((c) => <button key={c} aria-label={'Colour ' + c} className={'swatch' + (m.color === c ? ' on' : '')} style={{ background: c }} onClick={() => actions.updateMember(m.id, { color: c })} />)}</div>}
            {owner && m.id !== me.id && <ConfirmButton label="Remove" confirmLabel="Tap again to remove" onConfirm={() => actions.removeMember(m.id)} />}
          </div>
        ))}
        {owner && (
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input className="input" style={{ flex: '1 1 160px' }} aria-label="Name" placeholder="Name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
            <input className="input" style={{ flex: '2 1 220px' }} aria-label="Email" placeholder={isCloud ? 'Their email (they sign in with it)' : 'Email (optional)'} value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} />
            <button className="btn sm" onClick={() => { if (p.name.trim()) { actions.addMember({ name: p.name.trim(), email: p.email }); setP({ name: '', email: '' }); } }}>Add person</button>
          </div>
        )}
        {isCloud && owner && <span className="sub" style={{ fontSize: 12 }}>Send them the app link. When they sign in with that email, they join automatically and see all tasks here.</span>}
      </section>

      <section className="card">
        <h2>Claude</h2>
        <span className="sub" style={{ lineHeight: 1.6 }}>"Write with Claude" opens your own Claude account with the full task filled in, so there is no API cost. Agent mode — Claude doing a step for you and updating the task here — needs the HQ connector, which is the next phase.</span>
      </section>

      <section className="card">
        <h2>Backup</h2>
        <div className="row">
          <button className="btn sm" onClick={download}>Download backup (.json)</button>
          {!isCloud && <><button className="btn sm" onClick={() => fileRef.current && fileRef.current.click()}>Restore from backup</button>
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files[0]; if (!f) return; try { actions.importLocal(await f.text()); } catch (err) { window.console.error(err); } }} /></>}
        </div>
      </section>
    </div>
  );
}

function AccountCard({ state, actions, me }) {
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  if (!isCloud) {
    return (
      <section className="card">
        <h2>Account</h2>
        <span className="sub" style={{ lineHeight: 1.6 }}>Sync is off, so there's no login: this copy lives only in this browser. Once the database is connected, you'll sign in with email + password and see the same data on every device. Use "Download backup" below to move what you have.</span>
      </section>
    );
  }
  return (
    <section className="card">
      <h2>Account</h2>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><Avatar member={me} size={34} /><span className="two"><b>{me.name}</b><small>Signed in as {state.session ? state.session.user.email : ''}</small></span></span>
        <button className="btn sm danger" style={{ border: '1px solid var(--red-line)' }} onClick={actions.signOut}>Sign out</button>
      </div>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="input" type="password" autoComplete="new-password" aria-label="New password" placeholder="Set or change password (6+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn sm" disabled={pw.length < 6} onClick={async () => { const { error } = await actions.updatePassword(pw); setMsg(error ? error.message : 'Password saved.'); if (!error) setPw(''); }}>Save password</button>
      </div>
      {msg && <span className="sub" style={{ fontSize: 12 }}>{msg}</span>}
    </section>
  );
}

/* ------------------------------ COMMAND PALETTE ------------------------------ */
export function Palette({ ctx, actions, onClose, openTask, go, openNew }) {
  const boards = useBoardOpener();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const items = useMemo(() => {
    const list = [];
    const s = q.trim().toLowerCase();
    list.push({ key: 'new', label: s ? '+ New task: ' + q.trim() : '+ New task…', run: () => openNew({ title: q.trim() }) });
    ctx.tasks.filter((t) => !s || t.title.toLowerCase().includes(s) || (t.next_step || '').toLowerCase().includes(s)).sort(byScore).slice(0, 8)
      .forEach((t) => { const b = ctx.businesses.find((x) => x.id === t.business_id); list.push({ key: t.id, label: t.title, sub: b ? b.name : '', color: b ? b.color : 'var(--line-3)', done: t.status === 'done', run: () => openTask(t.id) }); });
    ctx.businesses.filter((b) => !s || ('board ' + b.name).toLowerCase().includes(s)).slice(0, s ? 6 : 0)
      .forEach((b) => list.push({ key: 'bb' + b.id, label: 'Open ' + b.name + ' board', color: b.color, run: () => boards.business(b.id) }));
    [['home', 'Go to Home'], ['tasks', 'Go to Tasks'], ['board', 'Go to Board'], ['inbox', 'Go to Inbox'], ['settings', 'Go to Settings'], ...(ctx.me.role === 'owner' ? [['gst', 'Go to GST manager']] : [])]
      .filter(([, l]) => !s || l.toLowerCase().includes(s)).forEach(([v, l]) => list.push({ key: 'go' + v, label: l, run: () => go(v) }));
    return list;
  }, [q, ctx, actions, openTask, go, openNew, boards]);
  const pick = (it) => { if (!it) return; it.run(); onClose(); };
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Search and quick add">
        <input autoFocus value={q} placeholder="Search tasks or jump to a page…" onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, items.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            if (e.key === 'Enter') pick(items[i]);
            if (e.key === 'Escape') onClose();
          }} />
        <div style={{ maxHeight: '50vh', overflowY: 'auto', padding: '6px 0' }}>
          {items.map((it, k) => (
            <button key={it.key} className={'item' + (k === i ? ' on' : '')} onMouseEnter={() => setI(k)} onClick={() => pick(it)}>
              {it.color ? <span className="sq" style={{ background: it.color }} /> : <span style={{ width: 8 }} />}
              <span style={{ flex: 1, textDecoration: it.done ? 'line-through' : 'none', color: it.done ? 'var(--faint)' : 'var(--text)' }}>{it.label}</span>
              {it.sub && <span className="sub" style={{ fontSize: 12 }}>{it.sub}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
