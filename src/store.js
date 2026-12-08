// Data layer. Two modes:
//  - cloud: Supabase (login, sync across phone + laptop, team members, realtime)
//  - local: no keys configured -> everything saved in this browser only
import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@supabase/supabase-js';
import { uid, COLORS, PERSON_COLORS } from './logic.js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const isCloud = Boolean(URL && KEY);
export const supabase = isCloud ? createClient(URL, KEY) : null;

const LOCAL_KEY = 'empirehq:local:v1';
const TABLE = { tasks: 'tasks', updates: 'task_updates', businesses: 'businesses', members: 'workspace_members' };
const EMPTY = { workspace: null, me: null, members: [], businesses: [], tasks: [], updates: [] };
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
    if (!mine || !mine.length) return setState((s) => ({ ...s, ...EMPTY, session, phase: 'onboarding' }));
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
    setState((s) => ({
      ...s, session, phase: 'ready', error: null,
      workspace: ws.data, members: members.data, businesses: businesses.data, tasks: tasks.data,
      updates: updates.data.reverse(), me: members.data.find((m) => m.user_id === userId)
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
      if (event === 'SIGNED_IN' && session && ref.current.phase !== 'ready') loadWorkspace(session);
      if (event === 'SIGNED_OUT') setState((s) => ({ ...s, ...EMPTY, session: null, phase: 'signin' }));
    });
    return () => { active = false; sub.subscription.unsubscribe(); if (channelRef.current) supabase.removeChannel(channelRef.current); };
  }, [loadWorkspace]);

  // Save local mode on every change.
  useEffect(() => {
    if (!isCloud && state.phase === 'ready') {
      const { workspace, me, members, businesses, tasks, updates } = state;
      writeLocal({ workspace, me, members, businesses, tasks, updates });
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

  const actions = {
    clearNotice: () => setState((s) => ({ ...s, notice: null })),

    async createWorkspace({ name, myName, businessNames }) {
      const wsId = uid();
      const session = ref.current.session;
      const meRow = { id: uid(), workspace_id: wsId, user_id: session ? session.user.id : null, email: session ? (session.user.email || '').toLowerCase() : '',
        name: myName || 'Me', color: PERSON_COLORS[0], role: 'owner', created_at: now() };
      const bizRows = businessNames.filter(Boolean).map((n, i) => ({ id: uid(), workspace_id: wsId, name: n, color: COLORS[i % COLORS.length], position: i, created_at: now() }));
      const wsRow = { id: wsId, name: name || 'My HQ', owner_id: session ? session.user.id : null, created_at: now() };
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

    // auth (cloud only)
    signInEmail: (email) => supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } }),
    signInGoogle: () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } }),
    signOut: () => supabase.auth.signOut(),

    // backup (both modes)
    exportJson() {
      const { workspace, members, businesses, tasks, updates } = ref.current;
      return JSON.stringify({ app: 'empire-hq', version: 1, exported_at: now(), workspace, members, businesses, tasks, updates }, null, 2);
    },
    importLocal(json) {
      const d = JSON.parse(json);
      if (isCloud || !d.workspace) throw new Error('Import works in this-device mode only.');
      const meRow = d.members.find((m) => m.role === 'owner') || d.members[0];
      setState((s) => ({ ...s, phase: 'ready', workspace: d.workspace, me: meRow, members: d.members, businesses: d.businesses, tasks: d.tasks, updates: d.updates }));
    }
  };

  return { state, actions };
}
