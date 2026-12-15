// GST helpers for a regular-registered proprietorship: tax split, period summary, set-off,
// due-date calendar and health checks. Amounts in rupees (numbers, 2 decimals).

export const STATES = {
  '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana',
  '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland',
  '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
  '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman & Nicobar', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other territory', '96': 'Outside India (export / import)'
};
// QRMP GSTR-3B is due on the 22nd for these states, the 24th for everyone else.
const STATES_22 = new Set(['22', '23', '24', '26', '27', '29', '30', '31', '32', '33', '34', '35', '36', '37']);

export const KINDS = {
  sale: { label: 'Sale invoice', hint: 'You billed a client', side: 'out', sign: 1 },
  credit_note: { label: 'Credit note issued', hint: 'Refund / discount on your earlier invoice', side: 'out', sign: -1 },
  debit_note: { label: 'Debit note issued', hint: 'Extra charge on your earlier invoice', side: 'out', sign: 1 },
  purchase: { label: 'Purchase bill (with GST)', hint: 'A GST-registered vendor billed you', side: 'in', sign: 1 },
  expense: { label: 'Expense without GST', hint: 'Unregistered vendor / no GST on bill', side: 'in', sign: 1 },
  import_service: { label: 'Foreign service / software', hint: 'Claude, Meta, Vercel, Canva… billed from abroad (reverse charge)', side: 'rcm', sign: 1 },
  rcm: { label: 'Other reverse charge', hint: 'Rent from unregistered landlord, advocate, GTA…', side: 'rcm', sign: 1 },
  tcs: { label: 'Marketplace TCS credit', hint: 'TCS Amazon/Flipkart collected on your sales', side: 'tcs', sign: 1 }
};
export const RATES = [0, 5, 18, 40];
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const inr = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---- GSTIN check (format + check digit) ----
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function gstinValid(g) {
  g = (g || '').toUpperCase().trim();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) { const v = B36.indexOf(g[i]) * (i % 2 ? 2 : 1); sum += Math.floor(v / 36) + (v % 36); }
  return B36[(36 - (sum % 36)) % 36] === g[14];
}

// ---- Tax split for one entry ----
export function autoTax(e, profile) {
  const home = (profile && profile.state_code) || '09';
  const taxable = Number(e.taxable) || 0;
  const rate = Number(e.rate) || 0;
  if (e.kind === 'expense' || e.kind === 'tcs') return null; // no auto tax
  if (e.kind === 'import_service') return { igst: r2((taxable * rate) / 100), cgst: 0, sgst: 0 };
  if (e.supply_type === 'export' && e.with_lut !== false) return { igst: 0, cgst: 0, sgst: 0 };
  const other = e.party_state && e.party_state !== home;
  if (other) return { igst: r2((taxable * rate) / 100), cgst: 0, sgst: 0 };
  const half = r2((taxable * rate) / 200);
  return { igst: 0, cgst: half, sgst: half };
}

export function supplyType(e, profile) {
  if (e.party_state === '96') return 'export';
  if (e.party_gstin) return 'b2b';
  return 'b2c';
}

// ---- Periods ----
const pad = (n) => String(n).padStart(2, '0');
export const iso = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
const lastDay = (y, m) => new Date(y, m, 0).getDate();
export function fyOf(dateIso) { const [y, m] = dateIso.split('-').map(Number); return m >= 4 ? y : y - 1; }
export const fyLabel = (fy) => fy + '-' + String(fy + 1).slice(2);
export const shortFy = (fy) => String(fy).slice(2) + '-' + String(fy + 1).slice(2);
export function quarterOf(dateIso) {
  const [, m] = dateIso.split('-').map(Number); const fy = fyOf(dateIso);
  const q = m >= 4 && m <= 6 ? 1 : m <= 9 && m >= 7 ? 2 : m >= 10 ? 3 : 4;
  return { fy, q };
}
export function quarterRange(fy, q) {
  const startM = [4, 7, 10, 1][q - 1]; const y = q === 4 ? fy + 1 : fy;
  return { from: iso(y, startM, 1), to: iso(y, startM + 2, lastDay(y, startM + 2)), months: [0, 1, 2].map((i) => ({ y, m: startM + i })) };
}
export const monthRange = (y, m) => ({ from: iso(y, m, 1), to: iso(y, m, lastDay(y, m)) });
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const quarterName = (fy, q) => ['Apr–Jun', 'Jul–Sep', 'Oct–Dec', 'Jan–Mar'][q - 1] + ' ' + (q === 4 ? fy + 1 : fy) + ' (Q' + q + ' FY ' + fyLabel(fy) + ')';

// ---- Summary of a period: output tax, ITC, RCM, set-off, cash to pay ----
export function summarize(entries, from, to, opts = {}) {
  const inP = entries.filter((e) => e.doc_date >= from && e.doc_date <= to);
  const z = () => ({ igst: 0, cgst: 0, sgst: 0 });
  const add = (a, e, s = 1) => { a.igst += s * (Number(e.igst) || 0); a.cgst += s * (Number(e.cgst) || 0); a.sgst += s * (Number(e.sgst) || 0); };
  const out = z(), rcm = z(), itc = z(), tcs = z();
  const t = { b2b: 0, b2c: 0, export: 0, nil: 0, cn: 0, dn: 0, purchases: 0, expenses: 0, imports: 0, itcPending: 0 };
  inP.forEach((e) => {
    const k = KINDS[e.kind]; if (!k) return;
    const val = Number(e.taxable) || 0;
    if (k.side === 'out') {
      add(out, e, k.sign);
      if (e.kind === 'credit_note') t.cn += val; else if (e.kind === 'debit_note') t.dn += val;
      else if (e.supply_type === 'export') t.export += val;
      else if (Number(e.rate) === 0) t.nil += val;
      else t[e.supply_type === 'b2b' ? 'b2b' : 'b2c'] += val;
    } else if (k.side === 'in') {
      if (e.kind === 'expense') t.expenses += val; else t.purchases += val;
      if (e.kind === 'purchase' && e.itc === 'eligible') { if (!opts.only2b || e.in_2b) add(itc, e); else t.itcPending += (Number(e.igst) || 0) + (Number(e.cgst) || 0) + (Number(e.sgst) || 0); }
    } else if (k.side === 'rcm') {
      add(rcm, e); if (e.kind === 'import_service') t.imports += val;
      if (e.itc !== 'ineligible') add(itc, e);
    } else if (k.side === 'tcs') add(tcs, e);
  });
  // Set-off (Sections 49, 49A): IGST credit first (IGST → CGST → SGST), then CGST (CGST → IGST), then SGST (SGST → IGST).
  const liab = { ...out }; const cr = { ...itc }; const used = z();
  const use = (from, to) => { const x = Math.max(0, Math.min(cr[from], liab[to])); cr[from] -= x; liab[to] -= x; used[from] += x; };
  ['igst', 'cgst', 'sgst'].forEach((h) => use('igst', h));
  use('cgst', 'cgst'); use('cgst', 'igst');
  use('sgst', 'sgst'); use('sgst', 'igst');
  ['igst', 'cgst', 'sgst'].forEach((h) => { liab[h] = Math.max(0, liab[h]); });
  // RCM can't be paid from ITC: it is paid in cash.
  const cash = { igst: liab.igst + rcm.igst, cgst: liab.cgst + rcm.cgst, sgst: liab.sgst + rcm.sgst };
  const afterTcs = { igst: Math.max(0, cash.igst - tcs.igst), cgst: Math.max(0, cash.cgst - tcs.cgst), sgst: Math.max(0, cash.sgst - tcs.sgst) };
  const sum = (o) => r2(o.igst + o.cgst + o.sgst);
  return { entries: inP, out, rcm, itc, tcs, used, carry: cr, cash, afterTcs, totals: t,
    outTotal: sum(out), rcmTotal: sum(rcm), itcTotal: sum(itc), cashTotal: sum(cash), payTotal: sum(afterTcs), carryTotal: sum(cr), tcsTotal: sum(tcs) };
}

// ---- Due-date calendar ----
export function dueCalendar(profile, today = new Date()) {
  const start = (profile && profile.liability_date) || '2026-03-01';
  const qrmp = !profile || profile.filing !== 'monthly';
  const g3b = STATES_22.has((profile && profile.state_code) || '09') ? 22 : 24;
  const items = [];
  const [sy, sm] = start.split('-').map(Number);
  const end = new Date(today.getFullYear(), today.getMonth() + 7, 1);
  for (let d = new Date(sy, sm - 1, 1); d < end; d.setMonth(d.getMonth() + 1)) {
    const y = d.getFullYear(), m = d.getMonth() + 1;
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    const label = MONTHS[m - 1] + ' ' + y;
    if (!qrmp) {
      items.push({ form: 'GSTR-1', period: y + '-' + pad(m), label: 'GSTR-1 for ' + label, due: iso(ny, nm, 11), what: 'Invoice-wise sales return' });
      items.push({ form: 'GSTR-3B', period: y + '-' + pad(m), label: 'GSTR-3B for ' + label, due: iso(ny, nm, 20), what: 'Summary return + pay tax' });
    } else {
      const { fy, q } = quarterOf(iso(y, m, 1));
      const qr = quarterRange(fy, q);
      const isLast = m === qr.months[2].m;
      if (!isLast && iso(y, m, 1) >= iso(sy, sm, 1)) {
        items.push({ form: 'PMT-06', period: y + '-' + pad(m), label: 'PMT-06 tax payment for ' + label, due: iso(ny, nm, 25), what: 'Pay this month\'s tax (skip if nothing is payable)' });
        items.push({ form: 'IFF', period: y + '-' + pad(m), label: 'IFF (optional) for ' + label, due: iso(ny, nm, 13), what: 'Upload B2B invoices early so clients get credit', optional: true });
      }
      if (isLast) {
        const per = 'FY' + fy + '-Q' + q;
        items.push({ form: 'GSTR-1', period: per, label: 'GSTR-1 for ' + quarterName(fy, q), due: iso(ny, nm, 13), what: 'Invoice-wise sales return for the quarter' });
        items.push({ form: 'GSTR-3B', period: per, label: 'GSTR-3B for ' + quarterName(fy, q), due: iso(ny, nm, g3b), what: 'Summary return + pay the quarter\'s balance tax' });
      }
    }
    if (m === 3) {
      items.push({ form: 'LUT', period: 'FY' + y, label: 'LUT (RFD-11) for FY ' + fyLabel(y), due: iso(y, 3, 31), what: 'Only if you bill foreign clients: lets you export without IGST', optional: !profile || !profile.exports });
    }
    if (m === 12) {
      const fy = y - 1;
      if (iso(fy + 1, 3, 31) >= start) items.push({ form: 'GSTR-9', period: 'FY' + fy, label: 'GSTR-9 annual return FY ' + fyLabel(fy), due: iso(y, 12, 31), what: 'Optional if turnover is ₹2 crore or less', optional: true });
    }
  }
  return items.sort((a, b) => a.due.localeCompare(b.due));
}

// ---- Health checks: things that can cost money or cause notices ----
export function healthChecks(entries, profile, filings, todayIso) {
  const out = [];
  const sales = entries.filter((e) => e.kind === 'sale');
  const nums = {};
  sales.forEach((e) => { if (!e.doc_no) return; nums[e.doc_no] = (nums[e.doc_no] || 0) + 1; });
  Object.entries(nums).filter(([, c]) => c > 1).forEach(([n]) => out.push({ level: 'bad', text: `Invoice number ${n} is used more than once. Every sale invoice needs a unique serial number.` }));
  sales.filter((e) => !e.doc_no).forEach((e) => out.push({ level: 'bad', text: `Sale to ${e.party_name || 'a client'} on ${e.doc_date} has no invoice number.`, id: e.id }));
  entries.filter((e) => e.party_gstin && !gstinValid(e.party_gstin)).forEach((e) => out.push({ level: 'bad', text: `GSTIN "${e.party_gstin}" for ${e.party_name || 'a party'} doesn't look valid. Check it on the GST portal.`, id: e.id }));
  const exports = sales.filter((e) => e.supply_type === 'export');
  if (exports.length) {
    const fys = new Set(exports.map((e) => fyOf(e.doc_date)));
    fys.forEach((fy) => { if (!(profile && profile.lut_fy === fyLabel(fy))) out.push({ level: 'bad', text: `You have export invoices in FY ${fyLabel(fy)} but no LUT recorded for that year. Without an LUT, IGST must be paid on exports. Add your LUT ARN in Setup.` }); });
    exports.filter((e) => !e.notes || !/firc|brc|swift|bank|paypal|wise|payoneer|skydo/i.test(e.notes)).slice(0, 3).forEach((e) => out.push({ level: 'warn', text: `Export invoice ${e.doc_no || ''} (${e.party_name || ''}): keep proof the money came in foreign currency (FIRC / e-BRC / bank advice). Note it in the entry.`, id: e.id }));
  }
  entries.filter((e) => e.kind === 'purchase' && e.itc === 'eligible' && !e.party_gstin).forEach((e) => out.push({ level: 'warn', text: `Purchase from ${e.party_name || 'a vendor'} (${e.doc_date}) claims credit but has no vendor GSTIN. Credit needs a proper tax invoice with GSTIN.`, id: e.id }));
  entries.filter((e) => e.kind === 'purchase' && e.itc === 'eligible' && !e.in_2b).forEach((e) => out.push({ level: 'warn', text: `${e.party_name || 'Vendor'} bill ${e.doc_no || ''} (${e.doc_date}) isn't ticked as showing in GSTR-2B / IMS. Don't claim it until it shows there.`, id: e.id }));
  const t = new Date(todayIso);
  entries.filter((e) => e.kind === 'purchase' && e.itc === 'eligible' && !e.paid).forEach((e) => {
    const days = Math.round((t - new Date(e.doc_date)) / 86400000);
    if (days > 150) out.push({ level: days > 180 ? 'bad' : 'warn', text: `${e.party_name || 'Vendor'} bill ${e.doc_no || ''} is unpaid for ${days} days. If not paid within 180 days, its credit must be reversed.`, id: e.id });
  });
  entries.filter((e) => e.kind !== 'tcs' && !e.attachment_path).slice(0, 5).forEach((e) => out.push({ level: 'info', text: `${KINDS[e.kind].label} ${e.doc_no || ''} (${e.party_name || ''}, ${e.doc_date}) has no file attached. Keep a copy of every bill.`, id: e.id }));
  if (!profile || !profile.gstin) out.push({ level: 'warn', text: 'Add your GSTIN and filing type in Setup so due dates and tax split are right.' });
  // PMT-06 is only needed when tax is payable, so it never raises an alarm here.
  const cal = dueCalendar(profile, t).filter((c) => !c.optional && c.form !== 'PMT-06' && c.due < todayIso && !filings.some((f) => f.form === c.form && f.period === c.period));
  if (cal.length > 2) out.push({ level: 'bad', text: `${cal.length} returns that were due (oldest: ${cal[0].label}, due ${cal[0].due}) aren't marked filed. If they are filed, mark them in Due dates with the ARN. If not, file them now: late fees add up daily.` });
  else cal.forEach((c) => out.push({ level: 'bad', text: `${c.label} was due ${c.due} and isn't marked filed. File it (late fee runs daily) or mark it filed with the ARN.` }));
  return out;
}

export function nextInvoiceNo(entries, profile) {
  const prefix = (profile && profile.invoice_prefix) || 'DE/';
  const fy = fyOf(new Date().toISOString().slice(0, 10));
  const full = prefix + shortFy(fy) + '/';
  const nums = entries.filter((e) => e.kind === 'sale' && (e.doc_no || '').startsWith(full)).map((e) => parseInt(e.doc_no.slice(full.length), 10)).filter((n) => !isNaN(n));
  return full + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');
}

export function toCsv(entries, businesses) {
  const cols = ['doc_date', 'kind', 'doc_no', 'party_name', 'party_gstin', 'party_state', 'supply_type', 'business', 'description', 'sac_hsn', 'taxable', 'rate', 'igst', 'cgst', 'sgst', 'total', 'itc', 'in_2b', 'paid', 'paid_on', 'notes'];
  const esc = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = entries.map((e) => {
    const b = businesses.find((x) => x.id === e.business_id);
    const total = r2((Number(e.taxable) || 0) + (Number(e.igst) || 0) + (Number(e.cgst) || 0) + (Number(e.sgst) || 0));
    return cols.map((c) => esc(c === 'business' ? (b ? b.name : '') : c === 'kind' ? KINDS[e.kind].label : c === 'total' ? total : c === 'party_state' ? (STATES[e.party_state] || '') : e[c])).join(',');
  });
  return [cols.join(','), ...rows].join('\n');
}

// Prompt for reading a bill with Claude (no API): user attaches the bill in Claude and pastes the JSON back.
export const READ_BILL_PROMPT = `I'm attaching a bill/invoice. Read it and reply with ONLY this JSON (no other text). Use null when a field isn't on the bill.
{"kind": "purchase | expense | import_service | sale", "doc_date": "YYYY-MM-DD", "doc_no": "", "party_name": "seller's name if I am the buyer, buyer's name if I am the seller", "party_gstin": "", "party_state_code": "2-digit GST state code, or 96 if foreign", "description": "", "sac_hsn": "", "taxable": 0, "rate": 18, "igst": 0, "cgst": 0, "sgst": 0}
My GSTIN starts with 09 (Uttar Pradesh). Use "import_service" for foreign software/ads billed from outside India without Indian GST, and "expense" if the bill has no GST.`;
