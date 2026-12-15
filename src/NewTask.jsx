import { useEffect, useRef, useState } from 'react';
import { PRIORITIES, addDays } from './logic.js';

// A plain form for adding a task: no shortcuts to learn. Every field explains itself.
export default function NewTaskDialog({ ctx, actions, initial = {}, onClose, onCreated }) {
  const { businesses, members, me } = ctx;
  const [f, setF] = useState({
    title: initial.title || '', business_id: initial.business_id || (businesses[0] ? businesses[0].id : ''),
    assignee_id: me.id, priority: 'P3', due_date: null, next_step: '', notes: ''
  });
  const [more, setMore] = useState(false);
  const titleRef = useRef(null);
  useEffect(() => { if (titleRef.current) titleRef.current.focus(); }, []);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const dueChips = [['Today', addDays(0)], ['Tomorrow', addDays(1)], ['In 3 days', addDays(3)], ['Next week', addDays(7)], ['No date', null]];

  const save = (again) => {
    if (!f.title.trim()) { if (titleRef.current) titleRef.current.focus(); return; }
    const id = actions.addTask({
      title: f.title.trim(), business_id: f.business_id || null, assignee_id: f.assignee_id || null, priority: f.priority,
      due_date: f.due_date, next_step: f.next_step.trim(), notes: f.notes.trim(), status: 'next'
    });
    if (again) { setF((x) => ({ ...x, title: '', next_step: '', notes: '' })); if (titleRef.current) titleRef.current.focus(); }
    else onCreated(id);
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="nt-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="nt-title" style={{ fontSize: 18 }}>New task</h2>
          <button className="btn sm ghost" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        <label className="field">What needs to be done?
          <input ref={titleRef} className="input big" value={f.title} placeholder="e.g. Send December ad report to Vipul"
            onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save(false)} />
        </label>

        <div className="props">
          <label className="field">Business
            <select className="select" value={f.business_id || ''} onChange={(e) => set({ business_id: e.target.value })}>
              <option value="">No business</option>
              {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select></label>
          <label className="field">Who will do it?
            <select className="select" value={f.assignee_id || ''} onChange={(e) => set({ assignee_id: e.target.value })}>
              <option value="">Nobody yet</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.id === me.id ? m.name + ' (me)' : m.name}</option>)}
            </select></label>
        </div>

        <div className="field">When is it due?
          <div className="row" style={{ marginTop: 2 }}>
            {dueChips.map(([l, d]) => <button key={l} type="button" className={'pill' + (f.due_date === d ? ' on' : '')} onClick={() => set({ due_date: d })}>{l}</button>)}
            <input className="input" type="date" aria-label="Pick a date" style={{ width: 160 }} value={f.due_date || ''} onChange={(e) => set({ due_date: e.target.value || null })} />
          </div>
        </div>

        <div className="field">How important?
          <div className="row" style={{ marginTop: 2 }}>
            {Object.entries(PRIORITIES).map(([k, p]) => (
              <button key={k} type="button" className="pill" onClick={() => set({ priority: k })}
                style={f.priority === k ? { borderColor: p.fg, background: p.bg, color: p.fg } : null}>{p.label.split(' · ')[1]}</button>
            ))}
          </div>
        </div>

        <label className="field" style={{ color: '#C6F432' }}>First step <span className="muted" style={{ fontWeight: 400 }}>(optional, but it's what shows on Home)</span>
          <input className="input" value={f.next_step} placeholder="The very first thing to do, e.g. Pull ROAS from Ads Manager"
            onChange={(e) => set({ next_step: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save(false)} />
        </label>

        {more
          ? <label className="field">Notes<textarea className="textarea" value={f.notes} placeholder="Context, links, anything worth remembering…" onChange={(e) => set({ notes: e.target.value })} /></label>
          : <button type="button" className="btn sm ghost" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => setMore(true)}>+ Add notes</button>}

        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button className="btn sm ghost" onClick={onClose}>Cancel</button>
          <button className="btn sm" onClick={() => save(true)}>Add and add another</button>
          <button className="btn sm lime" onClick={() => save(false)}>Add task</button>
        </div>
      </div>
    </div>
  );
}
