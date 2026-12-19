import Icon from './Icon.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore, isCloud } from './store.js';
import { Home, Tasks, Board, Inbox, Settings, Palette, useInbox, bizStats } from './views.jsx';
import Canvas from './Canvas.jsx';
import { BoardOpener } from './boardctx.js';
import { Avatar } from './TaskCard.jsx';
import GstView, { defaultProfile } from './GstView.jsx';
import NewTaskDialog from './NewTask.jsx';
import { ls } from './logic.js';

const titleCase = (t) => t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const STARTER_BUSINESSES = ['Deepanshu Empire', 'Loud Cousin', 'Sanskriti The Antique', 'Bad Taste', 'Nymble', 'College / WIE'];

export default function App() {
  const { state, actions } = useStore();
  if (state.phase === 'loading') return <div className="center"><span className="sub">Loading…</span></div>;
  if (state.phase === 'error') return <div className="center"><div className="authcard"><h1>Something went wrong</h1><span className="sub">{state.error}</span><button className="btn" onClick={() => window.location.reload()}>Try again</button></div></div>;
  if (state.phase === 'signin') return <SignIn actions={actions} />;
  if (state.phase === 'reset') return <ResetPassword actions={actions} />;
  if (state.phase === 'onboarding') return <Onboarding actions={actions} state={state} />;
  return <Shell state={state} actions={actions} />;
}

function SignIn({ actions }) {
  const [mode, setMode] = useState('signin'); // signin | signup | forgot
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const friendly = (m) => /invalid login/i.test(m) ? 'Wrong email or password. If you joined with a sign-in link before, use "Forgot password" to set one.'
    : /not confirmed/i.test(m) ? 'Please confirm your email first: open the link we sent you, then sign in.'
    : /already registered/i.test(m) ? 'This email already has an account. Sign in instead.'
    : /provider is not enabled/i.test(m) ? 'Google sign-in isn\'t switched on yet. Use email and password.' : m;
  const run = async (fn, okMsg) => {
    setErr(''); setInfo(''); setBusy(true);
    const { data, error } = await fn();
    setBusy(false);
    if (error) setErr(friendly(error.message));
    else if (okMsg && !(data && data.session)) setInfo(okMsg);
  };
  const valid = email.includes('@') && (mode === 'forgot' || pw.length >= 6);
  const submit = () => {
    if (!valid) return;
    if (mode === 'signin') run(() => actions.signInPassword(email.trim(), pw));
    if (mode === 'signup') run(() => actions.signUpPassword(email.trim(), pw), `Almost done: we sent a confirmation link to ${email.trim()}. Open it, and you'll land in the app signed in.`);
    if (mode === 'forgot') run(() => actions.resetPassword(email.trim()), `If ${email.trim()} has an account, a reset link is on its way. Open it on this device.`);
  };
  return (
    <div className="center">
      <div className="authcard">
        <div className="brand" style={{ padding: 0 }}><div className="logo">HQ</div><b style={{ fontSize: 18 }}>Empire HQ</b></div>
        <h1 className="hero-title" style={{ fontSize: 34 }}>Every business.<br />Every person.<br /><span style={{ color: 'var(--accent)' }}>One next move.</span></h1>
        {mode !== 'forgot' && (
          <div className="authtabs" role="tablist">
            <button role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'on' : ''} onClick={() => { setMode('signin'); setErr(''); setInfo(''); }}>Sign in</button>
            <button role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setErr(''); setInfo(''); }}>Create account</button>
          </div>
        )}
        {mode === 'forgot' && <div><b style={{ fontSize: 18 }}>Reset your password</b><p className="sub" style={{ margin: '6px 0 0' }}>We'll email you a link to set a new one.</p></div>}
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label className="field">Email<input className="input big" type="email" autoComplete="email" value={email} placeholder="you@email.com" onChange={(e) => setEmail(e.target.value)} /></label>
          {mode !== 'forgot' && (
            <label className="field">{mode === 'signup' ? 'Choose a password (6+ characters)' : 'Password'}
              <input className="input big" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} />
            </label>
          )}
          <button type="submit" className="btn lime" style={{ justifyContent: 'center', height: 46 }} disabled={!valid || busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
          </button>
        </form>
        {err && <span style={{ color: 'var(--red)', lineHeight: 1.5 }}>{err}</span>}
        {info && <div className="card" style={{ gap: 4 }}><b>Check your email</b><span className="sub" style={{ lineHeight: 1.5 }}>{info}</span></div>}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          {mode === 'signin' && <button className="linkbtn" onClick={() => { setMode('forgot'); setErr(''); setInfo(''); }}>Forgot password?</button>}
          {mode === 'forgot' && <button className="linkbtn" onClick={() => { setMode('signin'); setErr(''); setInfo(''); }}>← Back to sign in</button>}
          {mode !== 'forgot' && email.includes('@') && <button className="linkbtn" style={{ color: 'var(--muted)' }} onClick={() => run(() => actions.signInEmail(email.trim()), `We sent a one-time sign-in link to ${email.trim()}.`)}>Email me a sign-in link instead</button>}
        </div>
        <div className="divider">or</div>
        <button className="btn" style={{ justifyContent: 'center' }} onClick={() => run(() => actions.signInGoogle())}>Continue with Google</button>
        <span className="sub" style={{ fontSize: 12, lineHeight: 1.5 }}>Use the same email on your phone and laptop and you'll see the same tasks everywhere. Joining someone's team? Use the email they added you with.</span>
      </div>
    </div>
  );
}

function ResetPassword({ actions }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = pw.length >= 6 && pw === pw2;
  return (
    <div className="center">
      <form className="authcard" onSubmit={async (e) => { e.preventDefault(); if (!ok) return; setBusy(true); const { error } = await actions.updatePassword(pw); setBusy(false); if (error) setErr(error.message); }}>
        <div className="brand" style={{ padding: 0 }}><div className="logo">HQ</div><b style={{ fontSize: 18 }}>Set a new password</b></div>
        <label className="field">New password (6+ characters)<input className="input big" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <label className="field">Type it again<input className="input big" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
        {pw2 && pw !== pw2 && <span style={{ color: 'var(--warn)' }}>The two passwords don't match yet.</span>}
        <button type="submit" className="btn lime" style={{ justifyContent: 'center', height: 46 }} disabled={!ok || busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
        {err && <span style={{ color: 'var(--red)' }}>{err}</span>}
      </form>
    </div>
  );
}

function Onboarding({ actions, state }) {
  const [name, setName] = useState('Empire HQ');
  const [me, setMe] = useState('');
  const [list, setList] = useState(STARTER_BUSINESSES);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const local = actions.localSummary ? actions.localSummary() : null;
  const [bring, setBring] = useState(true);
  const add = () => { if (draft.trim() && !list.includes(draft.trim())) setList([...list, draft.trim()]); setDraft(''); };
  return (
    <div className="center">
      <div className="authcard" style={{ maxWidth: 560 }}>
        <div className="brand" style={{ padding: 0 }}><div className="logo">HQ</div><b style={{ fontSize: 18 }}>Set up your HQ</b></div>
        <span className="sub" style={{ lineHeight: 1.6 }}>{isCloud ? 'Signed in as ' + (state.session ? state.session.user.email : '') + '. ' : ''}This creates your own workspace. You can change everything later in Settings.</span>
        {isCloud && <span className="sub" style={{ fontSize: 13, lineHeight: 1.6 }}>Joining someone else's team instead? Don't create one: ask them to add <b style={{ color: 'var(--text)' }}>{state.session ? state.session.user.email : 'your email'}</b> in their Settings → People, then <button className="linkbtn" onClick={actions.signOut}>sign out</button> and sign in again.</span>}
        {!isCloud && <SyncOff />}
        <label className="field">Workspace name<input className="input" style={{ height: 44 }} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Your name<input className="input" style={{ height: 44 }} value={me} placeholder="e.g. Deepanshu Tyagi" onChange={(e) => setMe(e.target.value)} /></label>
        <div className="field">Your businesses (remove any you don't want)
          <div className="row" style={{ marginTop: 4 }}>
            {list.map((b) => <span key={b} className="chip">{b}<button aria-label={'Remove ' + b} onClick={() => setList(list.filter((x) => x !== b))} style={{ background: 'none', border: 0, color: 'var(--muted)', cursor: 'pointer', padding: 0 }}>✕</button></span>)}
          </div>
          <div className="row" style={{ flexWrap: 'nowrap', marginTop: 6 }}>
            <input className="input" value={draft} placeholder="Add a business…" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
            <button className="btn sm" onClick={add}>Add</button>
          </div>
        </div>
        {local && (
          <label className="row" style={{ gap: 10, flexWrap: 'nowrap', alignItems: 'flex-start', cursor: 'pointer', padding: 12, borderRadius: 12, border: '1px solid var(--accent-line)', background: 'var(--accent-soft)' }}>
            <input type="checkbox" checked={bring} onChange={(e) => setBring(e.target.checked)} style={{ accentColor: 'var(--accent)', marginTop: 3 }} />
            <span style={{ fontSize: 14, lineHeight: 1.5 }}><b>Bring over what you made before sync was on</b><br /><span className="sub">{local.tasks} tasks, {local.businesses} businesses{local.gst ? ', ' + local.gst + ' GST entries' : ''} from this browser. (Bill files attached in this browser need re-attaching.)</span></span>
          </label>
        )}
        <button className="btn lime" style={{ justifyContent: 'center', height: 46 }} disabled={busy || !me.trim()} onClick={async () => { setBusy(true); await actions.createWorkspace({ name: name.trim(), myName: me.trim(), businessNames: list, importLocal: Boolean(local && bring) }); setBusy(false); }}>
          {busy ? 'Creating…' : 'Create my HQ'}
        </button>
        {state.notice && <span style={{ color: 'var(--red)' }}>{state.notice}</span>}
      </div>
    </div>
  );
}

function SyncOff() {
  const local = typeof window !== 'undefined' && /^(localhost|127\.|192\.168\.)/.test(window.location.hostname);
  return (
    <div className="syncbar" role="status">
      <b>Sync is off.</b>
      <span style={{ flex: 1, minWidth: 220 }}>Everything is saved only in this browser, so there's no login and other devices won't see it.{local ? '' : ' To sign in from anywhere, connect the database (Supabase keys in Vercel), then redeploy.'}</span>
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
  const [newTask, setNewTask] = useState(null); // null or { title, business_id }
  const [menu, setMenu] = useState(false);
  const openNew = useCallback((init = {}) => setNewTask(init), []);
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
  // ----- canvas boards -----
  const [canvasId, setCanvasId] = useState(null);
  const backTo = useRef('home');
  const showBoard = useCallback((id, push = true) => {
    setView((v) => { if (v !== 'canvas') backTo.current = v; return 'canvas'; });
    setCanvasId(id);
    if (push) { try { window.history.pushState({ hqCanvas: id }, ''); } catch { /* ignore */ } }
    const m = document.querySelector('.main'); if (m) m.scrollTo(0, 0);
  }, []);
  const openBoard = useMemo(() => ({
    task(taskId) { const t = state.tasks.find((x) => x.id === taskId); showBoard(actions.ensureBoard({ scope: 'task', ref_id: taskId, title: t ? t.title : '' })); },
    business(bizId) { const b = state.businesses.find((x) => x.id === bizId); showBoard(actions.ensureBoard({ scope: 'business', ref_id: bizId, title: b ? b.name : '' })); },
    id: (id) => showBoard(id)
  }), [state.tasks, state.businesses, actions, showBoard]);
  useEffect(() => {
    const onPop = (e) => {
      if (e.state && e.state.hqCanvas) { setCanvasId(e.state.hqCanvas); setView('canvas'); }
      else setView((v) => (v === 'canvas' ? backTo.current : v));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const leaveCanvas = () => { if (window.history.state && window.history.state.hqCanvas) window.history.back(); else setView(backTo.current); };
  const board = view === 'canvas' ? state.boards.find((b) => b.id === canvasId) : null;
  const crumbs = [];
  if (board) {
    let cur = board; let guard = 0;
    while (cur && guard++ < 20) {
      const c = cur;
      if (c.scope === 'box') {
        crumbs.unshift({ key: c.id, label: c.title || 'Board', go: () => showBoard(c.id) });
        cur = state.boards.find((b) => b.id === c.parent_id);
      } else if (c.scope === 'task') {
        const t = state.tasks.find((x) => x.id === c.ref_id);
        crumbs.unshift({ key: c.id, label: t ? t.title : 'Task', go: () => showBoard(c.id) });
        const bz = t && state.businesses.find((b) => b.id === t.business_id);
        if (bz) crumbs.unshift({ key: 'biz-' + bz.id, label: bz.name, go: () => openBoard.business(bz.id) });
        cur = null;
      } else {
        const bz = state.businesses.find((b) => b.id === c.ref_id);
        crumbs.unshift({ key: c.id, label: bz ? bz.name : 'Business', go: () => showBoard(c.id) });
        cur = null;
      }
    }
  }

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
  const NAV = [['home', 'home', 'Now', ''], ['tasks', 'list', 'Tasks', openCount || ''], ['board', 'board', 'Board', ''], ['inbox', 'inbox', 'Inbox', unread || '']];

  return (
    <BoardOpener.Provider value={openBoard}>
    <div className="shell">
      <nav className="rail" aria-label="Main">
        <div className="raillogo" title={state.workspace.name}>HQ</div>
        <button className="railnew" aria-label="New task" title="New task" onClick={() => openNew(view === 'tasks' && biz !== 'all' ? { business_id: biz } : {})}><Icon name="plus" size={22} stroke={2.25} /></button>
        {NAV.map(([id, ic, label, badge]) => (
          <button key={id} className={'railitem' + (view === id ? ' on' : '')} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}>
            <Icon name={ic} size={22} /><span>{label}</span>{badge !== '' && <span className={'railbadge' + (id === 'inbox' ? ' hot' : '')}>{badge}</span>}
          </button>
        ))}
        {state.me.role === 'owner' && (
          <button className={'railitem' + (view === 'gst' ? ' on' : '')} aria-current={view === 'gst' ? 'page' : undefined} onClick={() => go('gst')}><Icon name="rupee" size={22} /><span>GST</span></button>
        )}
        <div style={{ flex: 1 }} />
        <button className="railitem" onClick={() => setPalette(true)} title="Search (Ctrl K)"><Icon name="search" size={22} /><span>Search</span></button>
        <button className={'railitem' + (view === 'settings' ? ' on' : '')} onClick={() => go('settings')}><Icon name="settings" size={22} /><span>Settings</span></button>
        <div style={{ position: 'relative' }}>
          {menu && (
            <div className="menu railmenu" role="menu" onMouseLeave={() => setMenu(false)}>
              <div className="who"><b style={{ fontSize: 14 }}>{state.me.name}</b><span className="sub" style={{ fontSize: 12 }}>{isCloud && state.session ? state.session.user.email : 'Not signed in (sync off)'}</span>
                <span className="dotline" style={{ marginTop: 4 }}><span className="dot" style={{ background: isCloud ? 'var(--ok)' : 'var(--warn)' }} />{isCloud ? 'Synced · all your devices' : 'Sync off · this browser only'}</span></div>
              <button role="menuitem" onClick={() => { setMenu(false); go('settings'); }}><Icon name="settings" size={16} />Settings</button>
              {isCloud && <button role="menuitem" onClick={() => { setMenu(false); actions.signOut(); }} style={{ color: 'var(--red)' }}><Icon name="logout" size={16} />Sign out</button>}
            </div>
          )}
          <button className="railme" aria-haspopup="menu" aria-expanded={menu} aria-label={'Account: ' + state.me.name} onClick={() => setMenu((m) => !m)}>
            <Avatar member={state.me} size={36} /><span className="raildot" style={{ background: isCloud ? 'var(--ok)' : 'var(--warn)' }} />
          </button>
        </div>
      </nav>

      <main className={'main' + (view === 'canvas' ? ' canvasmain' : '')}>
        {view === 'canvas' && (state.boardsMissing
          ? <div className="wrap"><div className="card" style={{ padding: 24, marginTop: 24 }}><h2 style={{ marginTop: 0 }}>Boards need one setup step</h2>
              <p>Open Supabase, go to SQL Editor, paste the file <code>supabase/boards.sql</code> from your Taskmanager folder and press Run. Then reload this page.</p>
              <button className="btn" onClick={leaveCanvas}>Back</button></div></div>
          : board ? <Canvas key={board.id} board={board} ctx={ctx} actions={actions} boards={state.boards} crumbs={crumbs} goBoard={(id) => showBoard(id)}
              openTaskBoard={openBoard.task} openTaskDetails={(id) => openTask(id)} onBack={leaveCanvas} />
            : <div className="wrap"><p className="sub" style={{ marginTop: 40 }}>Opening board…</p></div>)}
        {view !== 'canvas' && <div className="wrap">
          {!isCloud && <SyncOff />}
          {view === 'home' && <Home ctx={ctx} actions={actions} go={go} openTask={openTask} openNew={openNew} state={state} />}
          {view === 'tasks' && <Tasks ctx={ctx} actions={actions} biz={biz} setBiz={setBiz} openId={openId} openTab={openTab} setOpen={setOpen} focusSignal={focusSignal} openNew={openNew} />}
          {view === 'board' && <Board ctx={ctx} actions={actions} biz={biz} openTask={openTask} openNew={openNew} go={go} />}
          {view === 'inbox' && <Inbox items={inbox} lastRead={lastRead} markRead={markRead} openTask={openTask} />}
          {view === 'settings' && <Settings ctx={ctx} actions={actions} state={state} />}
          {view === 'gst' && state.me.role === 'owner' && <GstView ctx={ctx} actions={actions} state={state} addTask={addGstTask} />}
        </div>}
      </main>

      <nav className="tabbar" aria-label="Main">
        {[['home', 'home', 'Now'], ['tasks', 'list', 'Tasks']].map(([id, ic, l]) => <button key={id} className={view === id ? 'on' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => go(id)}><Icon name={ic} size={22} />{l}</button>)}
        <button className="fab" aria-label="New task" onClick={() => openNew({})}><span className="ic"><Icon name="plus" size={22} stroke={2.25} /></span></button>
        <button className={view === 'inbox' ? 'on' : ''} aria-current={view === 'inbox' ? 'page' : undefined} onClick={() => go('inbox')}><Icon name="inbox" size={22} />Inbox{unread ? <span className="badge hot" style={{ position: 'absolute', top: 2, right: '22%' }}>{unread}</span> : null}</button>
        <button className={view === 'board' ? 'on' : ''} aria-current={view === 'board' ? 'page' : undefined} onClick={() => go('board')}><Icon name="board" size={22} />Board</button>
      </nav>

      {palette && <Palette ctx={ctx} actions={actions} onClose={() => setPalette(false)} openTask={openTask} go={go} openNew={openNew} />}
      {newTask && <NewTaskDialog ctx={ctx} actions={actions} initial={newTask} onClose={() => setNewTask(null)} onCreated={(id) => { setNewTask(null); openTask(id); }} />}
      {state.notice && <div className="notice">{state.notice}<button className="btn sm ghost" onClick={actions.clearNotice}>✕</button></div>}
    </div>
    </BoardOpener.Provider>
  );
}
