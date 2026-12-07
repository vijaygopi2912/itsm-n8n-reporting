// The agent recommends. This code makes the final decision.
const rows = $('Extract Rows').all().map(i => i.json);
const a = $input.first().json;
const raw = Array.isArray(a.intermediateSteps) ? a.intermediateSteps : [];
const steps = raw.map(s => ({ tool: (s.action || {}).tool, input: (s.action || {}).toolInput || {}, seen: typeof s.observation === 'string' ? s.observation : JSON.stringify(s.observation) }));
let said = null;
if (typeof a.output === 'string') { const x = a.output.indexOf('{'), y = a.output.lastIndexOf('}'); try { said = JSON.parse(a.output.slice(x, y + 1)); } catch (e) {} }
const tested = steps.filter(s => s.tool === 'test_cleaning_plan');
const aiWorked = !!(said && ['publish', 'needs_review'].includes(said.decision) && tested.length);
const plan = aiWorked ? tested[tested.length - 1].input : defaultPlan(rows);
const r = applyPlan(rows, plan);
const reasons = [...r.blocking];
if (aiWorked && said.decision === 'needs_review') reasons.push('The agent asked for a person to check this file');
if (!aiWorked && reasons.length) reasons.unshift((a.error ? 'The AI service could not be reached or reached its limit' : 'The AI did not give a usable answer') + ', and this file does not pass the standard rules on its own. The file may be fine: put it back in Inbox to try again. The points below are from the standard rules only.');
const summary = aiWorked ? [String(said.summary || ''), ...(Array.isArray(said.findings) ? said.findings.map(f => '- ' + f) : [])].filter(Boolean).join('\n') : '';
const nums = t => (t.replace(/\b(P[1-4]|[A-Z]{2,5}\d+)\b/g, ' ').match(/\d+(?:\.\d+)?/g) || []).map(Number);
const known = new Set(nums(steps.map(s => s.seen).join(' ') + ' ' + JSON.stringify(metrics(r.clean)) + ' ' + JSON.stringify(r.log)));
const describe = s => {
  if (s.tool === 'inspect_file') return 'Inspected the columns and values';
  if (s.tool === 'test_cleaning_plan') return 'Tested a cleaning plan: ' + (/passed\\*":\s*true/.test(s.seen) ? 'passed' : 'problems found');
  if (s.tool === 'analyse_incidents') return `Looked at incidents by ${s.input.group_by}` + (s.input.filter_column && s.input.filter_column !== 'NONE' ? ` where ${s.input.filter_column} is ${s.input.filter_value}` : '');
  return String(s.tool);
};
const result = {
  decision: reasons.length ? 'review' : 'publish', reasons, warnings: r.warnings, log: r.log, metrics: metrics(r.clean), plan,
  ai: { used: aiWorked, recommended: said && said.decision, summary, steps: steps.map(describe), error: a.error ? String(a.error.message || a.error).slice(0, 300) : null, unverified_numbers: [...new Set(nums(summary).filter(n => !known.has(n)).map(String))] },
  columns: REQUIRED, rows: r.clean,
};
return [{ json: result }];
