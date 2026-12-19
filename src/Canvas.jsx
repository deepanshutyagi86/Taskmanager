// Canvas boards: a free board for each task, each business, and any box you open.
// Boxes (notes, checklists, linked tasks, boards, charts, numbers, links, live stats) joined by arrows.
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Icon, { STATUS_ICON } from './Icon.jsx';
import { uid, STATUSES, dueInfo, prioWord } from './logic.js';
import { PrioChip, StatusChip } from './views.jsx';

const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } }
};

// ---------- box kinds ----------
export const KINDS = [
  { id: 'note', label: 'Note', icon: 'note', hint: 'Text, headings, bullets, to-dos' },
  { id: 'list', label: 'Checklist', icon: 'check', hint: 'Steps you can tick off' },
  { id: 'task', label: 'Task', icon: 'list', hint: 'Link a task, or make a new one' },
  { id: 'board', label: 'Board', icon: 'layers', hint: 'A box that opens its own board' },
  { id: 'chart', label: 'Chart', icon: 'chart', hint: 'Bar or line graph from your numbers' },
  { id: 'metric', label: 'Number', icon: 'target', hint: 'One number against a target' },
  { id: 'link', label: 'Link', icon: 'link', hint: 'A website, doc or profile' },
  { id: 'stats', label: 'Live stats', icon: 'live', hint: 'Updates itself from your tasks' }
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.id, k]));

// Soft fills with dark text: every pair clears 4.5:1.
export const TONES = [
  { id: 'white', bg: 'var(--card)', line: 'var(--line-2)', ink: 'var(--accent)' },
  { id: 'plum', bg: '#F1E8F4', line: '#C9AED4', ink: '#5B2A6E' },
  { id: 'blue', bg: '#E7EEFB', line: '#B5C6EE', ink: '#2A4F9E' },
  { id: 'green', bg: '#E6F2EA', line: '#B0D3BC', ink: '#2F6F4E' },
  { id: 'amber', bg: '#FBF1DE', line: '#E7CB97', ink: '#8A5700' },
  { id: 'red', bg: '#F9E9E6', line: '#E6B9B1', ink: '#B23C2C' }
];
const TONE = Object.fromEntries(TONES.map((t) => [t.id, t]));
const W = 260; // default box width

function newNode(kind, x, y, extra = {}) {
  const base = { id: uid(), kind, x: Math.round(x), y: Math.round(y), w: kind === 'chart' ? 300 : W, tone: kind === 'board' ? 'plum' : 'white', title: '' };
  if (kind === 'note') Object.assign(base, { title: 'Note', body: '' });
  if (kind === 'list') Object.assign(base, { title: 'Checklist', items: [] });
  if (kind === 'task') Object.assign(base, { title: '', taskId: null });
  if (kind === 'board') Object.assign(base, { title: 'New board', body: '', boardId: null });
  if (kind === 'chart') Object.assign(base, { title: 'Chart', chart: 'bar', rows: [{ id: uid(), label: 'Week 1', value: 10 }, { id: uid(), label: 'Week 2', value: 18 }, { id: uid(), label: 'Week 3', value: 26 }] });
  if (kind === 'metric') Object.assign(base, { title: 'Followers', value: 0, target: 1000, unit: '' });
  if (kind === 'link') Object.assign(base, { title: 'Link', url: '' });
  if (kind === 'stats') Object.assign(base, { title: 'Live progress' });
  return { ...base, ...extra };
}

// ---------- templates for an empty board ----------
function templates(scope, info) {
  const T = [];
  if (scope === 'business') {
    T.push({ id: 'picture', title: 'Bigger picture', hint: 'Goal in the middle, 4 channels around it (each opens its own board), live progress and a plan.', build: () => {
      const goal = newNode('note', 380, 40, { title: 'The big picture', tone: 'plum', w: 320, body: '# What ' + (info.name || 'this business') + ' is\nOne line on what we sell and to whom.\n\n# Goal this quarter\n- \n\n# How we win\n- ' });
      const ch = ['Instagram', 'YouTube', 'LinkedIn', 'Community'].map((n, i) => newNode('board', 40 + i * 300, 360, { title: n, body: 'Official ' + n + ' channel', tone: 'blue' }));
      const stats = newNode('stats', 40, 40, { title: 'Live progress' });
      const plan = newNode('list', 800, 40, { title: 'This week', items: [{ id: uid(), text: 'Pick one goal for the month', done: false }, { id: uid(), text: 'Assign an owner to each channel', done: false }] });
      return { nodes: [goal, ...ch, stats, plan], edges: ch.map((c) => ({ id: uid(), from: goal.id, to: c.id, label: '' })) };
    } });
  }
  if (scope === 'task') {
    T.push({ id: 'taskplan', title: 'Task plan', hint: 'The task, its steps as a checklist, ideas and the result you want, joined in order.', build: () => {
      const tk = newNode('task', 40, 60, { taskId: info.taskId, title: info.name });
      const steps = newNode('list', 360, 40, { title: 'Steps', items: (info.steps || []).map((s) => ({ id: uid(), text: s.text, done: Boolean(s.done) })) });
      const ideas = newNode('note', 360, 300, { title: 'Ideas and notes', body: '- ' });
      const result = newNode('note', 680, 40, { title: 'Done looks like', tone: 'green', body: 'What has to be true when this task is finished?' });
      const stats = newNode('stats', 40, 300, { title: 'Live progress' });
      return { nodes: [tk, steps, ideas, result, stats], edges: [{ id: uid(), from: tk.id, to: steps.id, label: '' }, { id: uid(), from: steps.id, to: result.id, label: '' }, { id: uid(), from: tk.id, to: ideas.id, label: '' }] };
    } });
  }
  T.push({ id: 'flow', title: 'Plan in 3 steps', hint: 'Goal, three ideas, then a checklist, joined by arrows.', build: () => {
    const goal = newNode('note', 40, 160, { title: 'Goal', tone: 'plum', body: '' });
    const ideas = [0, 1, 2].map((i) => newNode('note', 380, 20 + i * 170, { title: 'Idea ' + (i + 1), body: '' }));
    const todo = newNode('list', 720, 160, { title: 'Next actions', items: [] });
    return { nodes: [goal, ...ideas, todo], edges: [...ideas.map((d) => ({ id: uid(), from: goal.id, to: d.id, label: '' })), ...ideas.map((d) => ({ id: uid(), from: d.id, to: todo.id, label: '' }))] };
  } });
  T.push({ id: 'blank', title: 'Blank board', hint: 'Start with one note.', build: () => ({ nodes: [newNode('note', 80, 80, { title: info.name || 'Note', body: '' })], edges: [] }) });
  return T;
}

// ---------- small markdown: # heading, - bullet, [ ] to-do, **bold**, links ----------
function inline(text, key) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g;
  let last = 0; let m; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) out.push(<strong key={key + '-' + i++}>{tok.slice(2, -2)}</strong>);
    else out.push(<a key={key + '-' + i++} href={tok} target="_blank" rel="noopener noreferrer" onPointerDown={(e) => e.stopPropagation()}>{tok.replace(/^https?:\/\//, '').slice(0, 40)}</a>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
export function Markdown({ text, onToggle }) {
  const lines = (text || '').split('\n');
  const blocks = [];
  let list = null;
  const flush = () => { if (list) { blocks.push(<ul key={'u' + blocks.length}>{list}</ul>); list = null; } };
  lines.forEach((ln, i) => {
    const todo = ln.match(/^\s*\[( |x|X)\]\s?(.*)$/);
    if (todo) {
      flush();
      const done = todo[1] !== ' ';
      blocks.push(<label key={i} className={'mdtodo' + (done ? ' done' : '')} onPointerDown={(e) => e.stopPropagation()}>
        <input type="checkbox" checked={done} onChange={() => onToggle && onToggle(i)} disabled={!onToggle} /><span>{inline(todo[2], 't' + i)}</span></label>);
      return;
    }
    const b = ln.match(/^\s*[-*]\s+(.*)$/);
    if (b) { (list = list || []).push(<li key={i}>{inline(b[1], 'l' + i)}</li>); return; }
    flush();
    const h = ln.match(/^(#{1,3})\s+(.*)$/);
    if (h) blocks.push(<div key={i} className={'mdh mdh' + h[1].length}>{inline(h[2], 'h' + i)}</div>);
    else if (ln.trim()) blocks.push(<p key={i}>{inline(ln, 'p' + i)}</p>);
    else blocks.push(<div key={i} className="mdgap" />);
  });
  flush();
  return <div className="md">{blocks}</div>;
}
const toggleTodoLine = (text, i) => text.split('\n').map((ln, j) => (j !== i ? ln : ln.replace(/\[( |x|X)\]/, (m) => (m === '[ ]' ? '[x]' : '[ ]')))).join('\n');

// ---------- charts (plain SVG) ----------
export function Chart({ type = 'bar', rows = [], height = 150 }) {
  const data = rows.filter((r) => r.label !== undefined).map((r) => ({ ...r, value: Number(r.value) || 0 }));
  if (!data.length) return <div className="chartempty">Add numbers to see the chart.</div>;
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 280; const h = height; const padB = 22; const padT = 16; const ih = h - padB - padT;
  const step = w / data.length;
  const y = (v) => padT + ih - (v / max) * ih;
  return (
    <svg className="chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={(type === 'line' ? 'Line' : 'Bar') + ' chart: ' + data.map((d) => d.label + ' ' + d.value).join(', ')}>
      <line x1="0" x2={w} y1={padT + ih} y2={padT + ih} className="chartaxis" />
      {type === 'line' ? (
        <>
          <polyline fill="none" className="chartline" points={data.map((d, i) => `${i * step + step / 2},${y(d.value)}`).join(' ')} />
          {data.map((d, i) => <g key={d.id || i}><circle cx={i * step + step / 2} cy={y(d.value)} r="3.5" className="chartdot" />
            <text x={i * step + step / 2} y={y(d.value) - 7} textAnchor="middle" className="chartval">{d.value}</text></g>)}
        </>
      ) : data.map((d, i) => {
        const bw = Math.min(42, step * 0.62);
        return <g key={d.id || i}><rect x={i * step + (step - bw) / 2} y={y(d.value)} width={bw} height={padT + ih - y(d.value)} rx="3" className="chartbar" />
          <text x={i * step + step / 2} y={y(d.value) - 4} textAnchor="middle" className="chartval">{d.value}</text></g>;
      })}
      {data.map((d, i) => <text key={'l' + (d.id || i)} x={i * step + step / 2} y={h - 6} textAnchor="middle" className="chartlbl">{String(d.label).slice(0, 10)}</text>)}
    </svg>
  );
}

// ---------- live stats from real tasks ----------
function liveRows(board, ctx) {
  if (board.scope === 'task') {
    const t = ctx.tasks.find((x) => x.id === board.ref_id);
    const steps = (t && t.steps) || [];
    const done = steps.filter((s) => s.done).length;
    return { kind: 'steps', done, total: steps.length, t };
  }
  let tasks = ctx.tasks;
  if (board.scope === 'business') tasks = tasks.filter((t) => t.business_id === board.ref_id);
  else {
    // a box board: count tasks linked on this board
    const ids = new Set((board.nodes || []).filter((n) => n.kind === 'task' && n.taskId).map((n) => n.taskId));
    tasks = tasks.filter((t) => ids.has(t.id));
  }
  const rows = ['in_progress', 'next', 'waiting', 'done'].map((s) => ({ id: s, label: STATUSES.find((x) => x.id === s).label.replace(' on others', '').replace('In progress', 'Doing'), value: tasks.filter((t) => t.status === s).length }));
  return { kind: 'status', rows, total: tasks.length };
}

function Meter({ value, total }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  return <div className="cmeter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={pct + '% done'}><span style={{ width: pct + '%' }} /></div>;
}

// ---------- one box ----------
function BoxBody({ n, board, ctx, onPatch, onOpenTask, onOpenBoard, childBoards }) {
  const t = n.kind === 'task' ? ctx.tasks.find((x) => x.id === n.taskId) : null;
  switch (n.kind) {
    case 'note': return n.body ? <Markdown text={n.body} onToggle={(i) => onPatch({ body: toggleTodoLine(n.body, i) })} /> : <p className="cfaint">Empty note. Select it to write.</p>;
    case 'list': {
      const items = n.items || [];
      const done = items.filter((i) => i.done).length;
      return <>
        {items.length > 0 && <div className="cprog"><Meter value={done} total={items.length} /><span>{done}/{items.length}</span></div>}
        <ul className="clist">{items.map((it) => <li key={it.id}><label onPointerDown={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={Boolean(it.done)} onChange={() => onPatch({ items: items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)) })} />
          <span className={it.done ? 'done' : ''}>{it.text || 'Untitled'}</span></label></li>)}
        </ul>
        {!items.length && <p className="cfaint">No items yet. Select to add.</p>}
      </>;
    }
    case 'task': {
      if (!t) return <p className="cfaint">{n.taskId ? 'This task was deleted.' : 'No task linked. Select to pick one.'}</p>;
      const d = dueInfo(t);
      const steps = t.steps || [];
      return <>
        <div className="cchips"><StatusChip status={t.status} /><PrioChip p={t.priority} />{d && d.n !== null && <span className="duechip" style={{ color: d.color }}><Icon name="cal" size={13} />{d.label}</span>}</div>
        {t.next_step && <p className="cnext"><span>Next</span>{t.next_step}</p>}
        {steps.length > 0 && <div className="cprog"><Meter value={steps.filter((s) => s.done).length} total={steps.length} /><span>{steps.filter((s) => s.done).length}/{steps.length} steps</span></div>}
        <div className="cbtns"><button className="btn sm" onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpenTask(t.id, 'board')}><Icon name="layers" size={14} />Open its board</button>
          <button className="btn sm ghost" onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpenTask(t.id, 'details')}>Details</button></div>
      </>;
    }
    case 'board': {
      const child = childBoards[n.boardId];
      const count = child ? (child.nodes || []).length : 0;
      return <>
        {n.body && <p className="csub">{n.body}</p>}
        <div className="cboardfoot"><span>{count ? count + (count === 1 ? ' box inside' : ' boxes inside') : 'Empty inside'}</span>
          <button className="btn sm" onPointerDown={(e) => e.stopPropagation()} onClick={() => onOpenBoard(n)}>Open<Icon name="arrow" size={14} /></button></div>
      </>;
    }
    case 'chart': return <Chart type={n.chart} rows={n.rows} />;
    case 'metric': {
      const v = Number(n.value) || 0; const tg = Number(n.target) || 0;
      return <><div className="cmetric">{v.toLocaleString('en-IN')}<small>{n.unit}</small></div>
        {tg > 0 && <><Meter value={Math.min(v, tg)} total={tg} /><p className="cfaint">{Math.round((v / tg) * 100)}% of {tg.toLocaleString('en-IN')}{n.unit ? ' ' + n.unit : ''}</p></>}</>;
    }
    case 'link': {
      let host = '';
      try { host = n.url ? new URL(n.url).hostname.replace(/^www\./, '') : ''; } catch { host = ''; }
      return host ? <a className="clink" href={n.url} target="_blank" rel="noopener noreferrer" onPointerDown={(e) => e.stopPropagation()}><Icon name="link" size={14} />{host}</a> : <p className="cfaint">No link yet. Select to add one.</p>;
    }
    case 'stats': {
      const L = liveRows(board, ctx);
      if (L.kind === 'steps') return L.total ? <><div className="cmetric">{L.done}<small>/{L.total} steps</small></div><Meter value={L.done} total={L.total} /></> : <p className="cfaint">This task has no steps yet. Add steps to see progress.</p>;
      return L.total ? <><Chart rows={L.rows} height={130} /><p className="cfaint">{L.total} tasks · updates by itself</p></> : <p className="cfaint">No tasks here yet.</p>;
    }
    default: return null;
  }
}

// ---------- geometry ----------
function anchor(b, toward) {
  // point on b's border on the line from b's centre toward `toward`
  const cx = b.x + b.w / 2; const cy = b.y + b.h / 2;
  const dx = toward.x - cx; const dy = toward.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const sx = (b.w / 2) / Math.abs(dx || 1e-9); const sy = (b.h / 2) / Math.abs(dy || 1e-9);
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

// ---------- the board ----------
export default function Canvas({ board, ctx, actions, boards, crumbs, goBoard, openTaskBoard, openTaskDetails, onBack }) {
  const [nodes, setNodes] = useState(board.nodes || []);
  const [edges, setEdges] = useState(board.edges || []);
  const [title, setTitle] = useState(board.title || '');
  const [sel, setSel] = useState(null); // { type: 'node'|'edge', id }
  const [linking, setLinking] = useState(null); // node id waiting for a target (tap to connect)
  const [ghost, setGhost] = useState(null); // drag-to-connect preview { from, x, y }
  const [sizes, setSizes] = useState({});
  const [addOpen, setAddOpen] = useState(false);
  const [mode, setMode] = useState(() => ls.get('empirehq:canvas-mode', window.matchMedia && window.matchMedia('(max-width: 640px)').matches ? 'page' : 'canvas'));
  const [view, setView] = useState(() => ls.get('empirehq:view:' + board.id, { x: 40, y: 40, k: 1 }));
  const wrap = useRef(null);
  const dirty = useRef(false);
  const busy = useRef(false); // dragging or panning
  const lastSaved = useRef(board.updated_at);
  const saveTimer = useRef(null);
  const latest = useRef({ nodes, edges, title });
  latest.current = { nodes, edges, title };

  // ----- saving -----
  const flush = useCallback(() => {
    clearTimeout(saveTimer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const { nodes: n, edges: e, title: tt } = latest.current;
    actions.saveBoard(board.id, { nodes: n, edges: e, title: tt });
  }, [actions, board.id]);
  const touch = useCallback(() => { dirty.current = true; clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => { if (!busy.current) flush(); else touch(); }, 700); }, [flush]);
  useEffect(() => () => flush(), [flush]);
  useEffect(() => { const h = () => flush(); window.addEventListener('pagehide', h); return () => window.removeEventListener('pagehide', h); }, [flush]);

  // ----- someone else changed this board (other device / Claude): take it when we have nothing pending -----
  useEffect(() => {
    if (board.updated_at === lastSaved.current) return;
    lastSaved.current = board.updated_at;
    if (dirty.current || busy.current) return;
    setNodes(board.nodes || []); setEdges(board.edges || []); setTitle(board.title || '');
  }, [board]);

  useEffect(() => { ls.set('empirehq:view:' + board.id, view); }, [view, board.id]);
  useEffect(() => { ls.set('empirehq:canvas-mode', mode); }, [mode]);

  const patchNode = useCallback((id, patch) => { setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch } : n))); touch(); }, [touch]);
  const removeNode = useCallback((id) => {
    const n = latest.current.nodes.find((x) => x.id === id);
    setNodes((ns) => ns.filter((x) => x.id !== id)); setEdges((es) => es.filter((e) => e.from !== id && e.to !== id));
    if (n && n.kind === 'board' && n.boardId) actions.deleteBoard(n.boardId);
    setSel(null); touch();
  }, [actions, touch]);
  const addEdge = useCallback((from, to) => {
    if (!from || !to || from === to) return;
    if (latest.current.edges.some((e) => e.from === from && e.to === to)) return;
    setEdges((es) => [...es, { id: uid(), from, to, label: '' }]); touch();
  }, [touch]);

  // ----- measure box heights for arrows -----
  const ro = useRef(null);
  const nodeEls = useRef({});
  useEffect(() => {
    ro.current = new ResizeObserver((entries) => {
      setSizes((s) => {
        let changed = false; const next = { ...s };
        entries.forEach((en) => { const id = en.target.dataset.node; const h = en.target.offsetHeight; if (next[id] !== h) { next[id] = h; changed = true; } });
        return changed ? next : s;
      });
    });
    Object.values(nodeEls.current).forEach((el) => el && ro.current.observe(el));
    return () => ro.current.disconnect();
  }, []);
  const setNodeEl = (id) => (el) => {
    const old = nodeEls.current[id];
    if (old === el) return;
    if (old && ro.current) ro.current.unobserve(old);
    nodeEls.current[id] = el;
    if (el && ro.current) ro.current.observe(el);
  };
  const boxOf = (n) => ({ x: n.x, y: n.y, w: n.w || W, h: sizes[n.id] || 120 });

  // ----- view helpers -----
  const toWorld = (cx, cy) => { const r = wrap.current.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k }; };
  const zoomAt = (k, cx, cy) => setView((v) => {
    const nk = Math.min(2, Math.max(0.25, k));
    const r = wrap.current.getBoundingClientRect();
    const px = (cx ?? r.left + r.width / 2) - r.left; const py = (cy ?? r.top + r.height / 2) - r.top;
    return { k: nk, x: px - ((px - v.x) / v.k) * nk, y: py - ((py - v.y) / v.k) * nk };
  });
  const fit = useCallback(() => {
    const el = wrap.current; const ns = latest.current.nodes;
    if (!el || !ns.length) { setView({ x: 40, y: 40, k: 1 }); return; }
    const bx = ns.map((n) => ({ x: n.x, y: n.y, w: n.w || W, h: sizes[n.id] || 120 }));
    const minX = Math.min(...bx.map((b) => b.x)); const minY = Math.min(...bx.map((b) => b.y));
    const maxX = Math.max(...bx.map((b) => b.x + b.w)); const maxY = Math.max(...bx.map((b) => b.y + b.h));
    const r = el.getBoundingClientRect();
    const k = Math.min(1.2, Math.max(0.25, Math.min((r.width - 48) / (maxX - minX || 1), (r.height - 48) / (maxY - minY || 1))));
    setView({ k, x: (r.width - (maxX - minX) * k) / 2 - minX * k, y: (r.height - (maxY - minY) * k) / 2 - minY * k });
  }, [sizes]);
  const fitted = useRef(false);
  const hadView = useRef(ls.get('empirehq:view:' + board.id, null) != null);
  useEffect(() => {
    if (fitted.current || mode !== 'canvas' || !nodes.length) return;
    if (hadView.current) { fitted.current = true; return; }
    if (nodes.every((n) => sizes[n.id])) { fitted.current = true; fit(); }
  }, [sizes, nodes, mode, fit]);

  // ----- pointer: pan, pinch, drag boxes, drag to connect -----
  const ptrs = useRef(new Map());
  const gesture = useRef(null);
  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    const tgt = e.target;
    if (tgt.closest('input, textarea, select, button, a, label, .cnoDrag')) return;
    const edgeEl = tgt.closest('[data-edge]');
    if (edgeEl && ptrs.current.size === 0) { setSel({ type: 'edge', id: edgeEl.dataset.edge }); setLinking(null); return; }
    wrap.current.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      gesture.current = { type: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v: view };
      busy.current = true; return;
    }
    const handle = tgt.closest('[data-handle]');
    const nodeEl = tgt.closest('[data-node]');
    if (handle) {
      const p = toWorld(e.clientX, e.clientY);
      gesture.current = { type: 'link', from: handle.dataset.handle };
      setGhost({ from: handle.dataset.handle, x: p.x, y: p.y });
      return;
    }
    if (nodeEl) {
      const id = nodeEl.dataset.node;
      if (linking) { addEdge(linking, id); setLinking(null); setSel({ type: 'node', id }); gesture.current = null; return; }
      const n = latest.current.nodes.find((x) => x.id === id);
      gesture.current = { type: 'drag', id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y, moved: false };
      return;
    }
    gesture.current = { type: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
  }
  function onPointerMove(e) {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current; if (!g) return;
    if (g.type === 'pinch' && ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const nk = Math.min(2, Math.max(0.25, g.k * (d / g.d)));
      const r = wrap.current.getBoundingClientRect();
      const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const m0 = { x: g.mid.x - r.left, y: g.mid.y - r.top };
      setView({ k: nk, x: mid.x - ((m0.x - g.v.x) / g.v.k) * nk, y: mid.y - ((m0.y - g.v.y) / g.v.k) * nk });
      return;
    }
    if (g.type === 'pan') {
      const dx = e.clientX - g.sx; const dy = e.clientY - g.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) { g.moved = true; busy.current = true; }
      setView((v) => ({ ...v, x: g.vx + dx, y: g.vy + dy }));
    } else if (g.type === 'drag') {
      const dx = (e.clientX - g.sx) / view.k; const dy = (e.clientY - g.sy) / view.k;
      if (!g.moved && Math.abs(dx) + Math.abs(dy) < 4 / view.k) return;
      g.moved = true; busy.current = true;
      setNodes((ns) => ns.map((n) => (n.id === g.id ? { ...n, x: Math.round(g.ox + dx), y: Math.round(g.oy + dy) } : n)));
    } else if (g.type === 'link') {
      const p = toWorld(e.clientX, e.clientY); setGhost((gh) => gh && { ...gh, x: p.x, y: p.y });
    }
  }
  function onPointerUp(e) {
    ptrs.current.delete(e.pointerId);
    const g = gesture.current;
    if (g && g.type === 'pinch') { if (ptrs.current.size === 0) { gesture.current = null; busy.current = false; } return; }
    gesture.current = null;
    if (!g) return;
    if (g.type === 'drag') {
      if (g.moved) touch(); else setSel({ type: 'node', id: g.id });
    } else if (g.type === 'pan') {
      if (!g.moved) { setSel(null); setLinking(null); }
    } else if (g.type === 'link') {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const target = el && el.closest('[data-node]');
      if (target) addEdge(g.from, target.dataset.node);
      setGhost(null);
    }
    busy.current = false;
  }
  function onWheel(e) {
    if (mode !== 'canvas') return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoomAt(view.k * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
  }
  useEffect(() => {
    const el = wrap.current; if (!el) return undefined;
    const h = (e) => onWheel(e);
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  });

  // keyboard: Delete removes the selection, Escape clears it
  useEffect(() => {
    const h = (e) => {
      if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'Escape') { setSel(null); setLinking(null); setAddOpen(false); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        if (sel.type === 'node') removeNode(sel.id); else { setEdges((es) => es.filter((x) => x.id !== sel.id)); setSel(null); touch(); }
      }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [sel, removeNode, touch]);

  // ----- adding -----
  // First empty spot near (x, y), searching outward, so new boxes never land on top of others.
  function freeSpot(x, y, w, h) {
    const boxes = latest.current.nodes.map(boxOf);
    const clear = (px, py) => boxes.every((b) => px + w + 32 <= b.x || px >= b.x + b.w + 32 || py + h + 32 <= b.y || py >= b.y + b.h + 32);
    if (clear(x, y)) return { x, y };
    for (let ring = 1; ring < 30; ring++) {
      for (let i = -ring; i <= ring; i++) {
        for (const [dx, dy] of [[ring, i], [i, ring], [-ring, i], [i, -ring]]) {
          const px = x + dx * 150; const py = y + dy * 110;
          if (clear(px, py)) return { x: px, y: py };
        }
      }
    }
    return { x: x + 40, y: y + 40 };
  }
  function addKind(kind) {
    setAddOpen(false);
    const proto = newNode(kind, 0, 0);
    const w = proto.w; const h = kind === 'chart' ? 220 : 150;
    const from = sel && sel.type === 'node' ? latest.current.nodes.find((x) => x.id === sel.id) : null;
    let start;
    if (from) start = { x: from.x + (from.w || W) + 90, y: from.y };
    else if (wrap.current && mode === 'canvas') {
      const r = wrap.current.getBoundingClientRect();
      const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
      start = { x: c.x - w / 2, y: c.y - h / 2 };
    } else if (latest.current.nodes.length) {
      start = { x: Math.min(...latest.current.nodes.map((n) => n.x)), y: Math.max(...latest.current.nodes.map((n) => n.y + (sizes[n.id] || 120))) + 40 };
    } else start = { x: 80, y: 80 };
    const spot = freeSpot(Math.round(start.x), Math.round(start.y), w, h);
    const n = { ...proto, x: Math.round(spot.x), y: Math.round(spot.y) };
    setNodes((ns) => [...ns, n]);
    // With a box selected, the new box hangs off it with an arrow (mind-map style).
    if (from) setEdges((es) => [...es, { id: uid(), from: from.id, to: n.id, label: '' }]);
    setSel({ type: 'node', id: n.id }); touch();
    // keep the new box on screen
    if (wrap.current && mode === 'canvas') {
      const r = wrap.current.getBoundingClientRect();
      const sx = n.x * view.k + view.x; const sy = n.y * view.k + view.y;
      if (sx < 0 || sy < 0 || sx + w * view.k > r.width - 360 || sy + h * view.k > r.height) {
        setView((v) => ({ ...v, x: r.width / 2 - 180 - (n.x + w / 2) * v.k, y: r.height / 2 - (n.y + h / 2) * v.k }));
      }
    }
  }
  function applyTemplate(tp) {
    const r = tp.build();
    setNodes(r.nodes); setEdges(r.edges); touch();
    fitted.current = false; hadView.current = false;
  }

  // ----- opening -----
  const childBoards = useMemo(() => Object.fromEntries(boards.filter((b) => b.parent_id === board.id).map((b) => [b.id, b])), [boards, board.id]);
  const openBox = (n) => {
    let id = n.boardId;
    if (!id || !boards.some((b) => b.id === id)) {
      id = actions.addChildBoard(board.id, n.title);
      // save the link right now: we are about to leave this board
      const next = latest.current.nodes.map((x) => (x.id === n.id ? { ...x, boardId: id } : x));
      latest.current = { ...latest.current, nodes: next };
      setNodes(next); dirty.current = true;
    }
    flush(); goBoard(id);
  };
  const openTask = (taskId, where) => { flush(); if (where === 'board') openTaskBoard(taskId); else openTaskDetails(taskId); };

  // ----- header facts -----
  const task = board.scope === 'task' ? ctx.tasks.find((t) => t.id === board.ref_id) : null;
  const biz = board.scope === 'business' ? ctx.businesses.find((b) => b.id === board.ref_id) : task ? ctx.businesses.find((b) => b.id === task.business_id) : null;
  const heading = board.scope === 'task' ? (task ? task.title : 'Task') : board.scope === 'business' ? (biz ? biz.name : 'Business') : title || 'Board';
  const info = { name: heading, taskId: task && task.id, steps: task && task.steps };
  const selNode = sel && sel.type === 'node' ? nodes.find((n) => n.id === sel.id) : null;
  const selEdge = sel && sel.type === 'edge' ? edges.find((e) => e.id === sel.id) : null;
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const ordered = [...nodes].sort((a, b) => (Math.round(a.y / 80) - Math.round(b.y / 80)) || a.x - b.x);

  return (
    <div className="canvaspage">
      <div className="chead">
        <nav className="crumbs" aria-label="Board path">
          <button className="btn ghost small" onClick={() => { flush(); onBack(); }} aria-label="Back"><Icon name="back" size={16} />Back</button>
          {crumbs.map((c, i) => <span key={c.key} className="crumb">{i > 0 && <Icon name="chevron" size={14} />}
            {i < crumbs.length - 1 ? <button onClick={() => { flush(); c.go(); }}>{c.label}</button> : <span aria-current="page">{c.label}</span>}</span>)}
        </nav>
        <div className="ctitle">
          {board.scope === 'box'
            ? <input className="ctitlein" value={title} placeholder="Board name" aria-label="Board name" onChange={(e) => { setTitle(e.target.value); touch(); }} />
            : <h1>{heading}</h1>}
          {task && <div className="cchips"><StatusChip status={task.status} /><PrioChip p={task.priority} />
            <button className="btn sm ghost" onClick={() => openTask(task.id, 'details')}>Task details</button></div>}
          {board.scope === 'business' && biz && <p className="cfaint">The bigger picture for {biz.name}. Open any box with <Icon name="layers" size={13} style={{ display: 'inline', verticalAlign: '-2px' }} /> to go one level deeper.</p>}
        </div>
        <div className="ctools">
          <div className="seg" role="group" aria-label="View">
            <button className={mode === 'canvas' ? 'on' : ''} aria-pressed={mode === 'canvas'} onClick={() => setMode('canvas')}><Icon name="canvas" size={15} />Canvas</button>
            <button className={mode === 'page' ? 'on' : ''} aria-pressed={mode === 'page'} onClick={() => setMode('page')}><Icon name="note" size={15} />Page</button>
          </div>
          <div className="caddwrap">
            <button className="btn lime" aria-expanded={addOpen} onClick={() => setAddOpen((o) => !o)}><Icon name="plus" size={16} />Add box</button>
            {addOpen && <div className="caddmenu" role="menu">
              {selNode && <p className="caddnote">Adds next to <b>{nodeTitle(selNode, ctx)}</b>, with an arrow from it.</p>}
              {KINDS.map((k) => <button key={k.id} role="menuitem" onClick={() => addKind(k.id)}><Icon name={k.icon} size={18} /><span><b>{k.label}</b><small>{k.hint}</small></span></button>)}
            </div>}
          </div>
        </div>
      </div>

      <div className="cstage">
      {!nodes.length ? (
        <div className="cempty">
          <h2>Start this board</h2>
          <p className="cfaint">Pick a starting layout. You can move, rename or delete anything after.</p>
          <div className="ctpls">{templates(board.scope, info).map((tp) => <button key={tp.id} className="ctpl" onClick={() => applyTemplate(tp)}><b>{tp.title}</b><span>{tp.hint}</span></button>)}</div>
        </div>
      ) : mode === 'page' ? (
        <div className="cpage">
          {ordered.map((n) => {
            const outs = edges.filter((e) => e.from === n.id).map((e) => byId[e.to]).filter(Boolean);
            const tone = TONE[n.tone] || TONE.white;
            return <section key={n.id} className={'cpbox' + (sel && sel.id === n.id ? ' sel' : '')} style={{ borderLeftColor: tone.ink }}>
              <header><Icon name={(KIND[n.kind] || {}).icon} size={16} style={{ color: tone.ink }} /><h3>{nodeTitle(n, ctx)}</h3>
                <button className="btn sm ghost" onClick={() => setSel({ type: 'node', id: n.id })}><Icon name="edit" size={14} />Edit</button></header>
              <BoxBody n={n} board={{ ...board, nodes }} ctx={ctx} onPatch={(p) => patchNode(n.id, p)} onOpenTask={openTask} onOpenBoard={openBox} childBoards={childBoards} />
              {outs.length > 0 && <div className="cleads"><span>Leads to</span>{outs.map((o) => <button key={o.id} className="chip" onClick={() => document.getElementById('cp-' + o.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>{nodeTitle(o, ctx)}</button>)}</div>}
              <span id={'cp-' + n.id} />
            </section>;
          })}
        </div>
      ) : (
        <div ref={wrap} className={'cwrap' + (linking ? ' linking' : '')} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
          <div className="cworld" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
            <svg className="cedges" width="1" height="1" overflow="visible">
              <defs><marker id="carrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" className="carrowhead" /></marker></defs>
              {edges.map((e) => {
                const a = byId[e.from]; const b = byId[e.to]; if (!a || !b) return null;
                const A = boxOf(a); const B = boxOf(b);
                let p1 = anchor(A, centre(B)); let p2 = anchor(B, centre(A));
                // two boxes pointing at each other: draw the two arrows side by side, not on top of each other
                if (edges.some((o) => o.from === e.to && o.to === e.from)) {
                  const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
                  const ox = (-(p2.y - p1.y) / len) * 6; const oy = ((p2.x - p1.x) / len) * 6;
                  p1 = { x: p1.x + ox, y: p1.y + oy }; p2 = { x: p2.x + ox, y: p2.y + oy };
                }
                const on = sel && sel.id === e.id;
                const mx = (p1.x + p2.x) / 2; const my = (p1.y + p2.y) / 2;
                return <g key={e.id} data-edge={e.id} className={'cedge' + (on ? ' on' : '')}>
                  <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} className="chit" />
                  <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} className="cline" markerEnd="url(#carrow)" />
                  {e.label && <foreignObject x={mx - 70} y={my - 13} width="140" height="26"><div className="celabel"><span>{e.label}</span></div></foreignObject>}
                </g>;
              })}
              {ghost && byId[ghost.from] && (() => { const A = boxOf(byId[ghost.from]); const p = anchor(A, ghost); return <line x1={p.x} y1={p.y} x2={ghost.x} y2={ghost.y} className="cline ghost" markerEnd="url(#carrow)" />; })()}
            </svg>
            {nodes.map((n) => {
              const tone = TONE[n.tone] || TONE.white;
              const on = sel && sel.id === n.id;
              return <article key={n.id} ref={setNodeEl(n.id)} data-node={n.id} className={'cbox k-' + n.kind + (on ? ' sel' : '') + (linking === n.id ? ' linkfrom' : '')}
                style={{ left: n.x, top: n.y, width: n.w || W, background: tone.bg, borderColor: on ? 'var(--accent)' : tone.line }}
                onDoubleClick={() => { if (n.kind === 'board') openBox(n); else if (n.kind === 'task' && n.taskId) openTask(n.taskId, 'board'); }}>
                <header><Icon name={(KIND[n.kind] || {}).icon} size={15} style={{ color: tone.ink }} /><h3>{nodeTitle(n, ctx)}</h3>
                  {n.kind === 'board' && <Icon name="layers" size={15} style={{ color: tone.ink }} label="Opens a board" />}</header>
                <BoxBody n={n} board={{ ...board, nodes }} ctx={ctx} onPatch={(p) => patchNode(n.id, p)} onOpenTask={openTask} onOpenBoard={openBox} childBoards={childBoards} />
                <span className="chandle" data-handle={n.id} title="Drag to another box to draw an arrow" aria-hidden="true"><Icon name="arrow" size={12} stroke={2.25} /></span>
              </article>;
            })}
          </div>
          {linking && <div className="cbanner" role="status">Tap the box this arrow should point to <button className="btn sm" onClick={() => setLinking(null)}>Cancel</button></div>}
          <div className="czoom" role="group" aria-label="Zoom">
            <button onClick={() => zoomAt(view.k / 1.2)} aria-label="Zoom out"><Icon name="minus" size={16} /></button>
            <span>{Math.round(view.k * 100)}%</span>
            <button onClick={() => zoomAt(view.k * 1.2)} aria-label="Zoom in"><Icon name="plus" size={16} /></button>
            <button onClick={fit} aria-label="Fit everything on screen"><Icon name="fit" size={16} /></button>
          </div>
          <p className="chelp">Drag empty space to move around · {window.matchMedia && window.matchMedia('(pointer: fine)').matches ? 'scroll to pan, Ctrl + scroll to zoom · drag a box\'s arrow dot onto another box to connect' : 'pinch to zoom · select a box, then "Draw arrow"'}</p>
        </div>
      )}

      {selNode && <Inspector key={selNode.id} n={selNode} ctx={ctx} actions={actions} board={board} edges={edges} byId={byId}
        onPatch={(p) => patchNode(selNode.id, p)} onClose={() => setSel(null)} onDelete={() => removeNode(selNode.id)}
        onDuplicate={() => { const c = { ...JSON.parse(JSON.stringify(selNode)), id: uid(), x: selNode.x + 30, y: selNode.y + 30, boardId: null }; setNodes((ns) => [...ns, c]); setSel({ type: 'node', id: c.id }); touch(); }}
        onLink={() => { setMode('canvas'); setLinking(selNode.id); setSel(null); }}
        onRemoveEdge={(id) => { setEdges((es) => es.filter((x) => x.id !== id)); touch(); }}
        onOpenBoard={() => openBox(selNode)} onOpenTask={openTask} />}
      {selEdge && <EdgeInspector e={selEdge} byId={byId} ctx={ctx} onClose={() => setSel(null)}
        onPatch={(p) => { setEdges((es) => es.map((x) => (x.id === selEdge.id ? { ...x, ...p } : x))); touch(); }}
        onDelete={() => { setEdges((es) => es.filter((x) => x.id !== selEdge.id)); setSel(null); touch(); }} />}
      </div>
    </div>
  );
}

export function nodeTitle(n, ctx) {
  if (n.kind === 'task') { const t = ctx.tasks.find((x) => x.id === n.taskId); return t ? t.title : n.title || 'Task'; }
  return n.title || (KIND[n.kind] || {}).label || 'Box';
}

// ---------- editing panel ----------
function Inspector({ n, ctx, actions, board, edges, byId, onPatch, onClose, onDelete, onDuplicate, onLink, onRemoveEdge, onOpenBoard, onOpenTask }) {
  const [q, setQ] = useState('');
  const [newItem, setNewItem] = useState('');
  const [confirm, setConfirm] = useState(false);
  const conns = edges.filter((e) => e.from === n.id || e.to === n.id);
  const t = n.kind === 'task' ? ctx.tasks.find((x) => x.id === n.taskId) : null;
  const bizId = board.scope === 'business' ? board.ref_id : board.scope === 'task' ? (ctx.tasks.find((x) => x.id === board.ref_id) || {}).business_id : null;
  const found = q.trim() ? ctx.tasks.filter((x) => x.title.toLowerCase().includes(q.toLowerCase())).slice(0, 8)
    : ctx.tasks.filter((x) => x.status !== 'done' && (!bizId || x.business_id === bizId)).slice(0, 8);
  return (
    <aside className="cinspect" aria-label="Edit box">
      <header><Icon name={(KIND[n.kind] || {}).icon} size={18} /><b>{(KIND[n.kind] || {}).label}</b><button className="btn sm ghost" onClick={onClose}>Done</button></header>
      <div className="cibody">
        {n.kind !== 'task' && <label className="field"><span>Title</span><input value={n.title} onChange={(e) => onPatch({ title: e.target.value })} /></label>}

        {n.kind === 'note' && <label className="field"><span>Write</span>
          <textarea rows={9} value={n.body} placeholder={'# Heading\n- bullet\n[ ] to-do\n**bold**, links work too'} onChange={(e) => onPatch({ body: e.target.value })} /></label>}

        {n.kind === 'board' && <>
          <label className="field"><span>Short description</span><input value={n.body || ''} placeholder="e.g. Official Instagram" onChange={(e) => onPatch({ body: e.target.value })} /></label>
          <button className="btn lime" onClick={onOpenBoard}><Icon name="layers" size={16} />Open this board</button>
        </>}

        {n.kind === 'list' && <div className="field"><span>Items</span>
          <ul className="cilist">{(n.items || []).map((it, i) => <li key={it.id}>
            <input type="checkbox" checked={Boolean(it.done)} aria-label={'Done: ' + it.text} onChange={() => onPatch({ items: n.items.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)) })} />
            <input value={it.text} aria-label={'Item ' + (i + 1)} onChange={(e) => onPatch({ items: n.items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)) })} />
            <button className="iconbtn" aria-label={'Remove ' + (it.text || 'item')} onClick={() => onPatch({ items: n.items.filter((x) => x.id !== it.id) })}><Icon name="x" size={15} /></button></li>)}
          </ul>
          <form className="ciadd" onSubmit={(e) => { e.preventDefault(); if (!newItem.trim()) return; onPatch({ items: [...(n.items || []), { id: uid(), text: newItem.trim(), done: false }] }); setNewItem(''); }}>
            <input value={newItem} placeholder="Add an item and press Enter" aria-label="New item" onChange={(e) => setNewItem(e.target.value)} /><button className="btn sm">Add</button></form>
        </div>}

        {n.kind === 'task' && <div className="field"><span>Linked task</span>
          {t && <div className="cilinked"><b>{t.title}</b><div className="cchips"><StatusChip status={t.status} /><PrioChip p={t.priority} /></div>
            <div className="cbtns"><button className="btn sm" onClick={() => onOpenTask(t.id, 'board')}><Icon name="layers" size={14} />Open its board</button>
              <button className="btn sm ghost" onClick={() => onPatch({ taskId: null })}>Unlink</button></div></div>}
          <input value={q} placeholder="Search your tasks" aria-label="Search tasks" onChange={(e) => setQ(e.target.value)} />
          <ul className="cipick">{found.map((x) => <li key={x.id}><button className={x.id === n.taskId ? 'on' : ''} onClick={() => onPatch({ taskId: x.id, title: x.title })}>
            <Icon name={STATUS_ICON[x.status]} size={15} /><span>{x.title}</span><small>{prioWord(x.priority)}</small></button></li>)}
            {!found.length && <li className="cfaint">No match.</li>}</ul>
          {q.trim() && <button className="btn" onClick={() => { const id = actions.addTask({ title: q.trim(), business_id: bizId || null }); onPatch({ taskId: id, title: q.trim() }); setQ(''); }}><Icon name="plus" size={15} />Make new task "{q.trim().slice(0, 30)}"</button>}
        </div>}

        {n.kind === 'chart' && <div className="field"><span>Chart</span>
          <div className="seg" role="group" aria-label="Chart type">{[['bar', 'Bars'], ['line', 'Line']].map(([id, l]) => <button key={id} className={n.chart === id ? 'on' : ''} aria-pressed={n.chart === id} onClick={() => onPatch({ chart: id })}>{l}</button>)}</div>
          <ul className="cirows">{(n.rows || []).map((r, i) => <li key={r.id}>
            <input value={r.label} aria-label={'Label ' + (i + 1)} onChange={(e) => onPatch({ rows: n.rows.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)) })} />
            <input type="number" inputMode="decimal" value={r.value} aria-label={'Value ' + (i + 1)} onChange={(e) => onPatch({ rows: n.rows.map((x) => (x.id === r.id ? { ...x, value: e.target.value } : x)) })} />
            <button className="iconbtn" aria-label={'Remove ' + r.label} onClick={() => onPatch({ rows: n.rows.filter((x) => x.id !== r.id) })}><Icon name="x" size={15} /></button></li>)}</ul>
          <button className="btn sm" onClick={() => onPatch({ rows: [...(n.rows || []), { id: uid(), label: 'Week ' + ((n.rows || []).length + 1), value: 0 }] })}><Icon name="plus" size={14} />Add a number</button>
        </div>}

        {n.kind === 'metric' && <div className="cigrid">
          <label className="field"><span>Now</span><input type="number" inputMode="decimal" value={n.value} onChange={(e) => onPatch({ value: e.target.value })} /></label>
          <label className="field"><span>Target</span><input type="number" inputMode="decimal" value={n.target} onChange={(e) => onPatch({ target: e.target.value })} /></label>
          <label className="field"><span>Unit</span><input value={n.unit} placeholder="₹, %, leads" onChange={(e) => onPatch({ unit: e.target.value })} /></label>
        </div>}

        {n.kind === 'link' && <label className="field"><span>Address</span><input type="url" inputMode="url" value={n.url} placeholder="https://instagram.com/…" onChange={(e) => onPatch({ url: e.target.value.trim() })} /></label>}

        {n.kind === 'stats' && <p className="cfaint">{board.scope === 'task' ? 'Shows how many of this task\'s steps are done.' : board.scope === 'business' ? 'Counts this business\'s tasks by status.' : 'Counts the tasks linked on this board by status.'} It updates by itself.</p>}

        <div className="field"><span>Colour</span>
          <div className="citones">{TONES.map((tn) => <button key={tn.id} className={'citone' + ((n.tone || 'white') === tn.id ? ' on' : '')} style={{ background: tn.bg, borderColor: tn.line }} aria-label={tn.id} aria-pressed={(n.tone || 'white') === tn.id} onClick={() => onPatch({ tone: tn.id })} />)}</div></div>

        <div className="cigrid2"><label className="field"><span>Width</span>
          <select value={n.w || W} onChange={(e) => onPatch({ w: Number(e.target.value) })}>{[[200, 'Narrow'], [260, 'Normal'], [320, 'Wide'], [420, 'Extra wide']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label></div>

        <div className="field"><span>Arrows</span>
          {conns.length ? <ul className="ciconns">{conns.map((e) => { const out = e.from === n.id; const other = byId[out ? e.to : e.from]; return <li key={e.id}>
            <Icon name={out ? 'arrow' : 'back'} size={14} /><span>{out ? 'To' : 'From'} {other ? nodeTitle(other, ctx) : '?'}</span>
            <button className="iconbtn" aria-label="Remove arrow" onClick={() => onRemoveEdge(e.id)}><Icon name="x" size={15} /></button></li>; })}</ul> : <p className="cfaint">No arrows yet.</p>}
          <button className="btn sm" onClick={onLink}><Icon name="arrow" size={14} />Draw arrow to another box</button>
        </div>
      </div>
      <footer>
        <button className="btn sm ghost" onClick={onDuplicate}><Icon name="copy" size={14} />Duplicate</button>
        {confirm
          ? <span className="ciconfirm">{n.kind === 'board' ? 'Delete the box and everything inside it?' : 'Delete this box?'}<button className="btn sm danger" onClick={onDelete}>Delete</button><button className="btn sm ghost" onClick={() => setConfirm(false)}>Keep</button></span>
          : <button className="btn sm ghost dangertext" onClick={() => setConfirm(true)}><Icon name="trash" size={14} />Delete box</button>}
      </footer>
    </aside>
  );
}

function EdgeInspector({ e, byId, ctx, onPatch, onDelete, onClose }) {
  const a = byId[e.from]; const b = byId[e.to];
  return (
    <aside className="cinspect" aria-label="Edit arrow">
      <header><Icon name="arrow" size={18} /><b>Arrow</b><button className="btn sm ghost" onClick={onClose}>Done</button></header>
      <div className="cibody">
        <p><b>{a ? nodeTitle(a, ctx) : '?'}</b> → <b>{b ? nodeTitle(b, ctx) : '?'}</b></p>
        <label className="field"><span>Label (optional)</span><input value={e.label || ''} placeholder="e.g. feeds, then, owner" onChange={(ev) => onPatch({ label: ev.target.value })} /></label>
        <button className="btn sm" onClick={() => onPatch({ from: e.to, to: e.from })}><Icon name="move" size={14} />Flip direction</button>
      </div>
      <footer><button className="btn sm ghost dangertext" onClick={onDelete}><Icon name="trash" size={14} />Delete arrow</button></footer>
    </aside>
  );
}
