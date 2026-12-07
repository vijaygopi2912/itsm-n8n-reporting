const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [, , out, test, model] = process.argv;
const here = f => fs.readFileSync(path.join(__dirname, f), 'utf8'), engine = here('engine.js');
const PY = 'python C:/Users/YOUR_USERNAME/n8n-scripts/agentic/agentic.py';
const uid = n => crypto.createHash('md5').update('agentic' + n).digest('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
const nodes = []; const add = (name, type, v, x, y, parameters, extra = {}) => nodes.push({ id: uid(name), name, type, typeVersion: v, position: [x, y], parameters, ...extra });
const str = (description, e) => ({ type: 'string', description, ...(e ? { enum: e } : {}) });
const planProps = {
  column_map: { type: 'array', description: 'One entry per standard column', items: { type: 'object', properties: { raw: str('Exact column name in the file'), standard: str('Standard column name') }, required: ['raw', 'standard'] } },
  value_map: { type: 'array', description: 'Spelling or wording changes. Empty array if none.', items: { type: 'object', properties: { column: str('Standard column', ['Priority', 'Status', 'Category', 'Assignment_Group', 'Caller_Location']), raw: str('Value in the file'), clean: str('Corrected value') }, required: ['column', 'raw', 'clean'] } },
  date_order: str('Order of text dates such as 03/11/2026. NONE if there are no such dates.', ['DMY', 'MDY', 'NONE']),
};
const planReq = ['column_map', 'value_map', 'date_order'];
const tool = (name, x, description, js, props, required) => add(name, '@n8n/n8n-nodes-langchain.toolCode', 1.3, x, 260, { description, jsCode: `${engine}\nconst rows = $('Extract Rows').all().map(i => i.json);\n${js}`, specifyInputSchema: true, schemaType: 'manual', inputSchema: JSON.stringify({ type: 'object', properties: props, required }) });
if (test) add('Schedule Trigger', 'n8n-nodes-base.manualTrigger', 1, 0, 0, {}); else add('Schedule Trigger', 'n8n-nodes-base.scheduleTrigger', 1.3, 0, 0, { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } });
add('Claim One File', 'n8n-nodes-base.executeCommand', 1, 220, 0, { command: `=${PY} claim {{ $execution.id }}` });
add('Read Claim', 'n8n-nodes-base.readWriteFile', 1.1, 330, 180, { fileSelector: '=C:/Users/YOUR_USERNAME/.n8n-files/Agentic/Handover/{{ $execution.id }}.json', options: {} });
add('Parse Claim', 'n8n-nodes-base.extractFromFile', 1.1, 440, 180, { operation: 'fromJson', options: {} });
add('File Found?', 'n8n-nodes-base.code', 2, 440, 0, { jsCode: "const c = $input.first().json.data || {};\nreturn c.run_id ? [{ json: c }] : [];" });
add('Read File', 'n8n-nodes-base.readWriteFile', 1.1, 660, 0, { fileSelector: '={{ $json.path }}', options: {} });
add('Extract Rows', 'n8n-nodes-base.extractFromFile', 1.1, 880, 0, { operation: 'xlsx', options: {} }, { alwaysOutputData: true, onError: 'continueRegularOutput' });
add('Reporting Agent', '@n8n/n8n-nodes-langchain.agent', 3.1, 1140, 0, { promptType: 'define', text: 'A new incident file has arrived. Work out how to clean it, check it, look for anything the Service Delivery Manager should know, and decide whether the report can be published.', options: { systemMessage: here('prompt.md'), maxIterations: 12, returnIntermediateSteps: true } }, { executeOnce: true, retryOnFail: true, maxTries: 2, waitBetweenTries: 5000, onError: 'continueRegularOutput' });
add('Google Gemini Chat Model', '@n8n/n8n-nodes-langchain.lmChatGoogleGemini', 1.1, 1000, 260, { ...(model ? { modelName: model } : {}), options: { temperature: 0.1 } });
tool('inspect_file', 1160, 'Shows the columns, blanks and category values of the new file. Call this first.', "return JSON.stringify(profile(rows));", { reason: str('Why you are calling this') }, ['reason']);
tool('test_cleaning_plan', 1320, 'Tries a cleaning plan on the file and returns the problems found. Change the plan and call it again until it passes or only a person can fix it.', "const r = applyPlan(rows, query);\nreturn JSON.stringify({ passed: !r.blocking.length, must_fix: r.blocking, warnings: r.warnings, cleaning: r.log, figures: metrics(r.clean) });", planProps, planReq);
tool('analyse_incidents', 1480, 'Counts incidents, SLA misses and resolution time by group, using your tested plan. Use it to follow up on anything unusual.', "const r = applyPlan(rows, query);\nif (r.blocking.length) return JSON.stringify({ error: 'This plan does not pass yet', must_fix: r.blocking });\nreturn JSON.stringify(analyse(r.clean, query.group_by, query.filter_column, query.filter_value));", { ...planProps, group_by: str('How to group', ['Priority', 'Category', 'Assignment_Group', 'Status', 'Caller_Location', 'Opened_Day']), filter_column: str('Column to filter on, or NONE', ['NONE', 'Priority', 'Category', 'Assignment_Group', 'Status', 'Caller_Location', 'Opened_Day']), filter_value: str('Value to keep, or an empty string') }, [...planReq, 'group_by', 'filter_column', 'filter_value']);
add('Safety Check and Decision', 'n8n-nodes-base.code', 2, 1560, 0, { jsCode: engine + '\n' + here('decide.js') });
add('Result to File', 'n8n-nodes-base.convertToFile', 1.1, 1780, 0, { operation: 'toJson', mode: 'each', options: {} });
add('Save Result', 'n8n-nodes-base.readWriteFile', 1.1, 2000, 0, { operation: 'write', fileName: "={{ $('File Found?').first().json.path.replace('raw.xlsx', 'result.json') }}", options: {} });
add('Publish or Send to Review', 'n8n-nodes-base.executeCommand', 1, 2220, 0, { command: `=${PY} finish {{ $('File Found?').first().json.run_id }}` }, { executeOnce: true });
const connections = {}; const chain = ['Schedule Trigger', 'Claim One File', 'Read Claim', 'Parse Claim', 'File Found?', 'Read File', 'Extract Rows', 'Reporting Agent', 'Safety Check and Decision', 'Result to File', 'Save Result', 'Publish or Send to Review'];
chain.forEach((n, i) => nodes.find(x => x.name === n).position = [i * 220 + (i > chain.indexOf('Reporting Agent') ? 260 : 0), 0]);
['Google Gemini Chat Model', 'inspect_file', 'test_cleaning_plan', 'analyse_incidents'].forEach((n, i) => nodes.find(x => x.name === n).position = [1480 + i * 180, 280]);
chain.slice(0, -1).forEach((a, i) => connections[a] = { main: [[{ node: chain[i + 1], type: 'main', index: 0 }]] });
connections['Google Gemini Chat Model'] = { ai_languageModel: [[{ node: 'Reporting Agent', type: 'ai_languageModel', index: 0 }]] };
for (const t of ['inspect_file', 'test_cleaning_plan', 'analyse_incidents']) connections[t] = { ai_tool: [[{ node: 'Reporting Agent', type: 'ai_tool', index: 0 }]] };
fs.writeFileSync(out, JSON.stringify([{ id: 'itsmAgentic00001', name: 'ITSM Reporting - agentic', active: false, nodes, connections, settings: { executionOrder: 'v1', binaryMode: 'separate' }, pinData: {} }], null, 2));
