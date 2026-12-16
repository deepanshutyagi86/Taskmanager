import Icon from './Icon.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmButton } from './TaskCard.jsx';
import { claudeUrl, todayIso } from './logic.js';
import {
  STATES, KINDS, RATES, r2, inr, gstinValid, autoTax, supplyType, fyOf, fyLabel, quarterOf, quarterRange, monthRange,
  quarterName, MONTHS, shortFy, summarize, dueCalendar, healthChecks, nextInvoiceNo, toCsv, READ_BILL_PROMPT
} from './gst.js';

const TABS = [['overview', 'Overview'], ['bills', 'Bills & invoices'], ['returns', 'Returns'], ['calendar', 'Due dates'], ['rules', 'Rules'], ['setup', 'Setup']];
const KIND_COLOR = { sale: 'var(--accent)', credit_note: 'var(--warn)', debit_note: 'var(--warn)', purchase: '#7C9CFF', expense: 'var(--muted)', import_service: '#C38BFF', rcm: '#C38BFF', tcs: '#3DD6C4' };

export function defaultProfile(ctx) {
  const ids = ctx.businesses.filter((b) => /empire|loud\s*cousin/i.test(b.name)).map((b) => b.id);
  return { legal_name: '', trade_name: ctx.workspace ? '' : '', gstin: '', state_code: '09', reg_type: 'regular', filing: 'qrmp', liability_date: null,
    udyam: '', lut_arn: '', lut_fy: '', exports: false, invoice_prefix: 'DE/', business_ids: ids };
}

export default function GstView({ ctx, actions, state, addTask }) {
  const profile = { ...defaultProfile(ctx), ...(state.gstProfile || {}) };
  const entries = state.gstEntries;
  const filings = state.gstFilings;
  const today = todayIso();
  const [tab, setTab] = useState(state.gstProfile ? 'overview' : 'setup');
  const q0 = quarterOf(today);
  const [per, setPer] = useState({ mode: 'quarter', fy: q0.fy, q: q0.q, y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) });
  const [editing, setEditing] = useState(null); // entry id or 'new:<kind>'
  const range = per.mode === 'quarter' ? quarterRange(per.fy, per.q) : monthRange(per.y, per.m);
  const perLabel = per.mode === 'quarter' ? quarterName(per.fy, per.q) : MONTHS[per.m - 1] + ' ' + per.y;
  const [only2b, setOnly2b] = useState(true);
  const sum = useMemo(() => summarize(entries, range.from, range.to, { only2b }), [entries, range.from, range.to, only2b]);
  const checks = useMemo(() => healthChecks(entries, state.gstProfile, filings, today), [entries, state.gstProfile, filings, today]);
  const cal = useMemo(() => dueCalendar(profile, new Date()), [profile.liability_date, profile.filing, profile.state_code, profile.exports]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = (d) => setPer((p) => {
    if (p.mode === 'quarter') { let q = p.q + d, fy = p.fy; if (q < 1) { q = 4; fy -= 1; } if (q > 4) { q = 1; fy += 1; } return { ...p, q, fy }; }
    let m = p.m + d, y = p.y; if (m < 1) { m = 12; y -= 1; } if (m > 12) { m = 1; y += 1; } return { ...p, m, y };
  });
  const openNew = (kind) => { setTab('bills'); setEditing('new:' + kind); };
  const title = (profile.trade_name ? profile.trade_name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : 'Deepanshu Empire') + ' · GST';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <header className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h1>{title}</h1>
          <span className="sub">{profile.gstin ? <span style={{ fontFamily: 'var(--mono)', color: gstinValid(profile.gstin) ? 'var(--text-2)' : 'var(--red)' }}>{profile.gstin}</span> : 'GSTIN not added yet'}
            {' · '}{profile.reg_type === 'composition' ? 'Composition' : 'Regular'} · {profile.filing === 'monthly' ? 'Monthly returns' : 'Quarterly returns, monthly payment (QRMP)'} · {STATES[profile.state_code]}</span>
        </div>
        {tab !== 'rules' && tab !== 'setup' && tab !== 'calendar' && (
          <div className="row">
            <div className="seg" role="group" aria-label="Period type">
              <button className={per.mode === 'quarter' ? 'on' : ''} onClick={() => setPer((p) => ({ ...p, mode: 'quarter' }))}>Quarter</button>
              <button className={per.mode === 'month' ? 'on' : ''} onClick={() => setPer((p) => ({ ...p, mode: 'month' }))}>Month</button>
            </div>
            <button className="btn sm" aria-label="Previous period" onClick={() => step(-1)}>‹</button>
            <span style={{ minWidth: 150, textAlign: 'center', fontWeight: 600, fontSize: 13 }}>{perLabel}</span>
            <button className="btn sm" aria-label="Next period" onClick={() => step(1)}>›</button>
          </div>
        )}
      </header>

      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'overview' && checks.some((c) => c.level === 'bad') ? ' •' : ''}</button>)}
      </div>

      {tab === 'overview' && <Overview sum={sum} checks={checks} cal={cal} filings={filings} openNew={openNew} setTab={setTab} only2b={only2b} setOnly2b={setOnly2b} hasProfile={Boolean(state.gstProfile)} openEntry={(id) => { setTab('bills'); setEditing(id); }} />}
      {tab === 'bills' && <Bills ctx={ctx} actions={actions} profile={profile} entries={entries} range={range} perLabel={perLabel} editing={editing} setEditing={setEditing} openNew={openNew} />}
      {tab === 'returns' && <Returns sum={sum} profile={profile} ctx={ctx} perLabel={perLabel} per={per} actions={actions} filings={filings} />}
      {tab === 'calendar' && <Calendar cal={cal} filings={filings} actions={actions} addTask={addTask} today={today} />}
      {tab === 'rules' && <Rules profile={profile} />}
      {tab === 'setup' && <Setup ctx={ctx} profile={profile} actions={actions} saved={Boolean(state.gstProfile)} onDone={() => setTab('overview')} />}
    </div>
  );
}

/* ------------------------------ OVERVIEW ------------------------------ */
function Stat({ label, value, sub, color }) {
  return (
    <div className="card" style={{ gap: 4, padding: 16 }}>
      <span className="sub" style={{ fontSize: 12 }}>{label}</span>
      <span style={{ fontSize: 22, fontWeight: 700, color: color || 'var(--text)', fontFamily: 'var(--mono)', letterSpacing: '-.02em' }}>{value}</span>
      {sub && <span className="sub" style={{ fontSize: 12 }}>{sub}</span>}
    </div>
  );
}

function Overview({ sum, checks, cal, filings, openNew, setTab, only2b, setOnly2b, hasProfile, openEntry }) {
  const today = todayIso();
  const upcoming = cal.filter((c) => c.due >= today && !filings.some((f) => f.form === c.form && f.period === c.period)).slice(0, 4);
  const order = { bad: 0, warn: 1, info: 2 };
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);
  return (
    <>
      {!hasProfile && <div className="hero" style={{ borderColor: 'var(--warn)', background: 'var(--warn-soft)' }}><span className="eyebrow" style={{ color: 'var(--warn)' }}>First step</span><span className="big" style={{ fontSize: 18 }}>Add your GSTIN, filing type and which businesses are under it.</span><div><button className="btn lime" onClick={() => setTab('setup')}>Open setup</button></div></div>}
      <div className="row" style={{ gap: 8 }}>
        {['sale', 'purchase', 'expense', 'import_service', 'credit_note', 'tcs'].map((k) => (
          <button key={k} className="btn sm" onClick={() => openNew(k)}><span className="sq" style={{ background: KIND_COLOR[k] }} />+ {KINDS[k].label}</button>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(190px, 100%), 1fr))', gap: 12 }}>
        <Stat label="GST on your sales" value={inr(sum.outTotal)} sub={inr(sum.totals.b2b + sum.totals.b2c + sum.totals.export) + ' billed (before tax)'} />
        <Stat label="Input credit (ITC)" value={inr(sum.itcTotal)} sub={sum.totals.itcPending ? inr(sum.totals.itcPending) + ' waiting for GSTR-2B' : 'from bills you received'} color="#7C9CFF" />
        <Stat label="Reverse charge (pay in cash)" value={inr(sum.rcmTotal)} sub="foreign software, unregistered rent…" color="#C38BFF" />
        <Stat label="Estimated cash to pay" value={inr(sum.payTotal)} sub={(sum.tcsTotal ? 'after ' + inr(sum.tcsTotal) + ' TCS credit · ' : '') + (sum.carryTotal ? inr(sum.carryTotal) + ' credit carries forward' : 'nothing carried forward')} color={sum.payTotal ? 'var(--accent)' : 'var(--ok)'} />
      </div>
      <label className="row sub" style={{ fontSize: 12, gap: 8, cursor: 'pointer' }}>
        <input type="checkbox" checked={only2b} onChange={(e) => setOnly2b(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
        Count credit only for bills ticked "in GSTR-2B" (the safe way — the portal blocks credit above GSTR-2B)
      </label>
      <div className="grid">
        <section className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2>Coming up</h2><button className="btn sm ghost" onClick={() => setTab('calendar')}>All due dates</button></div>
          {upcoming.length === 0 && <span className="sub">Nothing due soon.</span>}
          {upcoming.map((c) => {
            const days = Math.round((new Date(c.due) - new Date(today)) / 86400000);
            return (
              <div key={c.form + c.period} className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
                <span className="time" style={{ color: days <= 3 ? 'var(--red)' : days <= 10 ? 'var(--warn)' : 'var(--text-2)' }}>{new Date(c.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                <span className="two"><b>{c.label}{c.optional ? ' (optional)' : ''}</b><small>{c.what} · {days === 0 ? 'today' : 'in ' + days + ' days'}</small></span>
              </div>);
          })}
        </section>
        <section className="card">
          <h2>Checks {checks.length ? <span className="sub" style={{ fontWeight: 400 }}>· {checks.length}</span> : null}</h2>
          {checks.length === 0 && <span className="sub">All clear. Nothing risky found in your entries.</span>}
          {sorted.slice(0, 8).map((c, i) => (
            <button key={i} className="listbtn" style={{ alignItems: 'flex-start', cursor: c.id ? 'pointer' : 'default' }} onClick={() => c.id && openEntry(c.id)}>
              <span className="dot" style={{ marginTop: 6, background: c.level === 'bad' ? 'var(--red)' : c.level === 'warn' ? 'var(--warn)' : '#5FB8FF' }} />
              <span style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-2)' }}>{c.text}</span>
            </button>
          ))}
        </section>
      </div>
      <span className="sub" style={{ fontSize: 12 }}>These numbers are an estimate from what you entered here. The GST portal (GSTR-2B, IMS and your filed returns) is the final word; check with your CA before filing.</span>
    </>
  );
}

/* ------------------------------ BILLS ------------------------------ */
function Bills({ ctx, actions, profile, entries, range, perLabel, editing, setEditing, openNew }) {
  const [kindF, setKindF] = useState('all');
  const [all, setAll] = useState(false);
  const list = entries.filter((e) => (all || (e.doc_date >= range.from && e.doc_date <= range.to)) && (kindF === 'all' || e.kind === kindF))
    .sort((a, b) => b.doc_date.localeCompare(a.doc_date) || (b.created_at || '').localeCompare(a.created_at || ''));
  const isNew = editing && String(editing).startsWith('new:');
  const download = () => {
    const blob = new Blob([toCsv(list, ctx.businesses)], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'gst-' + (all ? 'all' : range.from + '-to-' + range.to) + '.csv'; a.click();
  };
  return (
    <>
      <div className="row" style={{ gap: 8 }}>
        {['sale', 'purchase', 'expense', 'import_service', 'rcm', 'credit_note', 'debit_note', 'tcs'].map((k) => (
          <button key={k} className="btn sm" onClick={() => openNew(k)}><span className="sq" style={{ background: KIND_COLOR[k] }} />+ {KINDS[k].label}</button>
        ))}
      </div>
      {isNew && <EntryForm key={editing} kind={editing.slice(4)} ctx={ctx} actions={actions} profile={profile} entries={entries} onClose={() => setEditing(null)} />}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <select className="select" style={{ width: 'auto' }} value={kindF} onChange={(e) => setKindF(e.target.value)} aria-label="Filter by type">
            <option value="all">All types</option>
            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <label className="row sub" style={{ gap: 6, fontSize: 13, cursor: 'pointer' }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />All periods</label>
        </div>
        <div className="row"><span className="sub" style={{ fontSize: 12 }}>{list.length} entries · {all ? 'all time' : perLabel}</span><button className="btn sm" onClick={download} disabled={!list.length}>Download CSV for CA</button></div>
      </div>
      {list.length === 0 && !isNew && <div className="empty">No entries in this period. Add a sale invoice or a bill above.</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.map((e) => {
          const tax = r2((Number(e.igst) || 0) + (Number(e.cgst) || 0) + (Number(e.sgst) || 0));
          const b = ctx.businesses.find((x) => x.id === e.business_id);
          const open = editing === e.id;
          return (
            <article key={e.id} className={'tcard' + (open ? ' open' : '')}>
              <button className="tbtn" style={{ paddingLeft: 16 }} onClick={() => setEditing(open ? null : e.id)} aria-expanded={open}>
                <span className="time" style={{ color: 'var(--text-2)', width: 84 }}>{new Date(e.doc_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })}</span>
                <span className="two">
                  <span className="ttitle" style={{ fontSize: 14 }}>{e.party_name || '(no name)'} {e.doc_no ? <span className="muted" style={{ fontWeight: 400, fontFamily: 'var(--mono)', fontSize: 12 }}>#{e.doc_no}</span> : null}</span>
                  <span className="tmeta"><span className="row" style={{ gap: 5 }}><span className="sq" style={{ background: KIND_COLOR[e.kind] }} />{KINDS[e.kind].label}{e.supply_type === 'export' && e.kind === 'sale' ? ' · export' : ''}</span>{b && <span>{b.name}</span>}{e.attachment_path ? <span>📎 {e.attachment_name}</span> : <span style={{ color: 'var(--warn)' }}>no file</span>}</span>
                </span>
                <span style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 13 }}>{inr(e.taxable)}</span>
                  <span className="sub" style={{ fontFamily: 'var(--mono)', fontSize: 12 }}>{e.kind === 'tcs' ? 'TCS ' : 'GST '}{inr(tax)}</span>
                </span>
              </button>
              {open && <div style={{ borderTop: '1px solid var(--card-2)' }}><EntryForm key={e.id} existing={e} kind={e.kind} ctx={ctx} actions={actions} profile={profile} entries={entries} onClose={() => setEditing(null)} embedded /></div>}
            </article>
          );
        })}
      </div>
    </>
  );
}

function EntryForm({ existing, kind, ctx, actions, profile, entries, onClose, embedded }) {
  const gstBiz = ctx.businesses.filter((b) => (profile.business_ids || []).includes(b.id));
  const base = existing || {
    kind, doc_date: todayIso(), doc_no: kind === 'sale' ? nextInvoiceNo(entries, profile) : '', party_name: '', party_gstin: '',
    party_state: kind === 'import_service' ? '96' : profile.state_code || '09', supply_type: 'b2c', with_lut: true,
    business_id: gstBiz[0] ? gstBiz[0].id : null, description: '', sac_hsn: kind === 'sale' ? '' : '', taxable: '', rate: kind === 'expense' || kind === 'tcs' ? 0 : 18,
    igst: 0, cgst: 0, sgst: 0, itc: kind === 'purchase' || kind === 'import_service' || kind === 'rcm' ? 'eligible' : 'na', in_2b: false, paid: false, paid_on: null, notes: ''
  };
  const [f, setF] = useState(base);
  const [manual, setManual] = useState(Boolean(existing));
  const [file, setFile] = useState(null);
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');
  const fileRef = useRef(null);
  const k = KINDS[f.kind];

  const recalc = (next) => {
    const st = { ...next, supply_type: next.kind === 'sale' || next.kind === 'credit_note' || next.kind === 'debit_note' ? supplyType(next, profile) : next.supply_type };
    if (manual) return st;
    const t = autoTax(st, profile);
    return t ? { ...st, ...t } : st;
  };
  const set = (patch) => setF((x) => recalc({ ...x, ...patch }));
  const setTax = (patch) => { setManual(true); setF((x) => ({ ...x, ...patch })); };
  const gstinOk = !f.party_gstin || gstinValid(f.party_gstin);
  const total = r2((Number(f.taxable) || 0) + (Number(f.igst) || 0) + (Number(f.cgst) || 0) + (Number(f.sgst) || 0));

  const save = async () => {
    if (!f.doc_date) return setMsg('Add the date.');
    const row = { ...f, taxable: r2(f.taxable), rate: Number(f.rate) || 0, igst: r2(f.igst), cgst: r2(f.cgst), sgst: r2(f.sgst), party_gstin: (f.party_gstin || '').toUpperCase().trim() };
    let id = existing && existing.id;
    if (existing) { const { id: _i, ...patch } = row; actions.updateGstEntry(existing.id, patch); }
    else id = actions.addGstEntry(row);
    if (file) { setMsg('Uploading file…'); await actions.uploadBill(id, file); }
    onClose();
  };
  const [fileUrl, setFileUrl] = useState(null);
  const attPath = existing && existing.attachment_path;
  useEffect(() => {
    let live = true; let made = null;
    if (attPath) actions.billUrl(attPath).then((u) => { made = u; if (live) setFileUrl(u); });
    return () => { live = false; if (made && made.startsWith('blob:')) URL.revokeObjectURL(made); };
  }, [attPath]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyPaste = () => {
    try {
      const raw = paste.slice(paste.indexOf('{'), paste.lastIndexOf('}') + 1);
      const j = JSON.parse(raw);
      const patch = {};
      ['doc_date', 'doc_no', 'party_name', 'party_gstin', 'description', 'sac_hsn'].forEach((x) => { if (j[x]) patch[x] = String(j[x]); });
      if (j.kind && KINDS[j.kind]) patch.kind = j.kind;
      if (j.party_state_code && STATES[String(j.party_state_code).padStart(2, '0')]) patch.party_state = String(j.party_state_code).padStart(2, '0');
      ['taxable', 'rate'].forEach((x) => { if (j[x] !== null && j[x] !== undefined) patch[x] = Number(j[x]) || 0; });
      const hasTax = ['igst', 'cgst', 'sgst'].some((x) => Number(j[x]));
      if (hasTax) { ['igst', 'cgst', 'sgst'].forEach((x) => { patch[x] = Number(j[x]) || 0; }); setManual(true); setF((x) => ({ ...x, ...patch })); }
      else set(patch);
      setMsg('Filled from Claude — check every field before saving.'); setPaste('');
    } catch { setMsg('Could not read that. Paste only the JSON Claude gave you.'); }
  };

  const isOut = k.side === 'out';
  return (
    <div className={embedded ? '' : 'card'} style={{ padding: embedded ? '16px 20px 20px' : 20, display: 'flex', flexDirection: 'column', gap: 14, borderColor: embedded ? undefined : 'var(--accent-line)' }}>
      {!embedded && <div className="row" style={{ justifyContent: 'space-between' }}><h2>New: {k.label}</h2><span className="sub" style={{ fontSize: 12 }}>{k.hint}</span></div>}

      {f.kind !== 'tcs' && (
        <div className="aibox" style={{ gap: 8 }}>
          <span style={{ fontSize: 12, color: 'var(--accent)' }}>Have the bill as a photo or PDF? Let Claude read it: copy the prompt, open Claude, attach the bill, then paste Claude's answer here.</span>
          <div className="row">
            <button className="btn sm violet" onClick={async () => { try { await navigator.clipboard.writeText(READ_BILL_PROMPT); setMsg('Prompt copied. Paste it in Claude with the bill attached.'); } catch { setMsg('Copy failed — select the prompt in Claude manually.'); } }}>Copy prompt</button>
            <a className="btn sm violet-solid" href={claudeUrl(READ_BILL_PROMPT)} target="_blank" rel="noopener noreferrer"><Icon name="spark" size={15} />Open Claude</a>
          </div>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input className="input" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste Claude's JSON answer here" aria-label="Claude's answer" />
            <button className="btn sm" disabled={!paste.trim()} onClick={applyPaste}>Fill form</button>
          </div>
        </div>
      )}

      <div className="props">
        <label className="field">Type<select className="select" value={f.kind} onChange={(e) => set({ kind: e.target.value })}>{Object.entries(KINDS).map(([kk, v]) => <option key={kk} value={kk}>{v.label}</option>)}</select></label>
        <label className="field">{f.kind === 'tcs' ? 'Month (any date in it)' : 'Date on bill'}<input className="input" type="date" value={f.doc_date || ''} onChange={(e) => set({ doc_date: e.target.value })} /></label>
        {f.kind !== 'tcs' && <label className="field">{isOut ? 'Your invoice no.' : 'Bill / invoice no.'}<input className="input" value={f.doc_no} onChange={(e) => set({ doc_no: e.target.value })} placeholder={isOut ? 'DE/26-27/001' : 'As printed on the bill'} /></label>}
        <label className="field">Business<select className="select" value={f.business_id || ''} onChange={(e) => set({ business_id: e.target.value || null })}>
          <option value="">—</option>{gstBiz.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      </div>
      <div className="props">
        <label className="field">{f.kind === 'tcs' ? 'Marketplace' : isOut ? 'Client name' : 'Vendor name'}<input className="input" value={f.party_name} onChange={(e) => set({ party_name: e.target.value })} placeholder={f.kind === 'tcs' ? 'Amazon' : ''} /></label>
        {f.kind !== 'expense' && f.kind !== 'import_service' && (
          <label className="field">{isOut ? 'Client GSTIN (if registered)' : 'Vendor GSTIN'}
            <input className="input" style={{ fontFamily: 'var(--mono)', borderColor: gstinOk ? undefined : 'var(--red)' }} value={f.party_gstin} maxLength={15}
              onChange={(e) => { const g = e.target.value.toUpperCase(); const patch = { party_gstin: g }; if (g.length >= 2 && STATES[g.slice(0, 2)] && g.slice(0, 2) !== '96') patch.party_state = g.slice(0, 2); set(patch); }} />
            {!gstinOk && <span style={{ color: 'var(--red)' }}>This GSTIN doesn't pass the check — recheck it</span>}
          </label>
        )}
        {f.kind !== 'tcs' && (
          <label className="field">{isOut ? 'Place of supply (client\'s state)' : 'Vendor\'s state'}
            <select className="select" value={f.party_state} onChange={(e) => set({ party_state: e.target.value })}>
              {Object.entries(STATES).map(([c, n]) => <option key={c} value={c}>{c === '96' ? n : c + ' · ' + n}</option>)}
            </select></label>
        )}
        {f.kind !== 'tcs' && <label className="field">SAC / HSN<input className="input" value={f.sac_hsn} onChange={(e) => set({ sac_hsn: e.target.value })} placeholder={isOut ? 'e.g. 998361 ads, 999293 training' : ''} /></label>}
      </div>
      {f.kind !== 'tcs' && <label className="field">What is it for<input className="input" value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder={isOut ? 'e.g. Instagram management, Dec 2026' : 'e.g. Claude Pro subscription, laptop, office rent'} /></label>}

      <div className="props">
        <label className="field">{f.kind === 'tcs' ? 'Net sales value on the TCS statement (₹)' : 'Taxable value, before GST (₹)'}<input className="input" type="number" inputMode="decimal" step="0.01" value={f.taxable} onChange={(e) => set({ taxable: e.target.value })} /></label>
        {f.kind !== 'tcs' && f.kind !== 'expense' && (
          <label className="field">GST rate<select className="select" value={f.rate} onChange={(e) => set({ rate: Number(e.target.value) })}>{RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select></label>
        )}
        {f.kind !== 'expense' && <>
          <label className="field">IGST (₹)<input className="input" type="number" step="0.01" value={f.igst} onChange={(e) => setTax({ igst: e.target.value })} /></label>
          <label className="field">CGST (₹)<input className="input" type="number" step="0.01" value={f.cgst} onChange={(e) => setTax({ cgst: e.target.value })} /></label>
          <label className="field">SGST (₹)<input className="input" type="number" step="0.01" value={f.sgst} onChange={(e) => setTax({ sgst: e.target.value })} /></label>
        </>}
      </div>
      <div className="row sub" style={{ fontSize: 12 }}>
        {f.kind !== 'expense' && f.kind !== 'tcs' && (manual
          ? <button className="btn sm ghost" onClick={() => { setManual(false); setF((x) => { const t = autoTax(x, profile); return t ? { ...x, ...t } : x; }); }}>↺ Recalculate tax automatically</button>
          : <span>Tax is calculated for you: same state → CGST + SGST, other state → IGST. Edit the amounts to match the bill exactly if needed.</span>)}
        <span style={{ marginLeft: 'auto', fontFamily: 'var(--mono)', color: 'var(--text)' }}>Total {inr(total)}</span>
      </div>

      {f.kind === 'sale' && f.supply_type === 'export' && (
        <label className="row sub" style={{ gap: 8, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={f.with_lut !== false} onChange={(e) => set({ with_lut: e.target.checked })} style={{ accentColor: 'var(--accent)' }} />
          Export under LUT (no IGST charged). Invoice must say "Supply meant for export under LUT without payment of IGST". Payment must come in foreign currency.
        </label>
      )}
      {(f.kind === 'purchase' || f.kind === 'import_service' || f.kind === 'rcm') && (
        <div className="props">
          <label className="field">Input credit<select className="select" value={f.itc} onChange={(e) => set({ itc: e.target.value })}>
            <option value="eligible">Claim credit (used for business)</option><option value="ineligible">No credit (personal, food, car, gifts…)</option></select></label>
          {f.kind === 'purchase' && <label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer', alignSelf: 'end', height: 38 }}><input type="checkbox" checked={!!f.in_2b} onChange={(e) => set({ in_2b: e.target.checked })} style={{ accentColor: 'var(--accent)' }} />Shows in my GSTR-2B / IMS</label>}
          <label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer', alignSelf: 'end', height: 38 }}><input type="checkbox" checked={!!f.paid} onChange={(e) => set({ paid: e.target.checked, paid_on: e.target.checked ? (f.paid_on || todayIso()) : null })} style={{ accentColor: 'var(--accent)' }} />Paid</label>
          {f.paid && <label className="field">Paid on<input className="input" type="date" value={f.paid_on || ''} onChange={(e) => set({ paid_on: e.target.value })} /></label>}
        </div>
      )}
      {(isOut || f.kind === 'expense') && (
        <div className="props">
          <label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer', height: 38 }}><input type="checkbox" checked={!!f.paid} onChange={(e) => set({ paid: e.target.checked, paid_on: e.target.checked ? (f.paid_on || todayIso()) : null })} style={{ accentColor: 'var(--accent)' }} />{isOut ? 'Payment received' : 'Paid'}</label>
          {f.paid && <label className="field">On<input className="input" type="date" value={f.paid_on || ''} onChange={(e) => set({ paid_on: e.target.value })} /></label>}
        </div>
      )}
      <label className="field">Notes<input className="input" value={f.notes} onChange={(e) => set({ notes: e.target.value })} placeholder={f.supply_type === 'export' ? 'e.g. received via Wise, FIRC no. …' : 'Anything your CA should know'} /></label>

      <div className="row">
        <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => setFile(e.target.files[0] || null)} />
        <button className="btn sm" onClick={() => fileRef.current && fileRef.current.click()}>📎 {file ? file.name : existing && existing.attachment_path ? 'Replace file' : 'Attach bill (photo / PDF)'}</button>
        {existing && existing.attachment_path && !file && (fileUrl
          ? <a className="btn sm ghost" href={fileUrl} target="_blank" rel="noopener noreferrer">View {existing.attachment_name}</a>
          : <span className="sub" style={{ fontSize: 12 }}>Loading file…</span>)}
        <span style={{ flex: 1 }} />
        {msg && <span className="sub" style={{ fontSize: 12 }}>{msg}</span>}
        {existing && <ConfirmButton label="Delete" confirmLabel="Tap again to delete" onConfirm={() => { actions.deleteGstEntry(existing.id); onClose(); }} />}
        <button className="btn sm ghost" onClick={onClose}>Cancel</button>
        <button className="btn sm lime" onClick={save}>{existing ? 'Save changes' : 'Save entry'}</button>
      </div>
    </div>
  );
}

/* ------------------------------ RETURNS ------------------------------ */
function Row({ l, v, strong }) {
  return <div className="setrow" style={{ justifyContent: 'space-between' }}><span style={{ color: strong ? 'var(--text)' : 'var(--text-2)', fontWeight: strong ? 700 : 400 }}>{l}</span><span style={{ fontFamily: 'var(--mono)', fontWeight: strong ? 700 : 500 }}>{v}</span></div>;
}
const heads = (o) => `IGST ${inr(o.igst)} · CGST ${inr(o.cgst)} · SGST ${inr(o.sgst)}`;

function Returns({ sum, profile, ctx, perLabel, per, actions, filings }) {
  const sales = sum.entries.filter((e) => KINDS[e.kind].side === 'out');
  const b2b = {};
  sales.filter((e) => e.supply_type === 'b2b').forEach((e) => {
    const key = e.party_gstin || '?'; b2b[key] = b2b[key] || { gstin: key, name: e.party_name, n: 0, val: 0, tax: 0 };
    const s = KINDS[e.kind].sign; b2b[key].n += 1; b2b[key].val += s * Number(e.taxable); b2b[key].tax += s * (Number(e.igst) + Number(e.cgst) + Number(e.sgst));
  });
  const b2c = {};
  sales.filter((e) => e.supply_type === 'b2c').forEach((e) => {
    const key = e.party_state + '@' + e.rate; b2c[key] = b2c[key] || { state: e.party_state, rate: e.rate, val: 0, tax: 0 };
    const s = KINDS[e.kind].sign; b2c[key].val += s * Number(e.taxable); b2c[key].tax += s * (Number(e.igst) + Number(e.cgst) + Number(e.sgst));
  });
  const period = per.mode === 'quarter' ? 'FY' + per.fy + '-Q' + per.q : per.y + '-' + String(per.m).padStart(2, '0');
  const outTaxable = sum.totals.b2b + sum.totals.b2c + sum.totals.dn - sum.totals.cn;
  return (
    <>
      <span className="sub">For {perLabel}. Copy these into the GST portal, or send the CSV from "Bills & invoices" to your CA. {per.mode === 'month' && profile.filing !== 'monthly' ? 'On QRMP, a month view is useful for the PMT-06 payment (self-assessment method).' : ''}</span>
      <div className="grid">
        <section className="card">
          <h2>GSTR-1 · what you sold</h2>
          <span className="sub" style={{ fontSize: 12 }}>B2B (clients with GSTIN) — invoice-wise</span>
          {Object.values(b2b).length === 0 && <span className="sub">None</span>}
          {Object.values(b2b).map((r) => <Row key={r.gstin} l={`${r.name || ''} · ${r.gstin} · ${r.n} inv.`} v={inr(r.val) + ' + ' + inr(r.tax)} />)}
          <span className="sub" style={{ fontSize: 12, marginTop: 6 }}>B2C (no GSTIN) — by state and rate</span>
          {Object.values(b2c).length === 0 && <span className="sub">None</span>}
          {Object.values(b2c).map((r) => <Row key={r.state + r.rate} l={`${STATES[r.state] || r.state} @ ${r.rate}%`} v={inr(r.val) + ' + ' + inr(r.tax)} />)}
          <Row l="Exports (zero-rated)" v={inr(sum.totals.export)} />
          <Row l="Credit notes" v={'− ' + inr(sum.totals.cn)} />
          <Row l="Debit notes" v={inr(sum.totals.dn)} />
          <Row l="Nil-rated / 0%" v={inr(sum.totals.nil)} />
        </section>
        <section className="card">
          <h2>GSTR-3B · summary & tax</h2>
          <Row l="3.1(a) Taxable sales (net)" v={inr(outTaxable)} />
          <Row l="Tax on those sales" v={heads(sum.out)} />
          <Row l="3.1(b) Zero-rated (exports)" v={inr(sum.totals.export)} />
          <Row l="3.1(d) Inward supplies on reverse charge" v={heads(sum.rcm)} />
          <Row l="4(A) ITC — import of services" v={inr(sum.entries.filter((e) => e.kind === 'import_service' && e.itc !== 'ineligible').reduce((a, e) => a + Number(e.igst), 0))} />
          <Row l="4(A) ITC — other reverse charge" v={inr(sum.entries.filter((e) => e.kind === 'rcm' && e.itc !== 'ineligible').reduce((a, e) => a + Number(e.igst) + Number(e.cgst) + Number(e.sgst), 0))} />
          <Row l="4(A) ITC — all other (bills)" v={inr(sum.itcTotal - sum.rcmTotal + sum.entries.filter((e) => KINDS[e.kind].side === 'rcm' && e.itc === 'ineligible').reduce((a, e) => a + Number(e.igst) + Number(e.cgst) + Number(e.sgst), 0))} />
          <Row l="Credit used against tax" v={heads(sum.used)} />
          <Row l="Reverse charge (cash only)" v={inr(sum.rcmTotal)} />
          <Row l="TCS credit (in cash ledger)" v={'− ' + inr(sum.tcsTotal)} />
          <Row l="Estimated cash to pay" v={inr(sum.payTotal)} strong />
          <Row l="Credit carried forward" v={heads(sum.carry)} />
        </section>
      </div>
      <FilingBox forms={per.mode === 'quarter' && profile.filing !== 'monthly' ? ['GSTR-1', 'GSTR-3B'] : per.mode === 'month' && profile.filing !== 'monthly' ? ['PMT-06'] : ['GSTR-1', 'GSTR-3B']} period={period} filings={filings} actions={actions} amount={sum.payTotal} />
    </>
  );
}

function FilingBox({ forms, period, filings, actions, amount }) {
  return (
    <section className="card">
      <h2>Mark as filed</h2>
      {forms.map((form) => <FilingRow key={form} form={form} period={period} filing={filings.find((x) => x.form === form && x.period === period)} actions={actions} amount={amount} />)}
    </section>
  );
}

function FilingRow({ form, period, filing, actions, amount, label }) {
  const [arn, setArn] = useState(filing ? filing.arn : '');
  const [date, setDate] = useState(filing ? filing.filed_on || todayIso() : todayIso());
  return (
    <div className="row" style={{ gap: 8 }}>
      <b style={{ minWidth: 90 }}>{label || form}</b>
      {filing ? <span style={{ color: 'var(--ok)', fontSize: 13 }}>✓ Filed {filing.filed_on || ''} {filing.arn ? '· ARN ' + filing.arn : ''}</span> : <span className="sub" style={{ fontSize: 13 }}>Not filed</span>}
      <span style={{ flex: 1 }} />
      <input className="input" style={{ width: 150 }} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Filed on" />
      <input className="input" style={{ width: 180, fontFamily: 'var(--mono)' }} value={arn} placeholder="ARN / CPIN (optional)" onChange={(e) => setArn(e.target.value)} aria-label="ARN" />
      <button className="btn sm" onClick={() => actions.setFiling({ form, period, filed_on: date, arn, amount: amount || 0 })}>{filing ? 'Update' : 'Mark filed'}</button>
      {filing && <button className="btn sm ghost" onClick={() => actions.removeFiling(filing.id)}>Undo</button>}
    </div>
  );
}

/* ------------------------------ CALENDAR ------------------------------ */
function Calendar({ cal, filings, actions, addTask, today }) {
  const [added, setAdded] = useState({});
  const [showPast, setShowPast] = useState(false);
  const list = cal.filter((c) => showPast || !filings.some((f) => f.form === c.form && f.period === c.period));
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="sub">Due dates for your registration. Late returns cost a daily late fee, and late tax costs interest.</span>
        <label className="row sub" style={{ gap: 6, fontSize: 13, cursor: 'pointer' }}><input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />Show filed</label>
      </div>
      <div className="card" style={{ gap: 0, padding: 0 }}>
        {list.map((c) => {
          const f = filings.find((x) => x.form === c.form && x.period === c.period);
          const days = Math.round((new Date(c.due) - new Date(today)) / 86400000);
          const color = f ? 'var(--ok)' : days < 0 ? 'var(--red)' : days <= 5 ? 'var(--warn)' : 'var(--text-2)';
          const key = c.form + c.period;
          return (
            <div key={key} style={{ padding: '14px 16px', borderBottom: '1px solid var(--card-2)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="row" style={{ flexWrap: 'nowrap', gap: 12 }}>
                <span className="time" style={{ color, width: 90 }}>{new Date(c.due).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })}</span>
                <span className="two"><b>{c.label}{c.optional ? ' · optional' : ''}</b><small>{c.what} · {f ? 'filed' : days < 0 ? Math.abs(days) + ' days overdue' : days === 0 ? 'due today' : 'in ' + days + ' days'}</small></span>
                {!f && <button className="btn sm" disabled={added[key]} onClick={() => { addTask(c); setAdded((a) => ({ ...a, [key]: true })); }}>{added[key] ? 'Added ✓' : '+ Task'}</button>}
              </div>
              {(days <= 15 || f) && <FilingRow form={c.form} period={c.period} filing={f} actions={actions} label=" " />}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ------------------------------ RULES ------------------------------ */
function Rules({ profile }) {
  const g3b = ['22', '23', '24', '26', '27', '29', '30', '31', '32', '33', '34', '35', '36', '37'].includes(profile.state_code) ? '22nd' : '24th';
  const S = ({ t, children }) => <section className="card" style={{ gap: 8 }}><h2>{t}</h2><div style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text-2)', display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div></section>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 860 }}>
      <span className="sub">Plain-language rules for a Regular, quarterly-filing proprietorship. Not legal advice. When something is unclear, ask your CA before filing.</span>
      <S t="Your rhythm">
        <span><b>Every month (months 1 and 2 of a quarter):</b> pay that month's tax with challan PMT-06 by the 25th of the next month. If no tax is due, you can skip it.</span>
        <span><b>Every quarter:</b> GSTR-1 (invoice-wise sales) by the 13th, then GSTR-3B (summary + balance tax) by the {g3b} of the month after the quarter.</span>
        <span><b>Every year:</b> GSTR-9 by 31 December (optional while turnover is ₹2 crore or less). LUT by 31 March if you bill foreign clients.</span>
        <span><b>Even with zero sales,</b> still file nil returns. Late fee runs per day, and returns older than 3 years get locked on the portal.</span>
      </S>
      <S t="Every sale invoice must have">
        <span>Your name, address and GSTIN · a unique serial number (one series per financial year, e.g. DE/26-27/001) · date · client name and address · client GSTIN if registered · place of supply (client's state) · SAC/HSN · taxable value · rate and amount of CGST+SGST (same state) or IGST (other state) · total · your signature.</span>
        <span>Never reuse or skip invoice numbers. Cancel with a credit note, don't delete.</span>
        <span>Common SAC codes: 998361 advertising services, 998365 sale of online ad space (resellers), 999293 commercial training and coaching, 998314 IT design and development. Most of your services are at 18%.</span>
      </S>
      <S t="Claiming input credit (ITC)">
        <span>You can claim GST paid on business purchases only if: you have the proper tax invoice with your GSTIN on it, you received the service, the vendor filed it (it shows in your GSTR-2B / IMS), and you pay the vendor within 180 days.</span>
        <span>Check IMS on the portal every month: accept correct bills, reject wrong ones. Credit is limited to what shows in GSTR-2B.</span>
        <span>No credit on: food and drinks, personal use, gifts, cars (with few exceptions), club memberships, things used for non-business purposes.</span>
        <span>Last date to claim a year's credit: 30 November after that financial year ends (or the annual return, if earlier).</span>
      </S>
      <S t="Reverse charge (you pay the GST, not the vendor)">
        <span><b>Foreign software and ads billed from abroad</b> (e.g. Claude, Meta ads billed from Ireland, Vercel, Canva Pro, ChatGPT): pay 18% IGST yourself in cash in GSTR-3B, then claim the same amount back as credit. Add these as "Foreign service / software".</span>
        <span><b>Renting a shop/office from an unregistered landlord:</b> 18% under reverse charge. Your own home rented as a residence in your personal name is generally not covered.</span>
        <span>Reverse-charge tax must be paid in cash. It can't be paid using credit.</span>
      </S>
      <S t="Foreign clients (e.g. your US training clients)">
        <span>It's an export of services (0% GST) only if: the client is outside India, the place of supply is outside India, and you are paid in foreign currency (keep the FIRC / e-BRC / bank advice).</span>
        <span>File the LUT (Form RFD-11) every financial year before the first export. Then invoice without IGST and write "Supply meant for export under LUT without payment of IGST" on the invoice.</span>
        <span>Report exports in GSTR-1 (exports table) and in GSTR-3B table 3.1(b).</span>
      </S>
      <S t="Amazon / marketplace sales">
        <span>The marketplace collects 0.5% TCS on your net sales and deposits it against your GSTIN. Claim it in your electronic cash ledger, then use it to pay tax. Add the monthly TCS statement as "Marketplace TCS credit".</span>
        <span>You still report the sales yourself in GSTR-1 and 3B. The marketplace's commission invoice to you has GST, and that's your input credit.</span>
      </S>
      <S t="Records and don'ts">
        <span>Keep every invoice, bill, credit note and payment proof for 6 years after the annual return's due date. Attach the file to each entry here.</span>
        <span>Don't take credit on a bill that isn't in GSTR-2B. Don't charge GST without issuing an invoice. Don't charge IGST when your client is in UP (use CGST+SGST). Don't mix personal expenses into business credit.</span>
        <span>Never store your GST portal password in a plain file or in this app. Use a password manager.</span>
      </S>
    </div>
  );
}

/* ------------------------------ SETUP ------------------------------ */
function Setup({ ctx, profile, actions, saved, onDone }) {
  const [p, setP] = useState(profile);
  const up = (k) => (e) => setP((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const ok = !p.gstin || gstinValid(p.gstin);
  const toggleBiz = (id) => setP((x) => ({ ...x, business_ids: x.business_ids.includes(id) ? x.business_ids.filter((y) => y !== id) : [...x.business_ids, id] }));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 820 }}>
      <section className="card">
        <h2>Registration</h2>
        <div className="props">
          <label className="field">Legal name (as on certificate)<input className="input" value={p.legal_name} onChange={up('legal_name')} placeholder="e.g. DEEPANSHU" /></label>
          <label className="field">Trade name<input className="input" value={p.trade_name} onChange={up('trade_name')} placeholder="e.g. DEEPANSHU EMPIRE" /></label>
          <label className="field">GSTIN<input className="input" style={{ fontFamily: 'var(--mono)', borderColor: ok ? undefined : 'var(--red)' }} maxLength={15} value={p.gstin}
            onChange={(e) => { const g = e.target.value.toUpperCase(); setP((x) => ({ ...x, gstin: g, state_code: g.length >= 2 && STATES[g.slice(0, 2)] ? g.slice(0, 2) : x.state_code })); }} />
            {!ok && <span style={{ color: 'var(--red)' }}>Doesn't pass the GSTIN check</span>}</label>
          <label className="field">State<select className="select" value={p.state_code} onChange={up('state_code')}>{Object.entries(STATES).filter(([c]) => c !== '96' && c !== '97').map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}</select></label>
          <label className="field">Registration type<select className="select" value={p.reg_type} onChange={up('reg_type')}><option value="regular">Regular</option><option value="composition">Composition</option></select></label>
          <label className="field">Return filing<select className="select" value={p.filing} onChange={up('filing')}><option value="qrmp">Quarterly, pay monthly (QRMP)</option><option value="monthly">Monthly</option></select></label>
          <label className="field">GST liable from<input className="input" type="date" value={p.liability_date || ''} onChange={up('liability_date')} /></label>
          <label className="field">Udyam number<input className="input" value={p.udyam} onChange={up('udyam')} placeholder="UDYAM-XX-00-0000000" /></label>
        </div>
        {p.reg_type === 'composition' && <span style={{ color: 'var(--warn)', fontSize: 13 }}>This app's tax maths is built for Regular registration. Composition works differently (CMP-08, GSTR-4, no input credit).</span>}
      </section>
      <section className="card">
        <h2>Businesses under this GSTIN</h2>
        <span className="sub" style={{ fontSize: 13 }}>Only these show in GST entries. Everything else stays out of your GST books.</span>
        <div className="row">{ctx.businesses.map((b) => <button key={b.id} className={'pill' + (p.business_ids.includes(b.id) ? ' on' : '')} onClick={() => toggleBiz(b.id)}><span className="sq" style={{ background: b.color, marginRight: 6 }} />{b.name}</button>)}</div>
      </section>
      <section className="card">
        <h2>Exports and invoices</h2>
        <label className="row" style={{ gap: 8, fontSize: 14, cursor: 'pointer' }}><input type="checkbox" checked={!!p.exports} onChange={up('exports')} style={{ accentColor: 'var(--accent)' }} />I bill clients outside India</label>
        <div className="props">
          <label className="field">LUT ARN<input className="input" style={{ fontFamily: 'var(--mono)' }} value={p.lut_arn} onChange={up('lut_arn')} placeholder="AD0904…" /></label>
          <label className="field">LUT for financial year<select className="select" value={p.lut_fy} onChange={up('lut_fy')}><option value="">None filed</option>{[0, 1].map((d) => { const fy = fyOf(todayIso()) + d; return <option key={fy} value={fyLabel(fy)}>{fyLabel(fy)}</option>; })}</select></label>
          <label className="field">Invoice number prefix<input className="input" style={{ fontFamily: 'var(--mono)' }} value={p.invoice_prefix} onChange={up('invoice_prefix')} /><span>Next: {p.invoice_prefix}{shortFy(fyOf(todayIso()))}/001…</span></label>
        </div>
      </section>
      <div className="row">
        <button className="btn lime" disabled={!ok} onClick={() => { actions.saveGstProfile({ ...p, gstin: (p.gstin || '').trim(), liability_date: p.liability_date || null }); onDone(); }}>{saved ? 'Save' : 'Save and continue'}</button>
        <span className="sub" style={{ fontSize: 12 }}>Your GST portal password never goes here.</span>
      </div>
    </div>
  );
}
