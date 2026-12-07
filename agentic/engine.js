// Shared cleaning engine. build.js copies this into every n8n code node that needs it.
// The AI only proposes a plan (column names and value spellings). This code applies and checks it.
const REQUIRED = ['Incident_ID', 'Opened_Date', 'Resolved_Date', 'Priority', 'Category', 'Assignment_Group', 'Assignee', 'Status', 'Caller_Location', 'SLA_Target_Hrs', 'Short_Description'];
const ALLOWED = { Priority: ['P1', 'P2', 'P3', 'P4'], Status: ['Open', 'In Progress', 'Resolved', 'Closed'] };
// Wordings the agent may translate. Anything else needs a person.
const KNOWN = {
  Priority: { P1: ['critical', 'highest', 'sev1', 'severity1', '1', 'priority1', '1critical', 'p1critical'], P2: ['high', 'sev2', 'severity2', '2', 'priority2', '2high', 'p2high'], P3: ['medium', 'moderate', 'normal', 'sev3', 'severity3', '3', 'priority3', '3medium', '3moderate', 'p3medium', 'p3moderate'], P4: ['low', 'lowest', 'minor', 'sev4', 'severity4', '4', 'priority4', '4low', 'p4low'] },
  Status: { Open: ['new', 'opened', 'logged', 'registered'], 'In Progress': ['workinprogress', 'wip', 'inprogress', 'active', 'ongoing', 'assigned'], Resolved: ['fixed', 'solved', 'resolved', 'restored'], Closed: ['close', 'completed', 'complete', 'done', 'closed'] },
};
const squash = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const distance = (a, b) => { let p = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; } return p[b.length]; };
const MAPPABLE = ['Priority', 'Status', 'Category', 'Assignment_Group', 'Caller_Location'];
const PRIVATE = /assignee|assigned|owner|engineer|technician|agent|resolver|caller(?!.*(loc|city|site))|requester|user|name|e-?mail|phone|contact/i;
const FREE_TEXT = /desc|summary|comment|note|title/i;
const blank = v => v === null || v === undefined || String(v).trim() === '';
const norm = s => String(s).trim().replace(/\s+/g, ' ');
const key = s => norm(s).toLowerCase();
const title = s => norm(s).toLowerCase().replace(/(^|[\s\-\/])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const pad = n => String(n).padStart(2, '0');

function headersOf(rows) {
  const s = new Set();
  for (const r of rows) for (const k of Object.keys(r)) s.add(k);
  return [...s];
}

// Returns 'YYYY-MM-DD HH:mm', '' for blank, or null when it cannot be read.
function parseDate(v, order) {
  if (blank(v)) return '';
  if (typeof v === 'number') {
    if (v < 36526 || v > 73051) return null; // years 2000 to 2100
    return new Date(Math.round((v - 25569) * 1440) * 60000).toISOString().slice(0, 16).replace('T', ' ');
  }
  const s = norm(v); let y, m, d, rest;
  let x = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(.*)$/);
  if (x) { y = +x[1]; m = +x[2]; d = +x[3]; rest = x[4]; }
  else {
    x = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})(.*)$/);
    if (x) {
      if (order !== 'DMY' && order !== 'MDY') return null;
      [d, m] = order === 'MDY' ? [+x[2], +x[1]] : [+x[1], +x[2]]; y = +x[3]; rest = x[4];
    } else {
      x = s.match(/^(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*[- ,]+(\d{4})(.*)$/);
      if (!x) return null;
      d = +x[1]; m = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(x[2].toLowerCase()) + 1; y = +x[3]; rest = x[4];
    }
  }
  let hh = 0, mm = 0; rest = (rest || '').trim().replace(/^T/, '');
  if (rest) {
    const t = rest.match(/^(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?Z?$/i);
    if (!t) return null;
    hh = +t[1]; mm = +t[2];
    if (t[3]) { if (hh < 1 || hh > 12) return null; hh = hh % 12 + (/pm/i.test(t[3]) ? 12 : 0); }
  }
  const c = new Date(Date.UTC(y, m - 1, d, hh, mm));
  if (y < 2000 || y > 2100 || c.getUTCMonth() !== m - 1 || c.getUTCDate() !== d || hh > 23 || mm > 59) return null;
  return `${y}-${pad(m)}-${pad(d)} ${pad(hh)}:${pad(mm)}`;
}

function defaultPlan(rows) {
  const h = headersOf(rows);
  return { column_map: REQUIRED.filter(c => h.includes(c)).map(c => ({ raw: c, standard: c })), value_map: [], date_order: 'NONE' };
}

// What the agent sees. No row data, no names of people, no free text.
function profile(rows) {
  const out = { rows: rows.length, standard_columns: REQUIRED, allowed_values: ALLOWED, columns: [] };
  for (const h of headersOf(rows)) {
    const vals = rows.map(r => r[h]).filter(v => !blank(v));
    const c = { name: h, blanks: rows.length - vals.length };
    const counts = {}, first = {}; // spacing and capitals are fixed by code, so the agent does not need to see them
    for (const v of vals) { const k = key(v); first[k] = first[k] || norm(v); counts[first[k]] = (counts[first[k]] || 0) + 1; }
    const distinct = Object.keys(counts).length; c.distinct = distinct;
    const nums = vals.filter(v => typeof v === 'number').length;
    const datey = vals.filter(v => typeof v === 'string' && /^\d{1,4}[-\/.]\d{1,2}[-\/.]\d{1,4}|^\d{1,2}[- ][A-Za-z]{3}/.test(v.trim()));
    if (datey.length > vals.length * 0.3) {
      c.kind = 'text dates'; c.samples = datey.slice(0, 4);
      const ab = datey.map(v => v.trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{4}/)).filter(Boolean);
      c.first_number_max = Math.max(0, ...ab.map(x => +x[1])); c.second_number_max = Math.max(0, ...ab.map(x => +x[2]));
    } else if (nums > vals.length * 0.8 && vals.every(v => typeof v !== 'number' || v > 36526) && distinct > 10) c.kind = 'Excel date numbers (converted automatically)';
    else if (PRIVATE.test(h)) c.kind = 'people or contact details (values hidden)';
    else if (FREE_TEXT.test(h)) c.kind = 'free text (values hidden)';
    else if (distinct <= 30) { c.kind = 'category'; c.values = counts; }
    else { c.kind = nums ? 'number' : 'identifier or other text (values hidden)'; if (/^[A-Z]{2,5}\d+$/.test(String(vals[0]))) c.pattern = String(vals[0]).replace(/\d/g, '9'); }
    out.columns.push(c);
  }
  return out;
}

function applyPlan(rows, plan) {
  plan = plan || {};
  const blocking = [], warnings = [], headers = headersOf(rows), from = {}, usedRaw = new Set();
  for (const m of Array.isArray(plan.column_map) ? plan.column_map : []) {
    if (!m || !REQUIRED.includes(m.standard)) { blocking.push(`Unknown standard column "${m && m.standard}"`); continue; }
    if (!headers.includes(m.raw)) { blocking.push(`Column "${m.raw}" is not in the file`); continue; }
    if (from[m.standard] || usedRaw.has(m.raw)) { blocking.push(`Column "${m.raw}" or "${m.standard}" is mapped twice`); continue; }
    from[m.standard] = m.raw; usedRaw.add(m.raw);
  }
  const missing = REQUIRED.filter(c => !from[c]);
  if (missing.length) blocking.push(`Missing standard columns: ${missing.join(', ')}`);
  const vmap = {};
  for (const m of Array.isArray(plan.value_map) ? plan.value_map : []) {
    if (!m || !MAPPABLE.includes(m.column) || blank(m.raw) || blank(m.clean)) { blocking.push(`Value change not allowed: ${JSON.stringify(m)}`); continue; }
    if (ALLOWED[m.column] && !ALLOWED[m.column].includes(m.clean)) { blocking.push(`"${m.clean}" is not an allowed ${m.column}`); continue; }
    const x = squash(m.raw), y = squash(m.clean), close = distance(x, y) <= (y.length >= 5 ? 2 : 1);
    if (KNOWN[m.column] && x !== y && !KNOWN[m.column][m.clean].includes(x) && !(m.column === 'Status' && close)) { blocking.push(`${m.column} "${m.raw}" has no agreed meaning, so a person must decide. Do not map it.`); continue; }
    if (!KNOWN[m.column] && !close) warnings.push(`Please check: the agent changed ${m.column} "${m.raw}" to "${m.clean}"`);
    (vmap[m.column] = vmap[m.column] || {})[key(m.raw)] = norm(m.clean);
  }
  const log = { rows_in: rows.length, duplicates_removed: 0, text_fixed: 0, values_mapped: 0, blanks_filled: 0, dates_converted: 0 };
  const seen = {}, clean = [], bad = { Priority: {}, Status: {} };
  let noId = 0, badDates = 0, conflict = 0, badSla = 0;
  for (const r of rows) {
    const o = {}, n = { text: 0, map: 0, fill: 0, date: 0, badDate: 0, badSla: 0 }, invalid = [];
    for (const c of REQUIRED) {
      const v = from[c] ? r[from[c]] : null;
      if (c === 'Opened_Date' || c === 'Resolved_Date') {
        const p = parseDate(v, plan.date_order);
        if (p === null) { n.badDate++; o[c] = String(v); } else { o[c] = p; if (p && p !== v) n.date++; }
      } else if (c === 'SLA_Target_Hrs') {
        const x = blank(v) ? NaN : Number(v);
        if (!(x > 0)) { n.badSla++; o[c] = blank(v) ? '' : v; } else o[c] = x;
      } else if (blank(v)) {
        o[c] = '';
        if (c === 'Assignee' || c === 'Assignment_Group') { o[c] = 'Unassigned'; n.fill++; }
        else if (ALLOWED[c]) invalid.push([c, '(blank)']);
      } else {
        let s = norm(v); const hit = vmap[c] && vmap[c][key(s)];
        if (hit) { if (hit !== s) n.map++; s = hit; }
        else {
          if (c === 'Priority') s = s.toUpperCase();
          else if (c === 'Status') s = ALLOWED.Status.find(a => key(a) === key(s)) || s;
          else if (c === 'Category' || c === 'Caller_Location') s = title(s);
          if (s !== String(v)) n.text++;
        }
        if (ALLOWED[c] && !ALLOWED[c].includes(s)) invalid.push([c, s]);
        o[c] = s;
      }
    }
    if (!o.Incident_ID) noId++;
    else if (seen[o.Incident_ID]) {
      log.duplicates_removed++;
      if (JSON.stringify(seen[o.Incident_ID]) !== JSON.stringify(o)) conflict++;
      continue;
    } else seen[o.Incident_ID] = o;
    log.text_fixed += n.text; log.values_mapped += n.map; log.blanks_filled += n.fill; log.dates_converted += n.date; badDates += n.badDate; badSla += n.badSla;
    for (const [c, s] of invalid) bad[c][s] = (bad[c][s] || 0) + 1;
    clean.push(o);
  }
  log.rows_out = clean.length;
  if (!rows.length) blocking.push('The file has no rows');
  if (noId) blocking.push(`${noId} rows have no incident ID`);
  if (conflict) blocking.push(`${conflict} repeated incident IDs have different details, so a person must choose which is right`);
  for (const c of ['Priority', 'Status']) if (from[c] && Object.keys(bad[c]).length) blocking.push(`${c} values not recognised: ${JSON.stringify(bad[c])}`);
  const parts = rows.flatMap(r => ['Opened_Date', 'Resolved_Date'].map(c => from[c] && typeof r[from[c]] === 'string' && r[from[c]].trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{4}/))).filter(Boolean);
  if (parts.length && !parts.some(x => +x[1] > 12 || +x[2] > 12)) blocking.push('Dates are ambiguous: nothing shows whether the day or the month comes first, so a person must confirm');
  if (badDates) blocking.push(`${badDates} dates could not be read with date_order ${plan.date_order || 'NONE'}`);
  const back = clean.filter(o => o.Resolved_Date && o.Opened_Date && o.Resolved_Date < o.Opened_Date).length;
  if (back) (back > clean.length * 0.02 ? blocking : warnings).push(`${back} incidents are resolved before they were opened`);
  const noOpen = clean.filter(o => !o.Opened_Date).length; if (from.Opened_Date && noOpen) blocking.push(`${noOpen} incidents have no opened date`);
  const noRes = clean.filter(o => ['Closed', 'Resolved'].includes(o.Status) && !o.Resolved_Date).length; if (noRes) warnings.push(`${noRes} closed or resolved incidents have no resolved date`);
  const openRes = clean.filter(o => ['Open', 'In Progress'].includes(o.Status) && o.Resolved_Date).length; if (openRes) warnings.push(`${openRes} open incidents have a resolved date`);
  if (badSla) warnings.push(`${badSla} incidents have no usable SLA target`);
  return { clean, log, blocking, warnings };
}

const hours = o => (Date.parse(o.Resolved_Date.replace(' ', 'T') + 'Z') - Date.parse(o.Opened_Date.replace(' ', 'T') + 'Z')) / 3600000;
function metrics(list) {
  const done = list.filter(o => o.Resolved_Date && o.Opened_Date && hours(o) >= 0), sla = done.filter(o => o.SLA_Target_Hrs > 0), late = sla.filter(o => hours(o) > o.SLA_Target_Hrs);
  return {
    incidents: list.length, open_or_in_progress: list.filter(o => ['Open', 'In Progress'].includes(o.Status)).length,
    p1: list.filter(o => o.Priority === 'P1').length, unassigned: list.filter(o => o.Assignee === 'Unassigned').length,
    resolved_with_sla: sla.length, sla_missed: late.length, sla_missed_percent: sla.length ? Math.round(late.length / sla.length * 100) : null,
    average_resolution_hours: done.length ? Math.round(done.reduce((a, o) => a + hours(o), 0) / done.length * 10) / 10 : null,
  };
}
const GROUPS = ['Priority', 'Category', 'Assignment_Group', 'Status', 'Caller_Location', 'Opened_Day'];
function analyse(clean, groupBy, filterColumn, filterValue) {
  if (!GROUPS.includes(groupBy)) return { error: `group_by must be one of ${GROUPS.join(', ')}` };
  const get = (o, g) => g === 'Opened_Day' ? (o.Opened_Date || '').slice(0, 10) : o[g];
  let list = clean;
  if (filterColumn && filterColumn !== 'NONE') {
    if (!GROUPS.includes(filterColumn)) return { error: `filter_column must be NONE or one of ${GROUPS.join(', ')}` };
    list = clean.filter(o => key(get(o, filterColumn) || '') === key(filterValue || ''));
  }
  const g = {}; for (const o of list) (g[get(o, groupBy) || '(blank)'] = g[get(o, groupBy) || '(blank)'] || []).push(o);
  return { total: metrics(list), groups: Object.entries(g).sort((a, b) => b[1].length - a[1].length).slice(0, 12).map(([k, v]) => ({ group: k, ...metrics(v) })) };
}
