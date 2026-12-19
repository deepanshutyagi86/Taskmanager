// Data layer. Two modes:
//  - cloud: Supabase (login, sync across phone + laptop, team members, realtime)
//  - local: no keys configured -> everything saved in this browser only
import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@supabase/supabase-js';
import { uid, COLORS, PERSON_COLORS } from './logic.js';

// Accept the names Vercel's Supabase integration creates too (NEXT_PUBLIC_*), so either way of connecting works.
const env = import.meta.env;
const SUPA_URL = env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const isCloud = Boolean(SUPA_URL && KEY);
export const supabase = isCloud ? createClient(SUPA_URL, KEY) : null;

const LOCAL_KEY = 'empirehq:local:v1';
const TABLE = { tasks: 'tasks', updates: 'task_updates', businesses: 'businesses', members: 'workspace_members', gstEntries: 'gst_entries', gstFilings: 'gst_filings', boards: 'boards' };
const BILL_BUCKET = 'gst-bills';
const EMPTY = { workspace: null, me: null, members: [], businesses: [], tasks: [], updates: [], gstProfile: null, gstEntries: [], gstFilings: [], boards: [] };
const now = () => new Date().toISOString();

function readLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || null; } catch { return null; }
}
function writeLocal(data) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(data)); } catch { /* storage full or blocked */ }
}

export function useStore() {
  const [state, setState] = useState({ ...EMPTY, phase: 'loading', session: null, error: null, notice: null });
  const ref = useRef(state);
  ref.current = state;
  const channelRef = useRef(null);
  // True while the user arrived from a "reset password" email: show the new-password screen first.
  const recovering = useRef(typeof window !== 'undefined' && /type=recovery/.test(window.location.hash));

  // ---------- loading ----------
  const loadWorkspace = useCallback(async (session) => {
    const userId = session.user.id;
    const email = session.user.email || '';
    // Link any invites sent to this email address.
    if (email) {
      await supabase.from('workspace_members').update({ user_id: userId }).is('user_id', null).eq('email', email.toLowerCase());
    }
    const { data: mine, error } = await supabase.from('workspace_members').select('*').eq('user_id', userId).order('created_at');
    if (error) return setState((s) => ({ ...s, phase: 'error', error: error.message }));
    if (!mine || !mine.length) return setState((s) => ({ ...s, ...EMPTY, session, phase: recovering.current ? 'reset' : 'onboarding' }));
    const wsId = mine[0].workspace_id;
    const [ws, members, businesses, tasks, updates] = await Promise.all([
      supabase.from('workspaces').select('*').eq('id', wsId).single(),
      supabase.from('workspace_members').select('*').eq('workspace_id', wsId).order('created_at'),
      supabase.from('businesses').select('*').eq('workspace_id', wsId).order('position'),
      supabase.from('tasks').select('*').eq('workspace_id', wsId),
      supabase.from('task_updates').select('*').eq('workspace_id', wsId).order('created_at', { ascending: false }).limit(1500)
    ]);
    const bad = [ws, members, businesses, tasks, updates].find((r) => r.error);
    if (bad) return setState((s) => ({ ...s, phase: 'error', error: bad.error.message }));
    const meRow = members.data.find((m) => m.user_id === userId);
    // Boards live in their own table (supabase/boards.sql). If it isn't created yet, the rest of HQ still works.
    const bd = await supabase.from('boards').select('*').eq('workspace_id', wsId);
    const boards = bd.error ? [] : bd.data;
    const boardsMissing = Boolean(bd.error);
    let gst = { gstProfile: null, gstEntries: [], gstFilings: [] };
    if (ws.data.owner_id === userId) {
      const [gp, ge, gf] = await Promise.all([
        supabase.from('gst_profile').select('*').eq('workspace_id', wsId).maybeSingle(),
        supabase.from('gst_entries').select('*').eq('workspace_id', wsId).order('doc_date', { ascending: false }),
        supabase.from('gst_filings').select('*').eq('workspace_id', wsId)
      ]);
      gst = { gstProfile: gp.data || null, gstEntries: ge.data || [], gstFilings: gf.data || [] };
    }
    setState((s) => ({
      ...s, session, phase: 'ready', error: null,
      workspace: ws.data, members: members.data, businesses: businesses.data, tasks: tasks.data,
      updates: updates.data.reverse(), me: meRow, ...gst, boards, boardsMissing, ...(recovering.current ? { phase: 'reset' } : {})
    }));
    subscribe(wsId);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function subscribe(wsId) {
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    const ch = supabase.channel('ws-' + wsId);
    Object.entries(TABLE).forEach(([coll, table]) => {
      const f = 'workspace_id=eq.' + wsId;
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: f }, (p) => applyLocal(coll, 'upsert', p.new));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter: f }, (p) => applyLocal(coll, 'upsert', p.new));
      // Delete events can't be filtered; they only carry the id, so removing by id is safe.
      ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, (p) => { if (p.old && p.old.id) applyLocal(coll, 'delete', p.old); });
    });
    ch.subscribe();
    channelRef.current = ch;
  }

  useEffect(() => {
    if (!isCloud) {
      const saved = readLocal();
      setState((s) => (saved && saved.workspace ? { ...s, ...saved, phase: 'ready' } : { ...s, phase: 'onboarding' }));
      return undefined;
    }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) loadWorkspace(data.session);
      else setState((s) => ({ ...s, phase: 'signin' }));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') { recovering.current = true; setState((s) => ({ ...s, session, phase: 'reset' })); return; }
      if (event === 'SIGNED_IN' && session && ref.current.phase !== 'ready' && ref.current.phase !== 'reset') loadWorkspace(session);
      if (event === 'SIGNED_OUT') setState((s) => ({ ...s, ...EMPTY, session: null, phase: 'signin' }));
    });
    return () => { active = false; sub.subscription.unsubscribe(); if (channelRef.current) supabase.removeChannel(channelRef.current); };
  }, [loadWorkspace]);

  // Save local mode on every change.
  useEffect(() => {
    if (!isCloud && state.phase === 'ready') {
      const { workspace, me, members, businesses, tasks, updates, gstProfile, gstEntries, gstFilings, boards } = state;
      writeLocal({ workspace, me, members, businesses, tasks, updates, gstProfile, gstEntries, gstFilings, boards });
    }
  }, [state]);

  // ---------- generic writes (optimistic) ----------
  function applyLocal(coll, op, row) {
    setState((s) => {
      const list = s[coll];
      let next;
      if (op === 'delete') next = list.filter((x) => x.id !== row.id);
      else if (list.some((x) => x.id === row.id)) next = list.map((x) => (x.id === row.id ? { ...x, ...row } : x));
      else next = [...list, row];
      const extra = coll === 'members' && s.me && row.id === s.me.id && op !== 'delete' ? { me: { ...s.me, ...row } } : {};
      return { ...s, [coll]: next, ...extra };
    });
  }

  async function write(coll, op, row) {
    applyLocal(coll, op === 'update' ? 'upsert' : op === 'insert' ? 'upsert' : 'delete', row);
    if (!isCloud) return;
    const t = supabase.from(TABLE[coll]);
    let res;
    if (op === 'insert') res = await t.insert(row);
    else if (op === 'update') { const { id, ...patch } = row; res = await t.update(patch).eq('id', id); }
    else res = await t.delete().eq('id', row.id);
    if (res.error) {
      setState((s) => ({ ...s, notice: 'Could not save: ' + res.error.message }));
      if (ref.current.session) loadWorkspace(ref.current.session);
    }
  }

  // ---------- actions ----------
  const ws = () => ref.current.workspace;
  const me = () => ref.current.me;

  // Copies what was made in this browser (sync off) into a new synced workspace, keeping the same ids.
  async function importIntoCloud(wsRow, old, session, email, myName) {
    const ws = wsRow.id;
    const oldMe = old.me ? old.me.id : null;
    const fix = (rows) => (rows || []).map((r) => ({ ...r, workspace_id: ws }));
    const members = fix(old.members).map((m) => (m.id === oldMe
      ? { ...m, user_id: session.user.id, email, role: 'owner', name: myName || m.name }
      : { ...m, user_id: null, role: 'member', email: (m.email || '').toLowerCase() }));
    const steps = [
      ['workspaces', [wsRow]],
      ['workspace_members', members.sort((a, b) => (a.id === oldMe ? -1 : b.id === oldMe ? 1 : 0))],
      ['businesses', fix(old.businesses)],
      ['tasks', fix(old.tasks)],
      ['task_updates', fix(old.updates)],
      ['gst_profile', old.gstProfile ? [{ ...old.gstProfile, workspace_id: ws }] : []],
      ['gst_entries', fix(old.gstEntries).map((e) => ({ ...e, attachment_path: null, attachment_name: null }))],
      ['gst_filings', fix(old.gstFilings)],
      // parents before children, so box boards find their parent
      ['boards', fix(old.boards).sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0))]
    ];
    for (const [table, rows] of steps) {
      if (!rows.length) continue;
      const res = await supabase.from(table).insert(rows);
      if (res.error) { setState((s) => ({ ...s, notice: 'Copying ' + table.replace('_', ' ') + ' failed: ' + res.error.message })); break; }
    }
    try { localStorage.setItem(LOCAL_KEY + ':imported', new Date().toISOString()); } catch { /* ignore */ }
    await loadWorkspace(session);
  }

  // Removes boards (and every board opened from their boxes) from local state. The database cascades on its own.
  function dropBoardsLocal(match) {
    setState((s) => {
      const gone = new Set(s.boards.filter(match).map((b) => b.id));
      let grew = true;
      while (grew) { grew = false; s.boards.forEach((b) => { if (b.parent_id && gone.has(b.parent_id) && !gone.has(b.id)) { gone.add(b.id); grew = true; } }); }
      return gone.size ? { ...s, boards: s.boards.filter((b) => !gone.has(b.id)) } : s;
    });
  }

  const actions = {
    clearNotice: () => setState((s) => ({ ...s, notice: null })),

    async createWorkspace({ name, myName, businessNames, importLocal }) {
      const wsId = uid();
      const session = ref.current.session;
      const email = session ? (session.user.email || '').toLowerCase() : '';
      const wsRow = { id: wsId, name: name || 'My HQ', owner_id: session ? session.user.id : null, created_at: now() };
      const old = importLocal ? readLocal() : null;
      if (isCloud && old && old.workspace) return importIntoCloud(wsRow, old, session, email, myName);
      const meRow = { id: uid(), workspace_id: wsId, user_id: session ? session.user.id : null, email,
        name: myName || 'Me', color: PERSON_COLORS[0], role: 'owner', created_at: now() };
      const bizRows = businessNames.filter(Boolean).map((n, i) => ({ id: uid(), workspace_id: wsId, name: n, color: COLORS[i % COLORS.length], position: i, created_at: now() }));
      if (!isCloud) {
        setState((s) => ({ ...s, phase: 'ready', workspace: wsRow, me: meRow, members: [meRow], businesses: bizRows, tasks: [], updates: [] }));
        return;
      }
      const a = await supabase.from('workspaces').insert(wsRow);
      if (a.error) return setState((s) => ({ ...s, notice: a.error.message }));
      const b = await supabase.from('workspace_members').insert(meRow);
      if (b.error) return setState((s) => ({ ...s, notice: b.error.message }));
      if (bizRows.length) await supabase.from('businesses').insert(bizRows);
      await loadWorkspace(session);
    },

    addTask(fields) {
      const row = {
        id: uid(), workspace_id: ws().id, business_id: null, title: 'New task', status: 'next', priority: 'P3',
        due_date: null, due_time: null, assignee_id: me().id, requester_id: me().id, next_step: '', notes: '', steps: [],
        timer_started_at: null, time_spent_sec: 0, created_by: me().id, created_at: now(), updated_at: now(), completed_at: null,
        ...fields
      };
      write('tasks', 'insert', row);
      return row.id;
    },
    updateTask(id, patch) {
      const extra = {};
      if (patch.status === 'done') extra.completed_at = now();
      else if (patch.status) extra.completed_at = null;
      write('tasks', 'update', { id, ...patch, ...extra, updated_at: now() });
    },
    deleteTask(id) {
      ref.current.updates.filter((u) => u.task_id === id).forEach((u) => applyLocal('updates', 'delete', u));
      dropBoardsLocal((b) => b.scope === 'task' && b.ref_id === id);
      write('tasks', 'delete', { id });
    },
    addUpdate(taskId, body) {
      if (!body.trim()) return;
      write('updates', 'insert', { id: uid(), task_id: taskId, workspace_id: ws().id, member_id: me().id, body: body.trim(), created_at: now() });
    },

    addBusiness(name) {
      const list = ref.current.businesses;
      write('businesses', 'insert', { id: uid(), workspace_id: ws().id, name, color: COLORS[list.length % COLORS.length], position: list.length, created_at: now() });
    },
    updateBusiness(id, patch) { write('businesses', 'update', { id, ...patch }); },
    deleteBusiness(id) {
      dropBoardsLocal((b) => b.scope === 'business' && b.ref_id === id);
      ref.current.tasks.filter((t) => t.business_id === id).forEach((t) => applyLocal('tasks', 'upsert', { ...t, business_id: null }));
      write('businesses', 'delete', { id });
    },

    addMember({ name, email }) {
      const list = ref.current.members;
      write('members', 'insert', { id: uid(), workspace_id: ws().id, user_id: null, email: (email || '').trim().toLowerCase(), name, color: PERSON_COLORS[list.length % PERSON_COLORS.length], role: 'member', created_at: now() });
    },
    updateMember(id, patch) { write('members', 'update', { id, ...patch }); },
    removeMember(id) {
      ref.current.tasks.filter((t) => t.assignee_id === id).forEach((t) => applyLocal('tasks', 'upsert', { ...t, assignee_id: null }));
      write('members', 'delete', { id });
    },
    renameWorkspace(name) {
      setState((s) => ({ ...s, workspace: { ...s.workspace, name } }));
      if (isCloud) supabase.from('workspaces').update({ name }).eq('id', ws().id).then(() => {});
    },

    // ---------- GST (owner only) ----------
    async saveGstProfile(patch) {
      const row = { ...(ref.current.gstProfile || {}), ...patch, workspace_id: ws().id, updated_at: now() };
      setState((s) => ({ ...s, gstProfile: row }));
      if (isCloud) {
        const res = await supabase.from('gst_profile').upsert(row);
        if (res.error) setState((s) => ({ ...s, notice: 'Could not save GST setup: ' + res.error.message }));
      }
    },
    addGstEntry(fields) {
      const row = { id: uid(), workspace_id: ws().id, created_by: me().id, created_at: now(), updated_at: now(), ...fields };
      write('gstEntries', 'insert', row);
      return row.id;
    },
    updateGstEntry(id, patch) { write('gstEntries', 'update', { id, ...patch, updated_at: now() }); },
    async deleteGstEntry(id) {
      const e = ref.current.gstEntries.find((x) => x.id === id);
      write('gstEntries', 'delete', { id });
      if (e && e.attachment_path) await removeBill(e.attachment_path);
    },
    setFiling({ form, period, filed_on, arn, amount }) {
      const existing = ref.current.gstFilings.find((f) => f.form === form && f.period === period);
      if (existing) write('gstFilings', 'update', { id: existing.id, filed_on, arn, amount });
      else write('gstFilings', 'insert', { id: uid(), workspace_id: ws().id, form, period, filed_on, arn: arn || '', amount: amount || 0, created_at: now() });
    },
    removeFiling(id) { write('gstFilings', 'delete', { id }); },
    async uploadBill(entryId, file) {
      const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80);
      const path = ws().id + '/' + entryId + '/' + Date.now() + '-' + safe;
      if (isCloud) {
        const { error } = await supabase.storage.from(BILL_BUCKET).upload(path, file, { upsert: true, contentType: file.type || undefined });
        if (error) { setState((s) => ({ ...s, notice: 'Upload failed: ' + error.message })); return null; }
      } else {
        await idbPut(path, file);
      }
      const old = ref.current.gstEntries.find((x) => x.id === entryId);
      if (old && old.attachment_path && old.attachment_path !== path) removeBill(old.attachment_path);
      write('gstEntries', 'update', { id: entryId, attachment_path: path, attachment_name: file.name, updated_at: now() });
      return path;
    },
    async billUrl(path) {
      if (!path) return null;
      if (isCloud) { const { data } = await supabase.storage.from(BILL_BUCKET).createSignedUrl(path, 600); return data ? data.signedUrl : null; }
      const blob = await idbGet(path); return blob ? URL.createObjectURL(blob) : null;
    },

    // ---------- canvas boards ----------
    // The board that belongs to a task or a business; made the first time it's opened.
    ensureBoard({ scope, ref_id, title }) {
      const found = ref.current.boards.find((b) => b.scope === scope && b.ref_id === ref_id);
      if (found) return found.id;
      const row = { id: uid(), workspace_id: ws().id, scope, ref_id, parent_id: null, title: title || '', nodes: [], edges: [], updated_by: me().id, created_at: now(), updated_at: now() };
      write('boards', 'insert', row);
      return row.id;
    },
    // A board that opens from a box on another board.
    addChildBoard(parentId, title) {
      const row = { id: uid(), workspace_id: ws().id, scope: 'box', ref_id: null, parent_id: parentId, title: title || '', nodes: [], edges: [], updated_by: me().id, created_at: now(), updated_at: now() };
      write('boards', 'insert', row);
      return row.id;
    },
    saveBoard(id, patch) { write('boards', 'update', { id, ...patch, updated_by: me().id, updated_at: now() }); },
    deleteBoard(id) {
      dropBoardsLocal((b) => b.id === id, true);
      if (isCloud) supabase.from('boards').delete().eq('id', id).then((r) => { if (r.error) setState((s) => ({ ...s, notice: 'Could not delete board: ' + r.error.message })); });
    },

    // auth (cloud only)
    signInEmail: (email) => supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } }),
    signInGoogle: () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } }),
    signInPassword: (email, password) => supabase.auth.signInWithPassword({ email, password }),
    signUpPassword: (email, password) => supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } }),
    resetPassword: (email) => supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin }),
    async updatePassword(password) {
      const res = await supabase.auth.updateUser({ password });
      if (!res.error && recovering.current) {
        recovering.current = false;
        if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
        const { data } = await supabase.auth.getSession();
        if (data.session) loadWorkspace(data.session);
      }
      return res;
    },
    async signOut() {
      if (channelRef.current) { supabase.removeChannel(channelRef.current); channelRef.current = null; }
      await supabase.auth.signOut();
      setState((s) => ({ ...s, ...EMPTY, session: null, phase: 'signin' }));
    },

    // backup (both modes)
    exportJson() {
      const { workspace, members, businesses, tasks, updates, gstProfile, gstEntries, gstFilings, boards } = ref.current;
      return JSON.stringify({ app: 'empire-hq', version: 3, exported_at: now(), workspace, members, businesses, tasks, updates, gstProfile, gstEntries, gstFilings, boards }, null, 2);
    },
    importLocal(json) {
      const d = JSON.parse(json);
      if (isCloud || !d.workspace) throw new Error('Import works in this-device mode only.');
      const meRow = d.members.find((m) => m.role === 'owner') || d.members[0];
      setState((s) => ({ ...s, phase: 'ready', workspace: d.workspace, me: meRow, members: d.members, businesses: d.businesses, tasks: d.tasks, updates: d.updates,
        gstProfile: d.gstProfile || null, gstEntries: d.gstEntries || [], gstFilings: d.gstFilings || [], boards: d.boards || [] }));
    }
  };

  actions.localSummary = () => {
    if (!isCloud) return null;
    const d = readLocal();
    if (!d || !d.workspace) return null;
    try { if (localStorage.getItem(LOCAL_KEY + ':imported')) return null; } catch { /* ignore */ }
    return { tasks: (d.tasks || []).length, businesses: (d.businesses || []).length, gst: (d.gstEntries || []).length };
  };
  return { state, actions };
}

// ---------- bill files ----------
async function removeBill(path) {
  try {
    if (isCloud) await supabase.storage.from(BILL_BUCKET).remove([path]);
    else await idbDel(path);
  } catch { /* ignore */ }
}

// Tiny IndexedDB store for bill files in this-device mode (localStorage is too small for files).
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('empirehq-files', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbOp(mode, fn) {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode); const st = tx.objectStore('files'); const req = fn(st);
    tx.oncomplete = () => resolve(req && req.result); tx.onerror = () => reject(tx.error);
  });
}
const idbPut = (k, v) => idbOp('readwrite', (s) => s.put(v, k));
const idbGet = (k) => idbOp('readonly', (s) => s.get(k));
const idbDel = (k) => idbOp('readwrite', (s) => s.delete(k));
