'use strict';
// Tests for the calculation core inside index.html. Run from the repo root with: node --test
// Every expected number below was worked out by hand from the fixture next to it; the working is in the comments.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const coreSrc = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const mod = {exports: {}};
new vm.Script(`(function (module) {${coreSrc}\n})`, {filename: 'index.html#core'}).runInThisContext()(mod);
const C = mod.exports;

const near = (got, want, what = 'value') => assert.ok(Math.abs(got - want) < 0.005, `${what}: expected ${want}, got ${got}`);
const M = s => C.parseMonth(s).month;
const label = i => i == null ? null : C.monthLabel(i);

// The hand-built case. Cost: Jan 90, Feb 100, Mar 110 actual; Apr to Dec 100 a month forecast. One allotment of 600 in January.
const FACTS = (funding = 'incremental', extra = '') => `field,value\nestimated_cost,1000\nfee,0\npop_end,12/31/2027\nfunding,${funding}\n${extra}`;
const ACT = 'month,cost\n01/2027,90\n02/2027,100\n03/2027,110\n';
const FC = 'month,cost\n' + [4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => `${String(m).padStart(2, '0')}/2027,100`).join('\n') + '\n';
const load = (t = {}) => {
  const rd = C.readAll({facts: FACTS(), funding: 'date,amount\n01/04/2027,600\n', actuals: ACT, forecast: FC, ...t});
  assert.deepEqual(rd.errors, [], 'fixture should read cleanly');
  return rd;
};
const firstError = t => C.readAll({facts: FACTS(), funding: 'date,amount\n01/04/2027,600\n', actuals: ACT, forecast: FC, ...t}).errors[0];

test('the page is one self-contained file with the agreed policy line', () => {
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">`));
  assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)\s*=/i.test(html), 'no external script, style, image or frame');
  assert.ok(!/\b(fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|localStorage|sessionStorage|indexedDB|document\.cookie)/.test(html), 'no network or storage calls');
  assert.ok(/not contract or legal advice/i.test(html) && /clauses govern/.test(html), 'the page says it is arithmetic, not advice');
});

test('every script block compiles', () => {
  const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.equal(blocks.length, 2);
  for (const b of blocks) assert.doesNotThrow(() => new vm.Script(b));
});

test('dates and months are read in US format', () => {
  assert.equal(C.dateLabel(C.parseDate('3/5/2027').day), '03/05/2027');
  assert.equal(C.dateLabel(C.parseDate('2027-03-05').day), '03/05/2027');
  assert.match(C.parseDate('13/01/2027').err, /day first/);
  assert.match(C.parseDate('02/30/2027').err, /does not exist/);
  assert.match(C.parseDate('March 5').err, /MM\/DD\/YYYY/);
  for (const s of ['01/2027', '1/2027', '2027-01', 'Jan 2027', 'January 2027', 'jan-27', 'Jan. 2027', '01/15/2027']) assert.equal(label(M(s)), 'Jan 2027', s);
  assert.equal(label(M('Sept 2027')), 'Sep 2027');
  assert.ok(C.parseMonth('Smarch 2027').err);
  assert.ok(C.parseMonth('13/2027').err);
  assert.equal(C.parseMonth(''), null);
});

test('the 60-day window counts a part month by its days', () => {
  const cost = () => 100;
  // From 01/31/2027: Feb 28 days + Mar 31 days = 59, then 1 of April's 30 days. 100 + 100 + 100/30.
  near(C.windowCost(M('Jan 2027'), 60, cost), 203.333333, 'window after January');
  // From 03/31/2027: Apr 30 days, then 30 of May's 31 days. 100 + 3000/31.
  near(C.windowCost(M('Mar 2027'), 60, cost), 196.774194, 'window after March');
  near(C.windowCost(M('Mar 2027'), 30, cost), 100, 'a 30-day window is exactly April');
});

test('Limitation of Funds: the hand-built case', () => {
  const r = C.analyze(load().d, {basis: 'forecast'});
  assert.equal(r.lof, true);
  assert.equal(label(r.last), 'Mar 2027');
  const at = s => r.months.find(m => m.month === M(s));
  // Line = 75% × 600 allotted = 450, every month.
  near(at('Jan 2027').line, 450, 'line');
  // End of Jan: 90 + (Feb 100 + Mar 110 + 1/30 × Apr 100) = 303.33. Not met.
  near(at('Jan 2027').test, 303.333333, 'test at January'); assert.equal(at('Jan 2027').met, false);
  // End of Feb: 190 + (Mar 110 + 29/30 × 100) = 396.67. Not met.
  near(at('Feb 2027').test, 396.666667, 'test at February'); assert.equal(at('Feb 2027').met, false);
  // End of Mar: 300 + (Apr 100 + 30/31 × 100) = 496.77, over 450. Met for the first time.
  near(r.now.window, 196.774194, 'window at March'); near(r.now.test, 496.774194, 'test at March');
  assert.equal(r.now.met, true); assert.equal(label(r.crossing), 'Mar 2027');
  assert.equal(C.dateLabel(r.winStart), '04/01/2027'); assert.equal(C.dateLabel(r.winEnd), '05/30/2027');
  // Spent 300 of 600; 50% expended. Cumulative 400 Apr, 500 May, 600 Jun: run-out June.
  near(r.now.spend, 300); near(r.now.remaining, 300); near(r.now.spend / r.now.funded, 0.5);
  assert.equal(label(r.runOut), 'Jun 2027');
  assert.equal(C.headline(r), 'Funds run out in Jun 2027');
  // Trailing 3 = (90 + 100 + 110) / 3 = 100, so the same month. Trailing 6 needs six months.
  near(r.burn.t3, 100); assert.equal(label(r.bases.t3.runOut), 'Jun 2027');
  assert.equal(r.bases.t6, null); assert.equal(C.runOutText(r, 't6'), null);
  assert.deepEqual(C.noticeState(r), {met: true, text: 'Notice test met at Mar 2027'});
});

test('Limitation of Cost: line is 75% of estimated cost, and the crossing is in the forecast', () => {
  const r = C.analyze(load({facts: FACTS('full'), funding: 'date,amount\n01/04/2027,1000\n'}).d, {basis: 'forecast'});
  assert.equal(r.lof, false);
  const at = s => r.months.find(m => m.month === M(s));
  near(r.now.line, 750, 'line = 75% × 1000');
  // Apr: 400 + 100 + 29/30 × 100 = 596.67. May: 500 + 100 + 30/31 × 100 = 696.77. Jun: 600 + Jul 100 (31 days) + 29/31 × 100 = 793.55, over 750.
  near(at('Apr 2027').test, 596.666667); near(at('May 2027').test, 696.774194); near(at('Jun 2027').test, 793.548387);
  assert.equal(r.now.met, false); assert.equal(label(r.crossing), 'Jun 2027');
  assert.equal(C.noticeState(r).text, 'Notice test first met at Jun 2027');
  // Cumulative cost reaches 1000 in October. Projected cost at the end: 300 + 9 × 100 = 1200, 200 over the estimate.
  assert.equal(label(r.runOut), 'Oct 2027'); near(r.eac, 1200);
  assert.ok(C.commentary(r).some(p => p.includes('$1,200, $200 over the estimated cost of $1,000')));
  assert.match(C.draftNotice(r), /Limitation of Cost/);
});

test('fee: counted in spend and run-out, left out of the notice test and the allotment', () => {
  const rd = load({funding: 'date,amount,fee\n01/04/2027,600,60\n', actuals: 'month,cost,fee\n01/2027,90,20\n02/2027,100,20\n03/2027,110,20\n',
    forecast: FC.replace('month,cost', 'month,cost,fee').replace(/,100\n/g, ',100,20\n')});
  const r = C.analyze(rd.d, {basis: 'forecast'});
  // Allotted for cost = 600 − 60 = 540; line 405. Test unchanged at 496.77 (cost only). Feb 396.67 stays under 405.
  near(r.now.base, 540); near(r.now.line, 405); near(r.now.test, 496.774194);
  assert.equal(label(r.crossing), 'Mar 2027');
  // Spend = cost + fee: 360 by March, 480 April, 600 May. Run-out May, a month earlier than without fee.
  near(r.now.spend, 360); assert.equal(label(r.runOut), 'May 2027');
  near(r.burn.t3, 120, 'trailing 3 includes fee');
});

test('a funding action dated later in a month counts from that month end', () => {
  const r = C.analyze(load({funding: 'date,amount\n01/04/2027,600\n05/20/2027,300\n'}).d, {basis: 'forecast'});
  const at = s => r.months.find(m => m.month === M(s));
  near(at('Apr 2027').funded, 600); near(at('May 2027').funded, 900); near(at('May 2027').line, 675);
  assert.equal(label(r.runOut), 'Sep 2027'); // cumulative 900 at September
});

test('what-if: a planned action moves the run-out and the notice line', () => {
  const d = load().d, r = C.analyze(d, {basis: 'forecast'});
  const wi = C.readWhatIf('06/01/2027', '300');
  assert.deepEqual(wi.errors, []);
  const w = {...wi.extra, r: C.analyze(d, {basis: 'forecast', extra: [wi.extra]})};
  // Funded 900 from June: cumulative spend reaches 900 in September. Line from June 0.75 × 900 = 675; test at June 600 + 100 + 29/31 × 100 = 793.55, over 675.
  assert.equal(label(w.r.runOut), 'Sep 2027');
  assert.equal(C.whatIfText(r, w), 'Adding $300 on 06/01/2027 changes “Funds run out in Jun 2027” to “Funds run out in Sep 2027” under the forecast. From Jun 2027 the notice line is $675, and the test is next met at Jun 2027.');
  assert.deepEqual(C.readWhatIf('', ''), {extra: null, errors: []});
});

test('what-if refusals name the field and the fix', () => {
  const a = C.readWhatIf('15/06/2027', '300').errors;
  assert.equal(a.length, 1); assert.equal(a[0].col, 'date'); assert.match(a[0].fix, /day first/);
  const b = C.readWhatIf('06/15/2027', '1,5').errors;
  assert.equal(b[0].col, 'amount'); assert.match(b[0].fix, /US format/);
  assert.match(C.readWhatIf('', '300').errors[0].msg, /no date/);
  assert.match(C.readWhatIf('06/15/2027', '').errors[0].msg, /no amount/);
  assert.equal(C.readWhatIf('06/15/2027', '0').errors[0].col, 'amount');
});

test('per line: funding, spend and trailing run-out for each line', () => {
  const rd = load({funding: 'date,line,amount\n01/04/2027,0001,400\n01/04/2027,0002,200\n',
    actuals: 'month,line,cost\n01/2027,0001,60\n01/2027,0002,30\n02/2027,0001,70\n02/2027,0002,30\n03/2027,0001,80\n03/2027,0002,30\n'});
  // The contract still adds up to the hand-built case.
  assert.equal(label(C.analyze(rd.d, {basis: 'forecast'}).runOut), 'Jun 2027');
  const L = C.byLine(rd.d, 't3');
  // 0001: spent 210 of 400, average 70: 280, 350, 420 ≥ 400 in June. 0002: spent 90 of 200, average 30: 120, 150, 180, 210 in July.
  assert.deepEqual(L.map(l => [l.ln, l.funded, l.spent, l.remaining, label(l.runOut)]), [['0001', 400, 210, 190, 'Jun 2027'], ['0002', 200, 90, 110, 'Jul 2027']]);
  near(L[0].pct, 0.525);
  // The forecast has no line column, so there is no forecast run-out by line.
  assert.deepEqual(C.byLine(rd.d, 'forecast').map(l => l.runOut), [undefined, undefined]);
  assert.equal(C.byLine(load().d, 'forecast'), null, 'no line column anywhere: no per-line view');
});

test('notice days and percent follow the contract within the FAR 32.706-2 range', () => {
  const r = C.analyze(load({facts: FACTS('incremental', 'notice_days,30\nnotice_percent,80%\n')}).d, {basis: 'forecast'});
  // Line 0.8 × 600 = 480. At March: 300 + April 100 (30 days) = 400, under 480. At April: 400 + May 100 (31 days, 30 counted) = 496.77... over.
  near(r.now.line, 480); near(r.now.test, 400); assert.equal(r.now.met, false);
  assert.equal(label(r.crossing), 'Apr 2027');
  near(r.months.find(m => m.month === M('Apr 2027')).test, 400 + 3000 / 31);
});

test('paragraph (d): sixty days before the end of the period the allotment covers', () => {
  const r = C.analyze(load({facts: FACTS('incremental', 'funded_through,06/30/2027\n')}).d, {basis: 'forecast'});
  assert.equal(C.dateLabel(r.noticeD), '05/01/2027');
  assert.ok(C.commentary(r).some(p => p.includes('falls on 05/01/2027')));
});

test('the draft notice fills in numbers and leaves judgments blank', () => {
  const t = C.draftNotice(C.analyze(load().d, {basis: 'forecast'}));
  assert.match(t, /FAR 52\.232-22, Limitation of Funds/);
  assert.match(t, /as of 03\/31\/2027, costs incurred under the contract total \$300\./);
  assert.match(t, /next 60 days, 04\/01\/2027 through 05\/30\/2027, are estimated at \$197\./);
  assert.match(t, /come to \$497, which is 82\.8% of the \$600 allotted for cost; 75 percent of that is \$450\./);
  for (const blank of ['[contractor name]', '[contract number]', '$[amount]', '[Basis of the estimate.]', '[When the funds will be required.]', '[Name, title]']) assert.ok(t.includes(blank), blank);
});

test('refusals name the table, row, column and fix', () => {
  const cases = [
    [{funding: 'date,amount\n13/01/2027,600\n'}, 'Funding actions', 2, 'date', /day first/],
    [{funding: 'date,amount\n01/04/2027,"1,5"\n'}, 'Funding actions', 2, 'amount', /US format/],
    [{funding: 'date,amount\n01/04/2027,\n'}, 'Funding actions', 2, 'amount', /or 0/],
    [{funding: 'date,amount,fee\n01/04/2027,600,700\n'}, 'Funding actions', 2, 'fee', /set aside for fee/],
    [{actuals: 'month,cost\nSmarch 2027,90\n'}, 'Actual cost', 2, 'month', /MM\/YYYY/],
    [{actuals: 'month,cost\n01/2027,abc\n'}, 'Actual cost', 2, 'cost', /US format/],
    [{forecast: 'month,cost\n04/2027,(-5)\n'}, 'Forecast', 2, 'cost', /US format/],
    [{facts: FACTS('incremental', 'colour,blue\n')}, 'Contract facts', 6, 'field', /Use one of/],
    [{facts: FACTS('incremental', 'fee,5\n')}, 'Contract facts', 6, 'field', /Keep one/],
    [{facts: FACTS('sometimes')}, 'Contract facts', 5, 'value', /incremental or full/],
    [{facts: FACTS('incremental', 'notice_days,100\n')}, 'Contract facts', 6, 'value', /30 to 90/],
    [{facts: FACTS('incremental', 'notice_percent,90\n')}, 'Contract facts', 6, 'value', /75 to 85/],
    [{facts: FACTS('incremental', 'pop_end,31/12/2027\n').replace('pop_end,12/31/2027\n', '')}, 'Contract facts', 5, 'value', /day first/],
  ];
  for (const [t, table, row, col, fix] of cases) {
    const e = firstError(t);
    assert.ok(e, `expected a refusal for ${JSON.stringify(t)}`);
    assert.deepEqual([e.table, e.row, e.col], [table, row, col], JSON.stringify(t));
    assert.match(e.fix, fix, JSON.stringify(t));
  }
});

test('refusals for whole tables and missing facts', () => {
  assert.match(firstError({actuals: 'month,amount_due\n01/2027,90\n'}).fix, /header row reads: month, amount_due/);
  assert.equal(firstError({actuals: 'month,amount_due\n01/2027,90\n'}).msg, 'Missing column: cost.');
  assert.match(firstError({funding: 'date;amount\n01/04/2027;600\n'}).fix, /semicolon/);
  assert.equal(firstError({funding: 'date,amount\n'}).msg, 'No usable rows were found.');
  assert.equal(firstError({actuals: ''}).msg, 'There is no data.');
  assert.equal(firstError({facts: 'field,value\nestimated_cost,1000\nfunding,full\n'}).msg, 'Missing field: pop_end.');
  assert.equal(firstError({facts: FACTS().replace('estimated_cost,1000', 'estimated_cost,0')}).msg, 'The estimated cost must be more than zero.');
  assert.equal(firstError({facts: FACTS().replace('fee,0', 'fee,-5')}).msg, 'The fee cannot be negative.');
  const e = firstError({actuals: 'month,cost\n03/2027,110\n', forecast: ''});
  assert.deepEqual([e.table, e.msg], ['Forecast', 'There is nothing to project from.']);
  // An empty forecast is allowed when there are three months of actuals: the trailing average is used.
  const r = C.analyze(load({forecast: ''}).d, {basis: 'forecast'});
  assert.equal(r.basis, 't3'); assert.equal(label(r.runOut), 'Jun 2027');
});

test('warnings: overlapping or late forecast rows, gaps, totals and fee without a fee column', () => {
  const rd = C.readAll({facts: FACTS(), funding: 'date,amount\n01/04/2027,600\n',
    actuals: 'month,cost\n01/2027,90\n03/2027,110\nTotal,200\n', forecast: 'month,cost\n03/2027,999\n04/2027,100\n01/2028,100\n'});
  assert.deepEqual(rd.errors, []);
  const w = rd.warnings.map(x => x.msg).join(' | ');
  assert.match(w, /“Total” looks like a total/);
  assert.match(w, /1 forecast row fall on or before Mar 2027/);
  assert.match(w, /1 forecast row fall after the end of the period/);
  assert.match(w, /The forecast ends at Apr 2027/);
  assert.match(w, /No actual cost for Feb 2027/);
  const r = C.analyze(rd.d, {basis: 'forecast'});
  near(r.now.cumCost, 200, 'the overlapping forecast row is not added to actuals');
  const fee = C.readAll({facts: FACTS().replace('fee,0', 'fee,70'), funding: 'date,amount\n01/04/2027,600\n', actuals: ACT, forecast: FC});
  assert.match(fee.warnings.map(x => x.msg).join(' '), /no fee column, so each amount is read as allotted for cost/);
});

test('the sample reads cleanly and tells a consistent story', () => {
  const rd = C.readAll(C.SAMPLES);
  assert.deepEqual(rd.errors, []); assert.deepEqual(rd.warnings, []);
  const r = C.analyze(rd.d, {basis: 'forecast'});
  // Cost 4,405,000 (line 0001) + 957,000 (line 0002) = 5,362,000; fee at 7% = 375,340. Funded 8,400,000; allotted for cost 8,400,000 − 588,000 = 7,812,000.
  near(r.now.cumCost, 5362000); near(r.now.cumFee, 375340); near(r.now.funded, 8400000); near(r.now.base, 7812000); near(r.now.line, 5859000);
  assert.equal(C.headline(r), 'Funds run out in Apr 2027');
  assert.equal(label(r.crossing), 'Nov 2026');
  for (const b of C.BASES) assert.ok(r.bases[b], b);
  assert.equal(C.parseTable(C.TEMPLATES.facts).rows.length > 1, true);
  assert.deepEqual(C.readAll(C.TEMPLATES).errors, []);
});

test('samples on disk match the samples in the page', () => {
  for (const k of ['facts', 'funding', 'actuals', 'forecast']) {
    assert.equal(fs.readFileSync(path.join(root, 'samples', `${k}-sample.csv`), 'utf8'), C.SAMPLES[k], k);
    assert.equal(fs.readFileSync(path.join(root, 'samples', `${k}-template.csv`), 'utf8'), C.TEMPLATES[k], k);
  }
});

test('exports keep numbers as numbers and guard text against formulas', () => {
  const rows = C.monthRows(C.analyze(load().d, {basis: 'forecast'}));
  assert.equal(rows[0][8], 'Cost to date + next 60 days');
  assert.deepEqual(rows[3].slice(0, 3), ['Mar 2027', 'Actual', 110]);
  assert.equal(C.safeCell(496.7741935), '496.77');
  assert.equal(C.safeCell('=HYPERLINK("x")'), `'=HYPERLINK("x")`);
  assert.equal(C.toCSV([['a,b', 1]]), '"a,b",1');
});
