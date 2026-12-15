import { useCallback, useEffect, useState } from 'react';
import { useStore, isCloud } from './store.js';
import { Home, Tasks, Board, Inbox, Settings, Palette, useInbox, bizStats } from './views.jsx';
import { Avatar } from './TaskCard.jsx';
import GstView, { defaultProfile } from './GstView.jsx';
import { ls } from './logic.js';

const titleCase = (t) => t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const STARTER_BUSINESSES = ['Deepanshu Empire', 'Loud Cousin', 'Sanskriti The Antique', 'Bad Taste', 'Nymble', 'College / WIE'];

export default function App() {
  const { state, actions } = useStore();
  if (state.phase === 'loading') return <div className="center"><span className="sub">Loading…</span></div>;
  if (state.phase === 'error') return <div className="center"><div className="authcard"><h1>Something went wrong</h1><span className="sub">{state.error}</span><button className="btn" onClick={() => window.location.reload()}>Try again</button></div></div>;
  if (state.phase === 'signin') return <SignIn actions={actions} />;
  if (state.phase === 'onboarding') return <Onboarding actions={actions} state={state} />;
  return <Shell state={state} actions={actions} />;
}

function SignIn({ actions }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    setErr('');
    const { error } = await actions.signInEmail(email.trim());
    if (error) setErr(error.message); else setSent(true);
  };
  return (
    <div className="center">
      <div className="authcard">
        <div className="brand" style={{ padding: 0 }}><div className="logo">HQ</div><b style={{ fontSize: 18 }}>Empire HQ</b></div>
        <h1 className="hero-title">Every business.<br />Every person.<br /><span style={{ color: '#C6F432' }}>One next move.</span></h1>
        <p className="sub" style={{ fontSize: 15, lineHeight: 1.6, margin: 0 }}>Sign in to see your tasks on any device.</p>
        <button className="btn" style={{ justifyContent: 'center' }} onClick={actions.signInGoogle}>Continue with Google</button>
        {sent ? <div className="card"><b>Check your email</b><span className="sub">We sent a sign-in link to {email}. Open it on this device.</span></div> : (
          <>
            <label className="field">Or get a sign-in link by email<input className="input" style={{ height: 44, fontSize: 15 }} type="email" value={email} placeholder="you@email.com" onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && email && send()} /></label>
            <button className="btn lime" style={{ justifyContent: 'center' }} disabled={!email.includes('@')} onClick={send}>Email me a link</button>
          </>
        )}
        {err && <span style={{ color: '#FF8A8A' }}>{err}</span>}
      </div>
    </div>
  );
}

function Onboarding({ actions, state }) {
  const [name, setName] = useState('Empire HQ');
  const [me, setMe] = useState('');
  const [list, setList] = useState(STARTER_BUSINESSES);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const add = () => { if (draft.trim() && !list.includes(draft.trim())) setList([...list, draft.trim()]); setDraft(''); };
  return (
    <div className="center">
      <div className="authcard" style={{ maxWidth: 560 }}>
        <div className="brand" style={{ padding: 0 }}><div className="logo">HQ</div><b style={{ fontSize: 18 }}>Set up your HQ</b></div>
        <span className="sub">{isCloud ? 'Signed in as ' + (state.session ? state.session.user.email : '') + '. ' : 'This device only for now — your data stays in this browser. '}You can change all of this later in Settings.</span>
        <label className="field">Workspace name<input className="input" style={{ height: 44 }} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Your name<input className="input" style={{ height: 44 }} value={me} placeholder="e.g. Deepanshu Tyagi" onChange={(e) => setMe(e.target.value)} /></label>
        <div className="field">Your businesses (remove any you don't want)
          <div className="row" style={{ marginTop: 4 }}>
            {list.map((b) => <span key={b} className="chip">{b}<button aria-label={'Remove ' + b} onClick={() => setList(list.filter((x) => x !== b))} style={{ background: 'none', border: 0, color: '#9BA1AD', cursor: 'pointer', padding: 0 }}>✕</button></span>)}
          </div>
          <div className="row" style={{ flexWrap: 'nowrap', marginTop: 6 }}>
            <input className="input" value={draft} placeholder="Add a business…" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <button className="btn sm" onClick={add}>Add</button>
          </div>
        </div>
        <button className="btn lime" style={{ justifyContent: 'center', height: 46 }} disabled={busy || !me.trim()} onClick={async () => { setBusy(true); await actions.createWorkspace({ name: name.trim(), myName: me.trim(), businessNames: list }); setBusy(false); }}>
          {busy ? 'Creating…' : 'Create my HQ'}
        </button>
        {state.notice && <span style={{ color: '#FF8A8A' }}>{state.notice}</span>}
      </div>
    </div>
  );
}

function Shell({ state, actions }) {
  const ctx = { tasks: state.tasks, businesses: state.businesses, members: state.members, updates: state.updates, me: state.me, workspace: state.workspace };
  const [view, setView] = useState('home');
  const [biz, setBiz] = useState('all');
  const [openId, setOpenId] = useState(null);
  const [openTab, setOpenTab] = useState('overview');
  const [palette, setPalette] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const readKey = 'empirehq:lastRead:' + (state.me ? state.me.id : '');
  const [lastRead, setLastRead] = useState(() => ls.get(readKey, '1970'));
  const inbox = useInbox(ctx);
  const unread = inbox.filter((i) => i.at > lastRead).length;

  const go = useCallback((v, opts = {}) => {
    setView(v);
    if (opts.biz) setBiz(opts.biz); else if (v !== 'tasks' && v !== 'board') setBiz('all');
    if (opts.focus) setFocusSignal((n) => n + 1);
    const m = document.querySelector('.main'); if (m) m.scrollTo(0, 0);
  }, []);
  const openTask = useCallback((id, tab = 'overview') => { setView('tasks'); setBiz('all'); setOpenId(id); setOpenTab(tab); }, []);
  const setOpen = (id, tab) => { setOpenId(id); setOpenTab(tab || 'overview'); };
  const addGstTask = (c) => {
    const prof = { ...defaultProfile(ctx), ...(state.gstProfile || {}) };
    const biz = state.businesses.find((b) => /empire/i.test(b.name) && prof.business_ids.includes(b.id)) || state.businesses.find((b) => prof.business_ids.includes(b.id));
    actions.addTask({ title: c.label, business_id: biz ? biz.id : null, priority: c.optional ? 'P3' : 'P1', due_date: c.due, next_step: c.what, status: 'next' });
  };
  const markRead = () => { const t = new Date().toISOString(); ls.set(readKey, t); setLastRead(t); };

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (openId) { const el = document.querySelector('.tcard.open'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, [openId, view]);

  const openCount = state.tasks.filter((t) => t.status !== 'done').length;
  const NAV = [['home', '⌂', 'Home', ''], ['tasks', '☰', 'Tasks', openCount || ''], ['board', '▦', 'Board', ''], ['inbox', '◉', 'Inbox', unread || '']];

  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand"><div className="logo">HQ</div><div><b>{state.workspace.name}</b><small>{state.businesses.length} businesses · {state.members.length} {state.members.length === 1 ? 'person' : 'people'}</small></div></div>
        <button className="search" onClick={() => setPalette(true)}><span className="plus">+</span><span style={{ flex: 1 }}>New task or search</span><span className="kbd">Ctrl K</span></button>
        <div className="navlist">
          {NAV.map(([id, ic, label, badge]) => (
            <button key={id} className={'nav' + (view === id ? ' on' : '')} onClick={() => go(id)}>
              <span className="ic">{ic}</span><span className="grow">{label}</span>{badge !== '' && <span className={'badge' + (id === 'inbox' ? ' hot' : '')}>{badge}</span>}
            </button>
          ))}
        </div>
        {state.me.role === 'owner' && (
          <div className="navlist">
            <div className="label"><span>Money</span></div>
            <button className={'nav' + (view === 'gst' ? ' on' : '')} onClick={() => go('gst')}>
              <span className="ic">₹</span><span className="grow">{(state.gstProfile && state.gstProfile.trade_name) ? titleCase(state.gstProfile.trade_name) + ' · GST' : 'GST manager'}</span>
            </button>
          </div>
        )}
        <div className="navlist">
          <div className="label"><span>Businesses</span><button onClick={() => go('settings')}>Edit</button></div>
          {state.businesses.map((b) => { const s = bizStats(b, state.tasks);
            return (
              <button key={b.id} className={'biznav' + (biz === b.id && view === 'tasks' ? ' on' : '')} onClick={() => go('tasks', { biz: b.id })}>
                <span className="row" style={{ flexWrap: 'nowrap' }}><span className="sq" style={{ background: b.color }} /><span style={{ flex: 1 }}>{b.name}</span><span style={{ fontSize: 12, color: s.urgent ? '#FF8A8A' : '#8A8F98' }}>{s.open || ''}</span></span>
                <span className="bar"><span style={{ width: s.pct + '%', background: b.color }} /></span>
              </button>);
          })}
        </div>
        <div className="sidefoot">
          <div className="dotline"><span className="dot" style={{ background: isCloud ? '#4ADE80' : '#FFC069' }} />{isCloud ? 'Synced · all your devices' : 'This device only'}</div>
          <button className="nav" style={{ padding: 0, height: 'auto' }} onClick={() => go('settings')}>
            <span className="row" style={{ flexWrap: 'nowrap', gap: 10 }}><Avatar member={state.me} size={30} /><span className="two"><b style={{ fontSize: 13 }}>{state.me.name}</b><small>{state.me.role === 'owner' ? 'Owner' : 'Member'} · Settings</small></span></span>
          </button>
        </div>
      </nav>

      <main className="main">
        <div className="wrap">
          {view === 'home' && <Home ctx={ctx} actions={actions} go={go} openTask={openTask} />}
          {view === 'tasks' && <Tasks ctx={ctx} actions={actions} biz={biz} setBiz={setBiz} openId={openId} openTab={openTab} setOpen={setOpen} focusSignal={focusSignal} />}
          {view === 'board' && <Board ctx={ctx} actions={actions} biz={biz} openTask={openTask} />}
          {view === 'inbox' && <Inbox items={inbox} lastRead={lastRead} markRead={markRead} openTask={openTask} />}
          {view === 'settings' && <Settings ctx={ctx} actions={actions} state={state} />}
          {view === 'gst' && state.me.role === 'owner' && <GstView ctx={ctx} actions={actions} state={state} addTask={addGstTask} />}
        </div>
      </main>

      <nav className="tabbar" aria-label="Main">
        {[['home', '⌂', 'Home'], ['tasks', '☰', 'Tasks']].map(([id, ic, l]) => <button key={id} className={view === id ? 'on' : ''} onClick={() => go(id)}><span className="ic">{ic}</span>{l}</button>)}
        <button className="fab" aria-label="New task or search" onClick={() => setPalette(true)}><span className="ic">+</span></button>
        <button className={view === 'inbox' ? 'on' : ''} onClick={() => go('inbox')}><span className="ic">◉</span>Inbox{unread ? <span className="badge hot" style={{ position: 'absolute', top: 2, right: '22%' }}>{unread}</span> : null}</button>
        <button className={view === 'board' ? 'on' : ''} onClick={() => go('board')}><span className="ic">▦</span>Board</button>
      </nav>

      {palette && <Palette ctx={ctx} actions={actions} onClose={() => setPalette(false)} openTask={openTask} go={go} />}
      {state.notice && <div className="notice">{state.notice}<button className="btn sm ghost" onClick={actions.clearNotice}>✕</button></div>}
    </div>
  );
}
