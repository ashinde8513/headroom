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
  assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)\s*=/i.test(html.replace('<link rel="icon" href="data:,">', '')), 'no external script, style, image or frame');
  assert.ok(html.includes('<link rel="icon" href="data:,">'), 'an inline icon, so a browser does not ask for /favicon.ico');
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
  assert.equal(a.length, 1); assert.equal(a[0].field, 'date'); assert.match(a[0].fix, /day first/);
  const b = C.readWhatIf('06/15/2027', '1,5').errors;
  assert.equal(b[0].field, 'amount'); assert.match(b[0].fix, /US format/);
  assert.match(C.readWhatIf('', '300').errors[0].msg, /no date/);
  assert.match(C.readWhatIf('06/15/2027', '').errors[0].msg, /no amount/);
  assert.equal(C.readWhatIf('06/15/2027', '0').errors[0].field, 'amount');
});

test('per line: funding, spend and trailing run-out for each line', () => {
  const rd = load({funding: 'date,line,amount\n01/04/2027,0001,400\n01/04/2027,0002,200\n',
    actuals: 'month,line,cost\n01/2027,0001,60\n01/2027,0002,30\n02/2027,0001,70\n02/2027,0002,30\n03/2027,0001,80\n03/2027,0002,30\n'});
  // The contract still adds up to the hand-built case.
  assert.equal(label(C.analyze(rd.d, {basis: 'forecast'}).runOut), 'Jun 2027');
  const L = C.byLine(rd.d, 't3');
  // 0001: spent 210 of 400, average 70: 280, 350, 420 ≥ 400 in June. 0002: spent 90 of 200, average 30: 120, 150, 180, 210 in July.
  assert.deepEqual(L.map(l => [l.ln, l.funded, l.spent, l.remaining, l.runOut]), [['0001', 400, 210, 190, 'Jun 2027'], ['0002', 200, 90, 110, 'Jul 2027']]);
  near(L[0].pct, 0.525);
  // The forecast has no line column, so there is no forecast run-out by line.
  assert.deepEqual(C.byLine(rd.d, 'forecast').map(l => l.runOut), ['No forecast by line', 'No forecast by line']);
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
    // A fee of 7000 cannot fit inside 600. (600,700 would read two ways under round 2; see R2 H1.)
    [{funding: 'date,amount,fee\n01/04/2027,600,7000\n'}, 'Funding actions', 2, 'fee', /set aside for fee/],
    [{actuals: 'month,cost\nSmarch 2027,90\n'}, 'Actual cost', 2, 'month', /MM\/YYYY/],
    [{actuals: 'month,cost\n01/2027,abc\n'}, 'Actual cost', 2, 'cost', /US format/],
    [{forecast: 'month,cost\n04/2027,(-5)\n'}, 'Forecast', 2, 'cost', /US format/],
    [{facts: FACTS('incremental', 'colour,blue\n')}, 'Contract facts', 6, 'field', /one field per row/],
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
  // Total = 90 + 110 = 200, the other rows, so it is left out with a note.
  assert.match(w, /“Total” on row 4 equals the sum of the other rows, \$200, so it was left out\./);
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
  // Line 0001 cost Oct 2025 to Nov 2026, in thousands: 210+240+270+290+300+310+320+330+335+340+350+360+370+380 = 4,405.
  // Line 0002: 50+55+60+62+64+66+68+70+72+74+76+78+80+82 = 957. Cost 5,362,000; fee at 7% = 375,340.
  // Funded 2.8M+0.7M+1.9M+0.5M+2.0M+0.5M = 8,400,000; fee portions 196+49+133+35+140+35 = 588K; allotted for cost 7,812,000; line 0.75 × that = 5,859,000.
  // Remaining 8,400,000 − 5,737,340 = 2,662,660. Forecast spend (cost × 1.07) Dec 545.7K, Jan 558.54K, Feb 571.38K, Mar 583.15K: 2,258.77K by Mar, under 2,662.66K;
  // Apr adds 589.57K for 2,848.34K, over: run-out Apr 2027. Test at Oct 2026: 4,900K + Nov 462K (30 days) + 30/31 × Dec 510K (493.55K) = 5,855.55K, under 5,859K;
  // at Nov 2026: 5,362K + Dec 510K (31 days) + 29/31 × Jan 522K (488.32K) = 6,360.32K, over: met at Nov 2026. Earlier, at Jul 2026: 3,586K + Aug 426K (31 days)
  // + 29/30 × Sep 438K (423.4K) = 4,435.4K, over that month's line of 0.75 × (5,900K − 413K) = 4,115.25K. Aug funding raised the line and cleared it.
  near(r.now.cumCost, 5362000); near(r.now.cumFee, 375340); near(r.now.funded, 8400000); near(r.now.base, 7812000); near(r.now.line, 5859000);
  assert.equal(C.headline(r), 'Funds run out in Apr 2027');
  assert.equal(label(r.crossing), 'Nov 2026'); near(r.now.test, 6360322.58, 'test at Nov 2026');
  near(r.months.find(m => m.month === M('Oct 2026')).test, 5855548.39, 'test at Oct 2026');
  near(r.months.find(m => m.month === M('Jul 2026')).test, 4435400, 'test at Jul 2026');
  assert.equal(label(r.firstMet), 'Jul 2026');
  assert.equal(C.noticeState(r).text, 'Notice test met at Nov 2026; first met Jul 2026');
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

// ---------- fix round 1 ----------
const REPRO = {
  facts: 'field,value\ncontract,Invented\nestimated_cost,1000000\nfee,0\npop_end,12/31/2027\nfunding,incremental\n',
  funding: 'date,amount\n01/04/2027,600000\n',
  actuals: 'month,cost\n01/2027,90000\n02/2027,100000\n03/2027,110000\n',
};
const QUOTES = 'A number with thousands commas must be in quotes in comma-separated text, such as "600,000", or write 600000. Pasting cells from Excel avoids this.';

test('H1: an unquoted thousands comma refuses the row in every table', () => {
  // "01/04/2027,600,000" splits into three cells under a two-column header; read as 600 it would be off by 1,000 times.
  for (const [t, table, row] of [[{funding: 'date,amount\n01/04/2027,600,000\n'}, 'Funding actions', 2], [{actuals: 'month,cost\n01/2027,90,000\n02/2027,100\n03/2027,110\n'}, 'Actual cost', 2],
    [{forecast: 'month,cost\n04/2027,100,000\n'}, 'Forecast', 2], [{facts: FACTS().replace('fee,0', 'fee,728,000')}, 'Contract facts', 3]]) {
    const e = firstError(t);
    assert.deepEqual([e.table, e.row, e.fix], [table, row, QUOTES], JSON.stringify(t));
  }
  // In quotes, or in tab-separated text from Excel, the same number reads in full.
  near(load({funding: 'date,amount\n01/04/2027,"600,000"\n'}).d.funding[0].amount, 600000);
  near(load({funding: 'date\tamount\n01/04/2027\t600,000\n'}).d.funding[0].amount, 600000);
  assert.match(html, /must be in quotes, such as "600,000"/, 'the page hint says typed commas need quotes');
});

test('H2: sample boxes are named whenever they mix with the user\'s data', () => {
  const W = C.SAMPLE_WHATIF, S = C.SAMPLES;
  assert.equal(C.sampleState(S, W.wd, W.wa).mode, 'sample');
  assert.equal(C.sampleState({...S, forecast: ''}, '', '').mode, 'sample', 'clearing an optional part keeps it a sample');
  // Repro 02: own facts, funding and actuals; the sample forecast and what-if left in place.
  const texts = {facts: 'field,value\ncontract,Invented B\nestimated_cost,2000000\nfee,0\npop_end,09/30/2027\nfunding,incremental\n',
    funding: 'date,amount\n10/01/2026,1200000\n', actuals: 'month,cost\n10/2026,100000\n11/2026,120000\n', forecast: S.forecast};
  const st = C.sampleState(texts, W.wd, W.wa), note = C.sampleNote(st);
  assert.deepEqual([st.mode, st.boxes.map(b => b.k), st.whatif, st.matches], ['mixed', ['forecast'], true, []]);
  assert.equal(note, 'Includes invented sample data: Forecast and the what-if. Not real figures.');
  const rd = C.readAll(texts), r = C.analyze(rd.d, {basis: 'forecast'}), w = C.whatIf(rd.d, r, C.readWhatIf(W.wd, W.wa).extra);
  assert.equal(C.commentary(r, w, note)[0], note, 'the commentary starts with the note');
  assert.ok(C.draftNotice(r, note).startsWith(`${note}\n\n[Date]`), 'the draft notice starts with the note');
  assert.equal(C.sampleState({...texts, forecast: ''}, '', '').mode, 'own');
  assert.equal(C.sampleNote(C.sampleState({...texts, forecast: ''}, '', '')), '');
  // Exploring the sample: one actual edited, Oct 2025 line 0001 cost 210,000 to 211,000, so cost to date 5,362,000 + 1,000.
  // The actuals box is now the user's (27 of its 28 rows still equal the sample); the other three boxes are still the sample.
  const edited = {...S, actuals: S.actuals.replace('10/2025,0001,210000', '10/2025,0001,211000')}, es = C.sampleState(edited, W.wd, W.wa);
  assert.deepEqual([es.mode, es.boxes.map(b => b.k), es.matches], ['mixed', ['facts', 'funding', 'forecast'], [{k: 'actuals', name: 'Actual cost', n: 27, of: 28}]]);
  near(C.analyze(C.readAll(edited).d, {basis: 'forecast'}).now.cumCost, 5363000);
});

test('H3: a line with no forecast rows and no trailing average has no run-out, and nothing throws', () => {
  // Repro 03, second build: Jan rows gone, so actuals are Feb and Mar only (no 3-month average); line 0003 has funding and no forecast.
  const rd = C.readAll({facts: REPRO.facts, funding: 'date,line,amount\n01/04/2027,0001,400000\n01/04/2027,0002,200000\n02/10/2027,0003,300000\n',
    actuals: 'month,line,cost\n02/2027,0001,60000\n03/2027,0001,70000\n02/2027,0002,30000\n03/2027,0002,30000\n',
    forecast: 'month,line,cost\n04/2027,0001,70000\n05/2027,0001,70000\n04/2027,0002,30000\n'});
  assert.deepEqual(rd.errors, []);
  assert.equal(rd.warnings.map(x => x.msg).find(m => m.includes('0003')), 'Line 0003 has funding and no cost.');
  // 0001: 60K + 70K = 130K spent; forecast 70K Apr and May takes it to 270K of 400K, then zero: lasts past Dec 2027.
  // 0002: 60K spent; Apr 30K makes 90K of 200K. 0003: nothing spent, nothing to project.
  assert.deepEqual(C.byLine(rd.d, 'forecast').map(l => [l.ln, l.funded, l.spent, l.remaining, l.runOut]),
    [['0001', 400000, 130000, 270000, 'Past Dec 2027'], ['0002', 200000, 60000, 140000, 'Past Dec 2027'], ['0003', 300000, 0, 300000, 'No forecast for this line']]);
  assert.match(html, /catch \(err\) \{\n\s+view = \{\};/, 'a failed build clears the results');
});

// A small XML well-formedness check: every tag closed in order, every attribute name="value", no stray < or &.
function wellFormed(xml) {
  const stack = [], re = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|<|&(?!(?:amp|lt|gt|quot|#\d+);)/g;
  let m, root = 0;
  while ((m = re.exec(xml))) {
    if (!m[2]) return `stray ${m[0]} at ${m.index}`;
    if (m[1]) { if (stack.pop() !== m[2]) return `</${m[2]}> closes the wrong tag at ${m.index}`; }
    else if (!m[4]) { if (!stack.length) root++; stack.push(m[2]); }
    else if (!stack.length) root++;
  }
  return stack.length ? `unclosed <${stack.join('>, <')}>` : root === 1 ? null : `${root} root elements`;
}
test('H4 and R2 L4: the SVG export is well-formed XML, with the chart markup inside it', () => {
  assert.equal(wellFormed('<svg><g a="1"></g></svg>'), null);
  assert.ok(wellFormed('<svg><g></svg>'), 'a wrong closing tag is caught');
  assert.ok(wellFormed('<svg><line x1="0" display/></svg>'), 'an attribute without a value is caught');
  assert.ok(wellFormed('<svg><text>a < b</text></svg>'), 'a stray < is caught');
  for (const [r, note] of [[C.analyze(load().d, {basis: 'forecast'}), ''], [C.analyze(C.readAll(C.SAMPLES).d, {basis: 'forecast'}), 'Sample data, invented. Not real figures.']]) {
    const svg = C.exportSVG(r, note);
    assert.equal(wellFormed(svg), null);
    assert.equal(wellFormed(`<svg>${C.chartSVG(r, 320).svg}</svg>`), null);
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && !/NaN|undefined/.test(svg));
  }
});

test('M1: a forecast that starts late or skips a month is named', () => {
  // Repro 04: forecast starts May 2027, so April counts as zero. Test at Mar: 300,000 + Apr 0 + 30/31 × 100,000 = 396,774.19 (496,774.19 with April filled).
  const rd = load({...REPRO, forecast: 'month,cost\n' + [5, 6, 7, 8, 9, 10, 11, 12].map(m => `${String(m).padStart(2, '0')}/2027,100000`).join('\n') + '\n'});
  assert.ok(rd.warnings.some(w => w.msg === 'The forecast starts at May 2027, after Apr 2027, the month after the last actual. Apr 2027 counts as zero.'));
  near(C.analyze(rd.d, {basis: 'forecast'}).now.test, 396774.19);
  const gap = load({forecast: 'month,cost\n04/2027,100\n06/2027,100\n09/2027,100\n'});
  assert.ok(gap.warnings.some(w => w.msg === 'The forecast has no row for May 2027, Jul 2027 and Aug 2027, so those months count as zero.'));
});

test('M2: a fully funded contract gets no paragraph (d) date', () => {
  // Repro 05.
  const rd = load({...REPRO, facts: REPRO.facts.replace('incremental', 'full') + 'funded_through,06/30/2027\n', funding: 'date,amount\n01/04/2027,1000000\n', forecast: ''});
  assert.ok(rd.warnings.some(w => w.msg.startsWith('funded_through is not used under Limitation of Cost.')));
  const r = C.analyze(rd.d, {basis: 't3'});
  assert.equal(r.noticeD, null);
  assert.ok(!C.commentary(r).some(p => p.includes('Paragraph (d)')));
});

test('M3: line ids that do not match are named, and a line without funding has no run-out', () => {
  // Repro 06: funding on 0001, cost on 1. The page does not guess that 1 means 0001.
  const rd = load({...REPRO, funding: 'date,line,amount\n01/04/2027,0001,600000\n', actuals: 'month,line,cost\n01/2027,1,90000\n02/2027,1,100000\n03/2027,1,110000\n', forecast: ''});
  const msgs = rd.warnings.map(w => w.msg);
  assert.ok(msgs.includes('Line 1 has cost and no funding. Line ids must match exactly: 1 and 0001 are different lines.'));
  assert.ok(msgs.includes('Line 0001 has funding and no cost.'));
  // Line 1: 300,000 spent against no funding. Line 0001: 600,000 funded, nothing spent, a zero average: never runs out.
  assert.deepEqual(C.byLine(rd.d, 't3').map(l => [l.ln, l.funded, l.spent, l.pct, l.runOut]), [['0001', 600000, 0, 0, 'Past Dec 2027'], ['1', 0, 300000, null, 'No funding on this line']]);
  const none = load({...REPRO, actuals: 'month,line,cost\n01/2027,1,90000\n02/2027,1,100000\n03/2027,1,110000\n', forecast: ''});
  assert.ok(none.warnings.some(w => w.msg === 'Line 1 has cost and no funding, because funding actions have no line column. Line ids must match exactly: 1 and 0001 are different lines.'));
});

test('M4: Limitation of Cost states under or over only on a complete projection', () => {
  const full = {facts: FACTS('full'), funding: 'date,amount\n01/04/2027,1000\n'};
  // Forecast stops at Jun 2027, six months before the period ends: no total to compare.
  const short = C.analyze(load({...full, forecast: 'month,cost\n04/2027,100\n05/2027,100\n06/2027,100\n'}).d, {basis: 'forecast'});
  assert.equal(short.complete, false);
  assert.ok(C.commentary(short).includes('The forecast ends at Jun 2027, before the period of performance ends, so the projected total cost is incomplete and is not compared with the estimated cost of $1,000.'));
  assert.ok(!C.commentary(short).some(p => /\b(under|over) the estimated cost/.test(p)));
  // The 3-month average runs to the end: 300 + 9 × 100 = 1,200, $200 over.
  assert.ok(C.commentary(C.analyze(load({...full, forecast: ''}).d, {basis: 't3'})).some(p => p.includes('$1,200, $200 over the estimated cost of $1,000')));
  // Apr to Oct 100 a month, Nov and Dec 0: 300 + 700 = 1,000, equal.
  const eq = C.analyze(load({...full, forecast: FC.replace(/1[12]\/2027,100/g, m => m.replace(',100', ',0'))}).d, {basis: 'forecast'});
  near(eq.eac, 1000);
  assert.ok(C.commentary(eq).some(p => p.includes('Projected cost at the end of the period is $1,000, equal to the estimated cost of $1,000.')));
});

test('L1: met, cleared by new funding, and met again', () => {
  // Repro 07. Line 0.75 × 250,000 = 187,500 in Jan and Feb; 0.75 × 750,000 = 562,500 from Mar.
  // Jan: 90,000 + Feb 100,000 + Mar 110,000 + 1/30 × Apr 100,000 = 303,333.33, met. Feb: 190,000 + 110,000 + 29/30 × 100,000 = 396,666.67, met.
  // Mar: 300,000 + Apr 100,000 + 30/31 × May 100,000 = 496,774.19, not met. Apr: 400,000 + May 100,000 + 29/30 × Jun 200,000 = 693,333.33, met again.
  const rd = load({...REPRO, funding: 'date,amount\n01/04/2027,250000\n03/15/2027,500000\n', forecast: 'month,cost\n04/2027,100000\n05/2027,100000\n06/2027,200000\n07/2027,200000\n'});
  const r = C.analyze(rd.d, {basis: 'forecast'}), at = s => r.months.find(m => m.month === M(s));
  near(at('Jan 2027').test, 303333.33); near(at('Feb 2027').test, 396666.67); near(r.now.test, 496774.19); near(at('Apr 2027').test, 693333.33);
  assert.deepEqual(C.noticeState(r), {met: false, text: 'Notice test met again at Apr 2027; first met Jan 2027'});
  const c = C.commentary(r).join(' ');
  assert.match(c, /met again at the end of Apr 2027\. It was first met at the end of Jan 2027 and later fell below the line\./);
});

test('L2: a what-if dated after the period ends says it changes nothing', () => {
  // Repro 08.
  const rd = load({...REPRO, forecast: ''}), r = C.analyze(rd.d, {basis: 't3'}), w = C.whatIf(rd.d, r, C.readWhatIf('03/15/2028', '500000').extra);
  assert.equal(w.after, true);
  assert.equal(C.whatIfText(r, w), 'The planned action of $500,000 is dated 03/15/2028, after the end of the period of performance on 12/31/2027, so it changes nothing here.');
});

test('L4: refusals whose fix fits the mistake', () => {
  // Repro 09: facts as one column per field.
  const side = C.readFacts('contract,estimated_cost,fee,pop_end,funding\nX,1000000,0,12/31/2027,incremental\n').errors;
  assert.equal(side.length, 1);
  assert.deepEqual([side[0].row, side[0].msg], [1, 'The facts look turned on their side: the first row names fields across columns.']);
  assert.match(side[0].fix, /one field per row as field,value/);
  assert.deepEqual(C.readFacts('field,amount\nestimated_cost,1000\npop_end,12/31/2027\nfunding,full\n').errors, [], 'a field,amount header is a header');
  assert.equal(C.readFacts(FACTS('incremental', 'notice_days,60 days\n')).errors[0].fix, 'Enter a whole number of days, such as notice_days,60.');
  assert.equal(C.readTable('funding', 'PK\u0003\u0004\u0014\u0000[Content_Types].xml').errors[0].msg, 'This is an Excel workbook, not text.');
  assert.equal(C.readFacts('PK\u0003\u0004\u0014\u0000').errors[0].fix, 'Copy the cells in Excel and paste them here, or save the sheet as CSV.');
});

test('L7: displayed parts add up to the displayed total', () => {
  // Repro 11: cost to date 33.40 + 33.40 + 33.60 = 100.40; 30-day window after 03/31 is all of April, 200.40; total 300.80.
  // In whole dollars that would read $100 + $200 = $301, so all three show cents.
  const rd = C.readAll({facts: 'field,value\nestimated_cost,1000\npop_end,12/31/2027\nfunding,incremental\nnotice_days,30\n', funding: 'date,amount\n01/04/2027,1000\n',
    actuals: 'month,cost\n01/2027,33.40\n02/2027,33.40\n03/2027,33.60\n', forecast: 'month,cost\n04/2027,200.40\n05/2027,100\n'});
  const k = C.noticeCalc(C.analyze(rd.d, {basis: 'forecast'}));
  assert.deepEqual([k.cost, k.window, k.test, k.cents], ['$100.40', '$200.40', '$300.80', true]);
  // The hand-built case ties in whole dollars: 300 + 196.77 = 496.77 reads $300 + $197 = $497.
  const h = C.noticeCalc(C.analyze(load().d, {basis: 'forecast'}));
  assert.deepEqual([h.cost, h.window, h.test, h.cents], ['$300', '$197', '$497', false]);
  // A percent sign or three digits after a point in a money cell is refused, not guessed.
  const pctErr = firstError({actuals: 'month,cost\n01/2027,11%\n02/2027,100\n03/2027,110\n'});
  assert.deepEqual([pctErr.row, pctErr.col, pctErr.msg], [2, 'cost', '“11%” is a percent, not a dollar amount.']);
  const dot = firstError({funding: 'date,amount\n01/04/2027,600.000\n'});
  assert.deepEqual([dot.col, dot.fix], ['amount', 'Amounts take at most two digits after the point. If the point separates thousands, write 600000; if it is a decimal point, write 600.00.']);
  assert.equal(firstError({facts: FACTS().replace('fee,0', 'fee,7%')}).msg, '“7%” is a percent, not a dollar amount.');
  near(C.readMoney('600.00').v, 600); near(C.readMoney('1,600.5').v, 1600.5);
});

test('a leap-year February counts 29 days in the window', () => {
  assert.equal(C.dim(M('Feb 2028')), 29); assert.equal(C.dim(M('Feb 2027')), 28);
  // From 01/31/2028: Feb 29 days + Mar 31 days = 60 exactly, so 100 + 100. In 2027 the same window takes 1/30 of April too (203.33, tested above).
  near(C.windowCost(M('Jan 2028'), 60, () => 100), 200);
  // From 02/29/2028: Mar 31 + 29 of April's 30 days = 100 + 96.67.
  near(C.windowCost(M('Feb 2028'), 60, () => 100), 196.666667);
});

test('a deobligation lowers funding, the line and the run-out', () => {
  // 600 on 01/04, −100 on 02/10: funded 500 from Feb, line 0.75 × 500 = 375.
  // Feb: 190 + 110 + 29/30 × 100 = 396.67, over 375 (it was under 450 before). Jan: 303.33 under 450.
  // Cumulative spend 300 Mar, 400 Apr, 500 May: run-out May 2027, a month earlier.
  const r = C.analyze(load({funding: 'date,amount\n01/04/2027,600\n02/10/2027,-100\n'}).d, {basis: 'forecast'}), at = s => r.months.find(m => m.month === M(s));
  near(at('Feb 2027').funded, 500); near(at('Feb 2027').line, 375);
  assert.equal(at('Jan 2027').met, false); assert.equal(at('Feb 2027').met, true);
  assert.equal(label(r.crossing), 'Feb 2027'); assert.equal(label(r.runOut), 'May 2027');
  assert.equal(C.noticeState(r).text, 'Notice test met since Feb 2027');
});

test('text from the data is shown as text in the markup, the notice and the SVG', () => {
  const evil = '<img src=x onerror=alert(1)>&co';
  const rd = load({facts: FACTS().replace('field,value\n', `field,value\ncontract,"${evil}"\n`), funding: 'date,line,amount\n01/04/2027,<b>9</b>,600\n',
    actuals: 'month,line,cost\n01/2027,<b>9</b>,90\n02/2027,<b>9</b>,100\n03/2027,<b>9</b>,110\n'});
  const r = C.analyze(rd.d, {basis: 'forecast'}), lines = C.linesHTML(C.byLine(rd.d, 't3'), r, rd.d).html;
  assert.ok(lines.includes('&lt;b&gt;9&lt;/b&gt;') && !lines.includes('<b>9'));
  for (const out of [C.exportSVG(r), C.draftHTML(C.draftNotice(r))]) assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt;&amp;co') && !out.includes('<img'), out.slice(0, 80));
  assert.ok(C.draftNotice(r).includes(`(${evil})`), 'the plain-text draft keeps the name as typed');
  assert.ok(!C.monthsHTML(r).includes('<img'));
});

// ---------- fix round 2 ----------
const TWO_WAY = 'Write amounts without thousands commas, or put each amount in quotes, or paste the cells straight from Excel.';
const R2F = 'field,value\ncontract,Invented E\nestimated_cost,1000000\nfee,70000\npop_end,12/31/2027\nfunding,incremental\n';
const R2 = {facts: R2F, funding: 'date,amount\n01/04/2027,600000\n', actuals: 'month,cost\n01/2027,90000\n02/2027,100000\n03/2027,110000\n', forecast: ''};
const r2err = t => C.readAll({...R2, ...t}).errors;

test('R2 H1: a row that reads two ways is refused in every table, with both readings', () => {
  // Repro r2-01. Each row has no more cells than its header, so the round 1 rule does not catch it.
  // date,amount,fee + 01/04/2027,600,000: as typed, amount 600 and fee 000; joined, amount 600,000 and no fee. Both are valid rows.
  const cases = [
    [{funding: 'date,amount,fee\n01/04/2027,600,000\n'}, 'Funding actions', 'Row 2 reads two ways: amount 600 and fee 000, or amount 600,000.'],
    [{actuals: 'month,line,cost,fee\n01/2027,0001,90,000\n02/2027,0001,100000\n03/2027,0001,110000\n'}, 'Actual cost', 'Row 2 reads two ways: cost 90 and fee 000, or cost 90,000.'],
    // A run of three groups: 1 then 090 then 000 is cost 1, fee 90 and line 000 as typed, or cost 1,090,000.
    [{actuals: 'month,cost,fee,line\n01/2027,1,090,000\n02/2027,100000,0,0001\n03/2027,110000,0,0001\n'}, 'Actual cost', 'Row 2 reads two ways: cost 1, fee 090 and line 000, or cost 1,090,000.',
      'If 000 is a line id, put it in quotes, as "000", or paste the cells from Excel, which arrive tab-separated. If 1,090,000 is one amount, write 1090000.'],
    [{forecast: 'month,cost,fee\n04/2027,100,000\n'}, 'Forecast', 'Row 2 reads two ways: cost 100 and fee 000, or cost 100,000.'],
    // A negative in brackets: (90 then 000) joins to (90,000), minus 90,000.
    [{actuals: 'month,line,cost,fee\n01/2027,0001,(90,000)\n02/2027,0001,100000\n03/2027,0001,110000\n'}, 'Actual cost', 'Row 2 reads two ways: cost (90 and fee 000), or cost (90,000).'],
  ];
  for (const [t, table, msg, fix = TWO_WAY] of cases) {
    const e = r2err(t);
    assert.equal(e.length, 1, JSON.stringify(e));
    assert.deepEqual([e[0].table, e[0].row, e[0].msg, e[0].fix], [table, 2, msg, fix]);
  }
  // Repro r2-01 in full: all three actual rows are refused, not just the first.
  assert.deepEqual(r2err({actuals: 'month,line,cost,fee\n01/2027,0001,90,000\n02/2027,0001,100,000\n03/2027,0001,110,000\n'}).map(e => e.row), [2, 3, 4]);
  // One reading only: in quotes, tab-separated, or a run that leaves a required column blank once joined.
  const ok = t => { const rd = C.readAll({...R2, ...t}); assert.deepEqual(rd.errors, [], JSON.stringify(t)); return rd.d; };
  near(ok({funding: 'date,amount,fee\n01/04/2027,"600,000"\n'}).funding[0].amount, 600000);
  near(ok({funding: 'date\tamount\tfee\n01/04/2027\t600,000\n'}).funding[0].amount, 600000);
  // amount,fee,date + 600,000,01/04/2027: joined, the date column would be empty, so the row reads only as amount 600, fee 0.
  near(ok({funding: 'amount,fee,date\n600,000,01/04/2027\n'}).funding[0].amount, 600);
  // A normal row: 420000 is six digits, so it cannot start a thousands run.
  const d = ok({actuals: 'month,line,cost,fee\n01/2027,0001,420000,29400\n02/2027,0001,100000,0\n03/2027,0001,110000,0\n'});
  assert.deepEqual([d.actuals[0].cost, d.actuals[0].fee], [420000, 29400]);
  assert.deepEqual(C.readAll(C.SAMPLES).errors, []); assert.deepEqual(C.readAll(C.TEMPLATES).errors, []);
  for (const k of ['funding', 'actuals', 'forecast']) assert.deepEqual(C.readAll({...R2, [k]: C.TEMPLATES[k]}).errors, [], k);
  // Facts are two cells, so a split amount there is a third cell and keeps the round 1 refusal.
  assert.equal(r2err({facts: R2F.replace('fee,70000', 'fee,70,000')})[0].fix, QUOTES);
});

test('R2 L3: the fix fits the mistake for commas in names or notes', () => {
  const NOTE = 'A comma inside a name or note splits the cell. Put that cell in quotes, such as "rework, phase 2", or paste the cells straight from Excel.';
  assert.equal(r2err({facts: R2F.replace('Invented E', 'Plover, phase 2')})[0].fix, NOTE);
  assert.equal(r2err({actuals: 'month,cost,note\n01/2027,90000,rush, overtime\n02/2027,100000,\n03/2027,110000,\n'})[0].fix, NOTE);
  assert.equal(r2err({funding: 'date,amount\n01/04/2027,600,000\n'})[0].fix, QUOTES, 'extra cells that are thousands groups keep the number advice');
});

test('R2 M1 and R3 item 3: a box is the sample only when the whole box equals it by value', () => {
  // Repro r2-02: own facts, funding and actuals; the forecast box holds the sample forecast (a) with a blank line after the header,
  // (b) with 420000 changed to 420001, or (c) the template forecast. The what-if is the sample's.
  const own = {facts: 'field,value\ncontract,Invented B\nestimated_cost,2000000\nfee,0\npop_end,09/30/2027\nfunding,incremental\n', funding: 'date,amount\n10/01/2026,1200000\n', actuals: 'month,cost\n10/2026,100000\n11/2026,120000\n'};
  const S = C.SAMPLES.forecast, W = C.SAMPLE_WHATIF;
  // (a) and (c) are the whole sample or template forecast: Clear empties the box. (b) is the user's: 19 of its 20 rows equal sample rows,
  // which the note says, and Clear leaves the box exactly as typed.
  for (const [forecast, sample, n] of [[S.replace('\n', '\n\n'), true, 0], [S.replace('420000', '420001'), false, 19], [C.TEMPLATES.forecast, true, 0]]) {
    const t = {...own, forecast}, st = C.sampleState(t, W.wd, W.wa);
    assert.deepEqual([st.mode, st.boxes.map(b => b.k), st.whatif, st.matches.map(m => [m.k, m.n, m.of])], ['mixed', sample ? ['forecast'] : [], true, sample ? [] : [['forecast', n, 20]]]);
    const c = C.clearSample(t, W.wd, W.wa), after = C.sampleState(c.texts, c.wd, c.wa);
    assert.deepEqual([c.texts.facts, c.texts.funding, c.texts.actuals, c.texts.forecast, c.wd, c.wa], [own.facts, own.funding, own.actuals, sample ? '' : forecast, '', '']);
    assert.equal(after.mode, 'own');
    if (!sample) assert.equal(C.sampleNote(after), 'Some rows equal rows of the invented sample: Forecast, 19 of 20 rows. Check that they are your figures.');
  }
  // By value: header spelling, row order, unquoted amounts and 10/1/2025 for 10/01/2025 still equal the sample.
  const flipped = 'Month,Line,Cost,Fee\n' + S.trim().split('\n').slice(1).reverse().join('\n') + '\n';
  assert.deepEqual(C.sampleState({...own, forecast: flipped}, '', '').boxes.map(b => b.k), ['forecast']);
  // Repro r3-03: the six sample funding rows, amounts unquoted and dates as 10/1/2025, under the user's own facts.
  const r3 = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'r3-sample.json'), 'utf8'));
  const s3 = C.sampleState(r3.reformatted, '', '');
  assert.deepEqual([s3.mode, s3.boxes.map(b => b.k)], ['mixed', ['funding']]);
  assert.equal(C.clearSample(r3.reformatted, '', '').texts.funding, '');
  // Repro r3-02 A: own facts with estimated_cost 1000000 and fee 70000, equal to the template's rows. The box is the user's:
  // a note counts 2 of its 4 rows, and Clear keeps them, so estimated_cost is never lost.
  const sa = C.sampleState(r3.A, '', '');
  assert.deepEqual([sa.mode, sa.boxes, sa.matches], ['own', [], [{k: 'facts', name: 'Contract facts', n: 2, of: 4}]]);
  assert.equal(C.clearSample(r3.A, '', '').texts.facts, r3.A.facts);
  assert.deepEqual(C.readAll(C.clearSample(r3.A, '', '').texts).errors, []);
  // r3-02 B: the sample facts with only the contract renamed: the user's box; estimated_cost, fee and total_value (3 of 9 rows) equal the sample.
  assert.deepEqual(C.sampleState(r3.B, '', '').matches, [{k: 'facts', name: 'Contract facts', n: 3, of: 9}]);
  // A user's own what-if makes the full sample mixed.
  assert.equal(C.sampleState(C.SAMPLES, '02/01/2027', '250000').mode, 'mixed');
});

test('Exports are tables: header on line 1, every row as wide as the header, the note in a last Data note column', () => {
  // A CSV reader that honours quotes, so a note with commas stays one cell.
  const parse = t => t.split('\n').map(l => { const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) { const ch = l[i];
      if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out; });
  const cases = [
    ['sample', C.SAMPLES, 'Invented sample, not real figures'],
    ['mixed', {...R2, forecast: C.TEMPLATES.forecast}, 'Includes invented sample data: Forecast. Not real figures. Some rows equal rows of the invented sample: Contract facts, 2 of 5 rows. Check that they are your figures.'],
    ['own', {...R2, facts: R2F.replace('1000000', '1200000').replace('70000', '84000')}, '']];
  for (const [name, texts, want] of cases) {
    const st = C.sampleState(texts, '', ''), note = C.sampleNote(st, true);
    assert.equal(note, want, name);
    const r = C.analyze(C.readAll(texts).d, {basis: name === 'own' ? 't3' : 'forecast'}), rows = C.monthRows(r, note);
    for (const [kind, table] of [['csv', parse(C.toCSV(rows))], ['tsv', C.toTSV(rows).split('\n').map(l => l.split('\t'))]]) {
      assert.equal(table[0][0], 'Month', `${name} ${kind}: the header is line 1`);
      assert.ok(table.every(x => x.length === table[0].length), `${name} ${kind}: every row as wide as the header`);
      assert.equal(table.length, r.months.length + 1, `${name} ${kind}: one row per month`);
      if (want) { assert.equal(table[0].at(-1), 'Data note'); assert.ok(table.slice(1).every(x => x.at(-1) === want), `${name} ${kind}: note on every row`); }
      else assert.equal(table[0].at(-1), 'Test met', `${name} ${kind}: no Data note column`);
    }
  }
});

test('R2 L1: every export carries the sample note in the mixed state', () => {
  const own = {...R2, forecast: C.TEMPLATES.forecast}, st = C.sampleState(own, '', ''), note = C.sampleNote(st);
  // R2F's estimated_cost 1000000 and fee 70000 equal the template's rows, so 2 of its 5 facts rows are counted too.
  assert.equal(note, 'Includes invented sample data: Forecast. Not real figures. Some rows equal rows of the invented sample: Contract facts, 2 of 5 rows. Check that they are your figures.');
  // The user's box with rows equal to the sample's carries its note into the exports too.
  const m = C.sampleNote(C.sampleState({...R2, forecast: C.TEMPLATES.forecast.replace('05/2027,0001,90000', '05/2027,0001,91000')}, '', ''));
  assert.equal(m, 'Some rows equal rows of the invented sample: Contract facts, 2 of 5 rows and Forecast, 1 of 2 rows. Check that they are your figures.');
  assert.ok(C.toCSV(C.monthRows(C.analyze(C.readAll(R2).d, {basis: 't3'}), m)).split('\n')[1].endsWith(',' + C.toCSV([[m]])), 'a note with commas is one quoted cell');
  const r = C.analyze(C.readAll(own).d, {basis: 'forecast'});
  assert.ok(C.toCSV(C.monthRows(r, note)).split('\n')[1].endsWith(',' + C.toCSV([[note]])));
  assert.ok(C.toTSV(C.monthRows(r, note)).split('\n')[1].endsWith('\t' + note));
  const svg = C.exportSVG(r, note);
  assert.ok(svg.includes(`>${note}</text>`)); assert.equal(wellFormed(svg), null);
  assert.equal(C.monthRows(r, '')[0].at(-1), 'Test met', 'no Data note column for the user\'s own data');
  assert.ok(!C.exportSVG(r, '').includes('invented'));
});

test('R2 L2: the verdict gives no figure when the forecast lacks a month the test needs', () => {
  // Last actual Mar 2027, 60 days: 04/01 to 05/30, so April and May are needed. A forecast starting in May lacks April.
  const late = C.analyze(load({...REPRO, forecast: 'month,cost\n05/2027,100000\n06/2027,100000\n'}).d, {basis: 'forecast'});
  assert.deepEqual(late.missing.map(label), ['Apr 2027']);
  assert.equal(C.verdict(late), 'The test cannot be run: the forecast has no figure for Apr 2027, which the next 60 days need. Add that month to the forecast, or pick a trailing average in Settings.');
  assert.deepEqual(C.noticeState(late), {met: false, blocked: true, text: 'Notice test cannot be run: no forecast for Apr 2027'});
  assert.ok(C.commentary(late).includes(`For FAR 52.232-22, Limitation of Funds, the test cannot be run: the forecast has no figure for Apr 2027, which the next 60 days need. Add that month to the forecast, or pick a trailing average in Settings.`));
  // The draft follows the verdict: no test amount, the month named, and when the test can run.
  const dr = C.draftNotice(late);
  assert.ok(dr.includes('as of 03/31/2027, the notice test cannot be run: the forecast has no figure for Apr 2027, which the next 60 days, 04/01/2027 through 05/30/2027, need. No test amount is stated here. The test cannot be run until the forecast covers that month.'));
  assert.ok(!/Together they come to|percent of that is/.test(dr));
  // The month table, the copied table and the CSV: Mar 2027 (row 3) has no test amount and says why; Apr 2027 needs May and Jun, which exist.
  const rows = C.monthRows(late), mar = rows.find(x => x[0] === 'Mar 2027'), apr = rows.find(x => x[0] === 'Apr 2027');
  assert.deepEqual([mar[8], mar[10]], ['', 'Cannot be run: no forecast for Apr 2027']);
  assert.equal(typeof apr[8], 'number');
  assert.ok(C.toTSV(rows).includes('Cannot be run: no forecast for Apr 2027'));
  assert.ok(C.monthsHTML(late).includes('Cannot be run: no forecast for Apr 2027'));
  // The what-if text says the same rather than a month the test is next met.
  const wl = C.whatIf(load({...REPRO, forecast: 'month,cost\n05/2027,100000\n06/2027,100000\n'}).d, late, C.readWhatIf('03/15/2027', '100000').extra);
  assert.match(C.whatIfText(late, wl), /and the test cannot be run until the forecast covers Apr 2027\.$/);
  // A hole: 90 days from 03/31 is Apr (30) + May (31) + 29 of Jun's 30, so Apr, May and Jun are needed; May has no row.
  const hole = C.analyze(load({...REPRO, facts: REPRO.facts + 'notice_days,90\n', forecast: 'month,cost\n04/2027,1\n06/2027,1\n07/2027,1\n'}).d, {basis: 'forecast'});
  assert.deepEqual(hole.missing.map(label), ['May 2027']);
  // The same data on a trailing average, or with every needed month present, gives a figure.
  assert.deepEqual(C.analyze(load({...REPRO, forecast: 'month,cost\n05/2027,100000\n'}).d, {basis: 't3'}).missing, []);
  const full = C.analyze(load().d, {basis: 'forecast'});
  assert.deepEqual(full.missing, []);
  // The hand-built case: test 496.77 shows $497, line $450, so $47 over.
  assert.equal(C.verdict(full), 'The test amount is $47 over the line (82.8% of allotted).');
});

// ---------- R2 M2: shown figures tie when the data has cents ----------
const cents$ = s => { const m = String(s).match(/^(−?)\$([\d,]+)(\.\d\d)?$/); assert.ok(m, `not a money figure: ${s}`); return (m[1] ? -1 : 1) * Math.round(parseFloat(m[2].replace(/,/g, '') + (m[3] || '')) * 100); };
const $ = '(−?\\$[\\d,]+(?:\\.\\d\\d)?)';
// Pull every stated sum and difference from the verdict, tiles, commentary and draft, and check it ties to the cent.
function ties(t, what) {
  const rd = C.readAll(t);
  assert.deepEqual(rd.errors, [], what);
  for (const basis of C.BASES) {
    const r = C.analyze(rd.d, {basis}), k = C.noticeCalc(r), T = C.tiles(r), cm = C.commentary(r), dr = C.draftNotice(r), at = `${what} ${basis}`;
    if (r.basis !== basis) continue;
    if (r.cents) for (const v of [k.cost, k.window, k.test, k.line, k.base, T.spent, T.remaining]) assert.match(v, /\.\d\d$/, `${at}: cents shown`);
    // Tiles: spent = cost + fee; remaining = funded − spent.
    assert.equal(cents$(T.spent), cents$(T.cost) + cents$(T.fee), `${at}: spent tile`);
    assert.equal(cents$(T.remaining), cents$(T.funded) - cents$(T.spent), `${at}: remaining tile`);
    // Notice arithmetic: cost + window = test; the verdict gap = |test − line|.
    assert.equal(cents$(k.test), cents$(k.cost) + cents$(k.window), `${at}: test amount`);
    if (!r.missing.length) {
      const g = C.verdict(r).match(new RegExp(`^The test amount is ${$} (over|under)`));
      assert.equal(cents$(g[1]), Math.abs(cents$(k.test) - cents$(k.line)), `${at}: verdict gap`);
    } else assert.ok(!/\$/.test(C.verdict(r)), `${at}: no figure`);
    // Commentary: X of the Y funded has been spent, C in cost and F in fee. R remains.
    const c0 = cm[0].match(new RegExp(`, ${$} of the ${$} funded has been spent \\([^)]*\\), ${$} in cost and ${$} in fee\\. ${$} remains\\.$`));
    assert.ok(c0, `${at}: ${cm[0]}`);
    const [X, Y, Cc, F, Rm] = c0.slice(1).map(cents$);
    assert.deepEqual([X, Rm, X, Y, Cc, F], [Cc + F, Y - X, cents$(T.spent), cents$(T.funded), cents$(T.cost), cents$(T.fee)], `${at}: commentary spend`);
    const eac = cm.map(p => p.match(new RegExp(`is ${$}, ${$} (over|under) the estimated cost of ${$}\\.`))).find(Boolean);
    if (eac) assert.equal(cents$(eac[2]), Math.abs(cents$(eac[1]) - cents$(eac[4])), `${at}: estimate gap`);
    const nt = cm.find(p => p.includes('cost to date plus the next'));
    if (nt) { const m = nt.match(new RegExp(`days of cost is ${$},.* line of ${$}\\.`)); assert.equal(m[1], k.test); assert.equal(m[2], k.line); }
    // Month table and its CSV: every running total equals the sum of the monthly figures shown above it,
    // and remaining = funded − cumulative spend, row by row.
    const html = [...C.monthsHTML(r).split('<tbody>')[1].matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(x => [...x[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(c => c[1]));
    const csv = C.toCSV(C.monthRows(r)).split('\n').slice(1).map(l => l.split(','));
    assert.equal(html.length, r.months.length); assert.equal(csv.length, r.months.length);
    let hs = 0, cc = 0, cs = 0;
    html.forEach((c, i) => {
      hs += cents$(c[2]) + cents$(c[3]);
      assert.deepEqual([cents$(c[4]), cents$(c[6])], [hs, cents$(c[5]) - hs], `${at}: month table row ${i}`);
      const v = csv[i].slice(2, 8).map(x => Math.round(parseFloat(x) * 100));
      cc += v[0]; cs += v[0] + v[1];
      assert.deepEqual([v[2], v[3], v[5]], [cc, cs, v[4] - cs], `${at}: CSV row ${i}`);
      assert.equal(v[3], cents$(c[4]), `${at}: CSV and page agree on row ${i}`);
      if (r.months[i].missing.length) assert.deepEqual([c[7], csv[i][8]], ['–', ''], `${at}: no test amount where the test cannot be run`);
    });
    if (r.missing.length) {
      assert.ok(dr.includes(`the forecast has no figure for ${C.joinAnd(r.missing.slice(0, 6).map(C.monthLabel))}`) && dr.includes('The test cannot be run until the forecast covers'), `${at}: draft names the months`);
      assert.ok(!dr.includes('Together they come to') && !dr.includes(k.test), `${at}: draft states no test amount`);
      continue;
    }
    // Draft: total C, window W, together T: C + W = T.
    const d = dr.match(new RegExp(`total ${$}\\. .* estimated at ${$}\\. Together they come to ${$},.* is ${$}\\.`));
    assert.ok(d, `${at}: draft`);
    assert.equal(cents$(d[3]), cents$(d[1]) + cents$(d[2]), `${at}: draft sum`);
    assert.deepEqual([d[1], d[2], d[3], d[4]], [k.cost, k.window, k.test, k.line]);
  }
}
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function centsScenario(seed) {
  const R = rng(seed), int = (a, b) => a + Math.floor(R() * (b - a + 1)), amt = (a, b) => (int(a * 100, b * 100) / 100).toFixed(2), pick = a => a[int(0, a.length - 1)];
  const inc = R() < 0.6, fee = R() < 0.7, nAct = int(2, 9), nFc = int(0, 12), skip = R() < 0.15 ? int(1, Math.max(1, nFc)) : -1;
  const mon = k => `${(k % 12) + 1}/${2027 + Math.floor(k / 12)}`;
  return {
    facts: `field,value\ncontract,Cents ${seed}\nestimated_cost,${amt(500000, 3000000)}\nfee,${fee ? amt(10000, 200000) : '0'}\npop_end,12/31/2028\nfunding,${inc ? 'incremental' : 'full'}\nnotice_days,${pick([30, 60, 90])}\nnotice_percent,${pick([75, 77.5, 80, 83.3, 85])}\n`,
    funding: `date,amount,fee\n01/04/2027,${amt(200000, 900000)},${fee ? amt(0, 40000) : '0'}\n${int(1, 12)}/${int(1, 28)}/2027,${amt(100000, 600000)},${fee ? amt(0, 20000) : '0'}\n`,
    actuals: 'month,cost,fee\n' + Array.from({length: nAct}, (_, k) => `${mon(k)},${amt(1000, 120000)},${fee ? amt(0, 9000) : '0'}`).join('\n') + '\n',
    forecast: nFc ? 'month,cost\n' + Array.from({length: nFc}, (_, k) => k + 1 === skip ? '' : `${mon(nAct + k)},${amt(1000, 150000)}`).filter(Boolean).join('\n') + '\n' : '',
  };
}
test('R2 M2: every stated sum and difference ties, on 20 review scenarios and 250 seeded random ones', () => {
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'cents-scenarios.json'), 'utf8')).scenarios;
  assert.equal(fx.length, 20);
  fx.forEach((t, i) => ties(t, `review scenario ${i}`));
  // The three the review named, by hand from the shown figures:
  // 0: line − test was shown as $628,903 − $197,412 = $431,491 against a verdict of $431,490. Now both come from the same cents.
  // 3: $900,109 − $294,969 was shown as $605,141 remains. Funded 600,001.05 + 300,108.34 = 900,109.39; spent cost 278,797.80 + fee 16,170.79 = 294,968.59; remains 605,140.80.
  const r3 = C.analyze(C.readAll(fx[3]).d, {basis: 'forecast'}), t3 = C.tiles(r3);
  assert.deepEqual([t3.funded, t3.spent, t3.remaining], ['$900,109.39', '$294,968.59', '$605,140.80']);
  // 4: cost 17,706.60 + 83,553.91 + 62,307.11 + 31,100.31 = 194,667.93; fee 4,499.67 + 1,715.86 + 5,763.48 + 4,853.53 = 16,832.54; spent 211,500.47.
  const t4 = C.tiles(C.analyze(C.readAll(fx[4]).d, {basis: 'forecast'}));
  assert.deepEqual([t4.cost, t4.fee, t4.spent], ['$194,667.93', '$16,832.54', '$211,500.47']);
  let n = 0, w = 0;
  for (let seed = 1; seed <= 250; seed++) { const t = centsScenario(seed); if (C.readAll(t).errors.length) continue; ties(t, `seed ${seed}`); n++; }
  assert.ok(n >= 200, `only ${n} random scenarios read cleanly`);
  // The same scenarios in whole dollars: trailing averages still give fractional months, so the month table must still tie.
  for (let seed = 1; seed <= 60; seed++) { const t = Object.fromEntries(Object.entries(centsScenario(seed)).map(([k, v]) => [k, v.replace(/(\d)\.\d\d\b/g, '$1')])); if (C.readAll(t).errors.length) continue; ties(t, `whole seed ${seed}`); w++; }
  assert.ok(w >= 40, `only ${w} whole-dollar scenarios read cleanly`);
});

// ---------- fix round 3 ----------
// Base from repro r3-05: funding 0001 600,000 (fee 42,000) and 0002 400,000 (fee 28,000); actuals 0001 90/95/99K, 0002 40/42/44K, Jan to Mar 2027.
const R3 = {facts: 'field,value\ncontract,Heron-7\nestimated_cost,5000000\nfee,350000\npop_end,12/31/2027\nfunding,incremental\n',
  funding: 'date,line,amount,fee\n01/04/2027,0001,600000,42000\n01/04/2027,0002,400000,28000\n',
  actuals: 'month,line,cost,fee\n01/2027,0001,90000,6300\n01/2027,0002,40000,2800\n02/2027,0001,95000,6650\n02/2027,0002,42000,2940\n03/2027,0001,99000,6930\n03/2027,0002,44000,3080\n',
  forecast: 'month,cost,fee\n04/2027,150000,10500\n05/2027,150000,10500\n06/2027,150000,10500\n'};
const r3 = t => C.readAll({...R3, ...t});
const r3ok = t => { const rd = r3(t); assert.deepEqual(rd.errors, [], JSON.stringify(t)); return rd; };
// The how-to-keep sentence after a left-out note is checked once, in R7 3; the older tests compare the note before it.
const KEEP = / If it is not a total, [^.]* and build again\.$/;
const msgs = rd => rd.warnings.map(w => w.msg.replace(KEEP, '')).filter(m => !m.startsWith('The forecast ends'));
const funded = rd => sum3(rd.d.funding, 'amount'), costs = rd => sum3(rd.d.actuals, 'cost');
const sum3 = (rows, k) => rows.reduce((s, r) => s + r[k], 0);

test('R3 1b, 1e: a total row by name is left out when it ties, quoted by its label, and refused when it does not', () => {
  // Program total 1,000,000 = 600,000 + 400,000, fee 70,000 = 42,000 + 28,000: left out, so funded stays 1,000,000.
  let rd = r3ok({funding: R3.funding + '01/04/2027,Program total,1000000,70000\n'});
  assert.equal(funded(rd), 1000000);
  assert.deepEqual(msgs(rd), ['“Program total” on row 4 equals the sum of the other rows, $1,000,000 with fee $70,000, so it was left out.'], 'the note quotes the label, not the date');
  // ITD on Mar 2027 = 99,000 + 44,000 = 143,000, fee 6,930 + 3,080 = 10,010: the March rows. Cost to date stays 410,000.
  rd = r3ok({actuals: R3.actuals + '03/2027,ITD,143000,10010\n'});
  assert.equal(costs(rd), 410000);
  assert.deepEqual(msgs(rd), ['“ITD” on row 8 equals the sum of the other Mar 2027 rows, $143,000 with fee $10,010, so it was left out.']);
  // Grand Total 900,000 ties to nothing (other rows 1,000,000): refused with both figures.
  const e = r3({funding: R3.funding + '01/04/2027,Grand Total,900000,70000\n'}).errors;
  assert.deepEqual([e.length, e[0].row, e[0].msg], [1, 4, '“Grand Total” makes row 4 a total row, but its amount of $900,000 does not equal the $1,000,000 the other rows add up to, or any group of them.']);
  // Following the fix (removing the row) gives the right figure.
  assert.equal(funded(r3ok({})), 1000000);
  // A sub-total above its group: Sub-total 600,000 then 0001.1 400,000 and 0001.2 200,000 below it, down to the end.
  rd = r3ok({funding: 'date,line,amount,fee\n01/04/2027,Sub-total,600000,42000\n01/04/2027,0003,400000,28000\n01/04/2027,0004,200000,14000\n'});
  assert.deepEqual([funded(rd), msgs(rd)[0]], [600000, '“Sub-total” on row 2 equals the sum of the other rows, $600,000 with fee $42,000, so it was left out.']);
  // Two subtotals, each after its group: 300 + 200 = 500, then 100 + 50 = 150, then a Total of 650 over both groups.
  rd = r3ok({funding: 'date,line,amount\n01/04/2027,0001,300\n01/04/2027,0002,200\n01/04/2027,Subtotal,500\n01/04/2027,0003,100\n01/04/2027,0004,50\n01/04/2027,sub total,150\n01/04/2027,Total,650\n'});
  assert.equal(funded(rd), 650);
  assert.deepEqual(msgs(rd).filter(m => m.includes('left out')), ['“Subtotal” on row 4 equals the sum of the rows above it, $500, so it was left out.', '“sub total” on row 7 equals the sum of the rows above it, $150, so it was left out.', '“Total” on row 8 equals the sum of the other rows, $650, so it was left out.']);
});

test('R3 1b: Sum, ITD, Cumulative and To date count only as the whole label; a name holding total needs two rows and is not summed', () => {
  // "Sum" counts only as the whole label, so "Sum Systems" 50 is an ordinary row with no note. Total 150 = 100 + 50: left out.
  const rd = r3ok({funding: 'date,line,amount\n01/04/2027,0001,100\n01/04/2027,Sum Systems,50\n01/04/2027,Total,150\n'});
  assert.deepEqual([funded(rd), msgs(rd).filter(m => m.startsWith('“'))], [150, ['“Total” on row 4 equals the sum of the other rows, $150, so it was left out.']]);
  // "Total station survey" 50 holds a total word (T3): kept with a note, and then counted, so Total 150 = 100 + 50 is left out (round 6).
  const e = r3ok({funding: 'date,line,amount\n01/04/2027,0001,100\n01/04/2027,Total station survey,50\n01/04/2027,Total,150\n'});
  assert.deepEqual([funded(e), msgs(e)[0]], [150, '“Total station survey” on row 3 holds a total word but does not equal a sum of other rows, so it was counted as an ordinary row.']);
  // "Total" alone, equal to one other row (100), may tie to one row: left out.
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,0001,100\n01/04/2027,Total,100\n'})), 100);
  // "Sum Systems" equal to the single other row is an ordinary row: 100 + 100 = 200. "Sum" alone may tie to one row: 100.
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,0001,100\n01/04/2027,Sum Systems,100\n'})), 200);
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,0001,100\n01/04/2027,Sum,100\n'})), 100);
});

test('R3 1b tiers: T2 ends with total, T3 holds one, T4 is never tested; an inexact tie states its difference', () => {
  const q = rd => msgs(rd).filter(m => m.startsWith('“'));
  const F = rows => r3ok({funding: 'date,line,amount\n' + rows.map(([l, a]) => `01/04/2027,${l},${a}\n`).join('')});
  // T2 "Program total" 900 against 1,000 (600 + 400): no tie, kept with a note, not refused. Funded 600 + 400 + 900 = 1,900.
  let rd = F([['0001', 600], ['0002', 400], ['Program total', 900]]);
  assert.deepEqual([funded(rd), q(rd)], [1900, ['“Program total” on row 4 holds a total word but does not equal a sum of other rows, so it was counted as an ordinary row.']]);
  // T2 may tie to one row: "CLIN 0001 subtotal" 100 = 0001 100, left out. Funded 100.
  assert.equal(funded(F([['0001', 100], ['CLIN 0001 subtotal', 100]])), 100);
  // T3 "Total station survey" 100 = one row of 100: needs two, kept. Funded 200. Against 60 + 40 it ties two rows: left out, funded 100.
  assert.equal(funded(F([['0001', 100], ['Total station survey', 100]])), 200);
  assert.equal(funded(F([['0001', 60], ['0002', 40], ['Total station survey', 100]])), 100);
  // T4: 300,000 + 300,000 against 600,000 with no total word is three funding steps. Funded 1,200,000, no note.
  rd = F([['0001', 300000], ['0002', 300000], ['0003', 600000]]);
  assert.deepEqual([funded(rd), q(rd)], [1200000, []]);
  // Inexact ties: 1,000,500 against 1,000,000 is 0.05 percent off, inside 0.1 percent; 1,000,000.75 is inside $1.
  assert.deepEqual(q(F([['0001', 600000], ['0002', 400000], ['Total', 1000500]])), ['“Total” on row 4 is within $500 of the sum of the other rows, $1,000,000, so it was left out.']);
  assert.deepEqual(q(F([['0001', 600000], ['0002', 400000], ['Total', 1000000.75]])), ['“Total” on row 4 is within $0.75 of the sum of the other rows, $1,000,000, so it was left out.']);
});

test('R3 1b windows: a missed subtotal is still a boundary, nested totals tie at every level, thousands get half a unit per row', () => {
  const F = rows => r3({funding: 'date,line,amount\n' + rows.map(([l, a]) => `01/04/2027,${l},${a}\n`).join('')});
  const q = rd => msgs(rd).filter(m => m.startsWith('“'));
  // Cascade: 300,000 + 200,000 = 500,000, but the first subtotal says 501,500 (0.3 percent, 1,500 off; tolerance is the larger of
  // 0.1 percent, 501.50, and 2 rows x 500 = 1,000, so it misses). Then 100,000 + 50,000 = 150,000 and 70,000 + 30,000 = 100,000.
  const cascade = first => [['0001', 300000], ['0002', 200000], [first, 501500], ['0003', 100000], ['0004', 50000], ['Subtotal', 150000], ['0005', 70000], ['0006', 30000], ['Subtotal', 100000]];
  // T2 first: kept with a note, the other two left out. Funded 300 + 200 + 501.5 + 100 + 50 + 70 + 30 = 1,251,500.
  let rd = F(cascade('CLIN 0001 subtotal'));
  assert.deepEqual([rd.errors, funded(rd), q(rd)], [[], 1251500, ['“CLIN 0001 subtotal” on row 4 holds a total word but does not equal a sum of other rows, so it was counted as an ordinary row.',
    '“Subtotal” on row 7 equals the sum of the rows above it, $150,000, so it was left out.', '“Subtotal” on row 10 equals the sum of the rows above it, $100,000, so it was left out.']]);
  // T1 first: refused with both figures; the other two still tie.
  rd = F(cascade('Subtotal'));
  assert.deepEqual([rd.errors.length, rd.errors[0].row, q(rd).length], [1, 4, 2]);
  // Nested: subtotals 300 (100 + 200) and 400, a section total of 700 back to the start, a third subtotal 1,000, a Total of 1,700.
  rd = F([['0001', 100], ['0002', 200], ['Subtotal', 300], ['0003', 400], ['Subtotal', 400], ['Section total', 700], ['0004', 1000], ['Subtotal', 1000], ['Total', 1700]]);
  assert.deepEqual([rd.errors, funded(rd)], [[], 1700]);
  assert.equal(q(rd)[2], '“Section total” on row 7 equals the sum of the rows from row 2 to row 6, $700, so it was left out.');
  // Thousands: three rows of 1,000 may each hide 500, so a Total of 4,000 against 3,000 ties (1,000 off, tolerance 1,500); 5,000 does not.
  assert.deepEqual(q(F([['0001', 1000], ['0002', 1000], ['0003', 1000], ['Total', 4000]])), ['“Total” on row 5 is within $1,000 of the sum of the other rows, $3,000, so it was left out.']);
  assert.equal(F([['0001', 1000], ['0002', 1000], ['0003', 1000], ['Total', 5000]]).errors.length, 1);
});

test('R3 1c: total labels in the date or month column', () => {
  // Total in the month column: 90 + 95 + 99 + 40 + 42 + 44 = 410K cost, fee 28,700: left out.
  const rd = r3ok({actuals: R3.actuals + 'Total,,410000,28700\n'});
  assert.equal(costs(rd), 410000);
  // To date of 400,000 ties to nothing: refused as a total row, not as a bad month.
  const e = r3({actuals: R3.actuals + 'To date,,400000,28700\n'}).errors[0];
  assert.equal(e.msg, '“To date” makes row 8 a total row, but its cost of $400,000 does not equal the $410,000 the other rows add up to, or any group of them.');
});

test('R3 1a: rollups by line id', () => {
  // Repro r3-05: 0001 600,000 = 0001.1 400,000 + 0001.2 200,000 (fee 42,000 = 28,000 + 14,000): left out, funded 600,000.
  let rd = r3ok({funding: 'date,line,amount,fee\n01/04/2027,0001,600000,42000\n01/04/2027,0001.1,400000,28000\n01/04/2027,0001.2,200000,14000\n'});
  assert.equal(funded(rd), 600000);
  assert.equal(msgs(rd)[0], 'Line 0001 equals the sum of lines 0001.1 and 0001.2 under it, $600,000 with fee $42,000, so its rows were left out.');
  // Actuals: 0001 130,000 each month = 90,000 + 40,000, three months: 390,000 counted once.
  const kids = [1, 2, 3].map(m => `0${m}/2027,0001,130000,9100\n0${m}/2027,0001.1,90000,6300\n0${m}/2027,0001.2,40000,2800\n`).join('');
  assert.equal(costs(r3ok({funding: 'date,line,amount,fee\n01/04/2027,0001,1000000,70000\n', actuals: 'month,line,cost,fee\n' + kids})), 390000);
  // A trailing separator and spaces are dropped: "0001. " is 0001.
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027, 0001. ,600\n01/04/2027,0001.1,400\n01/04/2027,0001.2,200\n'})), 600);
  // Whole segments: 1.10 is not under 1.1, so 1.1 (100) and 1.10 (50) are two lines: 150.
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,1.1,100\n01/04/2027,1.10,50\n'})), 150);
  // A true dotted parent that misses: 0001 700,000 against 600,000; the fee ties (42,000), so only the amount is named.
  const e = r3({funding: 'date,line,amount,fee\n01/04/2027,0001,700000,42000\n01/04/2027,0001.1,400000,28000\n01/04/2027,0001.2,200000,14000\n'}).errors;
  assert.deepEqual([e.length, e[0].msg], [1, 'Line 0001 has lines 0001.1 and 0001.2 under it but is not their sum: its amount is $700,000 and theirs add up to $600,000.']);
  assert.match(e[0].fix, /^If line 0001 is a rollup of the lines under it, remove its rows\. If line 0001 is the whole figure/);
  // Each fix reaches its figure: remove 0001 (600,000), remove the lines under it (700,000), or renumber them (1,300,000).
  assert.equal(funded(r3ok({funding: 'date,line,amount,fee\n01/04/2027,0001.1,400000,28000\n01/04/2027,0001.2,200000,14000\n'})), 600000);
  assert.equal(funded(r3ok({funding: 'date,line,amount,fee\n01/04/2027,0001,700000,42000\n'})), 700000);
  assert.equal(funded(r3ok({funding: 'date,line,amount,fee\n01/04/2027,0001,700000,42000\n01/04/2027,0003,400000,28000\n01/04/2027,0004,200000,14000\n'})), 1300000);
  // Loose relations: 0001 over 0001-A and 0001_B, or 1.0 over 1.1 and 1.2. A tie is left out; no tie leaves ordinary rows, no refusal.
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,0001,600\n01/04/2027,0001-A,400\n01/04/2027,0001_B,200\n'})), 600);
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,0001,700\n01/04/2027,0001-A,400\n01/04/2027,0001_B,200\n'})), 1300);
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,1.0,600\n01/04/2027,1.1,400\n01/04/2027,1.2,200\n'})), 600);
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,1.0,50\n01/04/2027,1.1,400\n01/04/2027,1.2,200\n'})), 650);
});

test('R3 1d: running totals', () => {
  for (const h of ['Cumulative cost', 'cum_cost', 'Cost to date', 'ITD cost', 'CTD', 'Running total']) {
    const e = r3({actuals: `month,${h}\n01/2027,130000\n`}).errors[0];
    assert.equal(e.msg, `The column “${h}” holds running totals, and this page adds the months up itself.`, h);
    assert.equal(e.fix, 'Paste the amount for each month on its own, under a column named cost.');
  }
  // An ordinary header whose cost never falls over six months and at least doubles: 100K, 200K ... 600K. A note only.
  const rd = r3ok({actuals: 'month,cost\n' + [1, 2, 3, 4, 5, 6].map(m => `0${m}/2027,${m}00000`).join('\n') + '\n', forecast: ''});
  assert.ok(msgs(rd).includes('The cost never falls across the 6 months from Jan 2027 to Jun 2027. If these are running totals, paste the amount for each month instead.'));
  // Not on the sample (cost rises 260K to 462K, less than double) or the templates.
  for (const t of [C.SAMPLES, C.TEMPLATES]) assert.ok(!C.readAll(t).warnings.some(w => w.msg.includes('never falls')));
});

test('R3 2: the thousands split is found in every form the page reads as a number', () => {
  // Repro r3-01: each third actual row splits an amount in a form parseNumber reads. Each is refused, as -90,000 is.
  const A = 'month,cost,fee\n01/2027,90000,6300\n02/2027,95000,6650\n03/2027,';
  for (const [cell, as] of [['$ 90,000', '$ 90'], ['€90,000', '€90'], ['£90,000', '£90'], ['90,000-', '90'], ['90,000.00-', '90'], ['$-90,000', '$-90'], ['–90,000', '–90'], ['-90,000', '-90']]) {
    const e = r3({funding: 'date,amount,fee\n01/04/2027,600000,42000\n', actuals: A + cell + '\n'}).errors;
    const [n, g] = cell.split(',');
    assert.deepEqual([e.length, e[0].msg], [1, `Row 4 reads two ways: cost ${as === n ? n : as} and fee ${g}, or cost ${cell}.`], cell);
  }
});

test('R3 6: more than two decimals is rounded to cents with a count; exactly three after a short whole part is refused', () => {
  // Repro r3-06: 1,000,000 ÷ 12 = 83,333.3333...: two cells rounded to 83,333.33.
  const rd = r3ok({forecast: 'month,cost\n04/2027,83333.3333333333\n05/2027,83333.3333333333\n'});
  assert.deepEqual(rd.d.forecast.map(r => r.cost), [83333.33, 83333.33]);
  assert.ok(rd.warnings.some(w => w.msg === '2 amounts had more than two digits after the point and were rounded to cents.'));
  // 90,000.1234 to 90,000.12 and 6,300.0086 to 6,300.01.
  const a = r3ok({actuals: 'month,cost,fee\n01/2027,90000.1234,6300.0086\n02/2027,95000,6650\n03/2027,99000,6930\n'});
  assert.deepEqual([a.d.actuals[0].cost, a.d.actuals[0].fee], [90000.12, 6300.01]);
  assert.deepEqual(C.readMoney('0.125'), {v: 0.13, rounded: true});
  assert.equal(C.readMoney('600.000').fix, 'Amounts take at most two digits after the point. If the point separates thousands, write 600000; if it is a decimal point, write 600.00.');
});

test('R3 7: a 3-digit line id after a fee under 1,000 reads two ways, with its own fix', () => {
  const e = r3({actuals: 'month,cost,fee,line\n01/2027,8000,560,001\n02/2027,8000,560,"001"\n03/2027,8000,560,"001"\n', funding: 'date,line,amount\n01/04/2027,001,600000\n'}).errors;
  assert.deepEqual([e.length, e[0].msg, e[0].fix], [1, 'Row 2 reads two ways: fee 560 and line 001, or fee 560,001.',
    'If 001 is a line id, put it in quotes, as "001", or paste the cells from Excel, which arrive tab-separated. If 560,001 is one amount, write 560001.']);
  // Following the fix: quoted ids read as line 001 with fee 560.
  const rd = r3ok({actuals: 'month,cost,fee,line\n01/2027,8000,560,"001"\n02/2027,8000,560,"001"\n03/2027,8000,560,"001"\n', funding: 'date,line,amount\n01/04/2027,001,600000\n'});
  assert.deepEqual([rd.d.actuals[0].fee, rd.d.actuals[0].ln], [560, '001']);
});

test('R3 4: the lead line, the CSV and the copied table use the shown figures', () => {
  // Repro r3-04 (whole dollars, trailing 3 months). Projected months are 97,216.67 cost and 7,114.67 fee: shown $97,217 and $7,115.
  const t = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'r3-sample.json'), 'utf8')).whole;
  const r = C.analyze(C.readAll(t).d, {basis: 't3'}), rows = C.monthRows(r), jun = rows.find(x => x[0] === 'Jun 2027'), may = rows.find(x => x[0] === 'May 2027');
  // Trailing 3 = Mar to May: cost (141,820 + 52,975 + 96,855) ÷ 3 = 97,216.67, fee (4,779 + 13,202 + 3,363) ÷ 3 = 7,114.67.
  // Jun cumulative spend = May's 1,211,082 + 97,217 + 7,115 = 1,315,414; remaining 1,665,140 − 1,315,414 = 349,726, as the page shows.
  assert.deepEqual([jun[2], jun[3], may[5], jun[5], jun[7]], [97217, 7115, 1211082, 1315414, 349726]);
  assert.equal(jun[5], may[5] + jun[2] + jun[3]);
  assert.equal(jun[7], jun[6] - jun[5]);
  for (const row of rows.slice(1)) for (const v of row.slice(2, 10)) assert.ok(v === '' || Number.isInteger(v), `whole dollars only: ${v}`);
  // The lead's "left at" figure is the last row's Remaining as shown.
  assert.equal(C.shown(r, r.bases.t3.end).remaining, rows[rows.length - 1][7]);
});

// ---------- fix round 4 ----------
const FD = 'date,line,amount,fee\n01/04/2027,0001,600000,42000\n01/04/2027,0002,400000,28000\n';
const q4 = rd => msgs(rd).filter(m => !m.startsWith('Funding actions have') && !m.startsWith('Line') && !/no (cost|funding)/.test(m));

test('R4 1: a blank fee on a total row is not compared', () => {
  // 600,000 + 400,000 = 1,000,000 (fee 42,000 + 28,000 = 70,000). Each label with a blank fee ties on its amount: funded 1,000,000.
  for (const l of ['Total', 'Program total', 'Total funded']) {
    const rd = r3ok({funding: FD + `01/04/2027,${l},1000000,\n`});
    assert.deepEqual([funded(rd), q4(rd)], [1000000, [`“${l}” on row 4 equals the sum of the other rows, $1,000,000 with fee $70,000, so it was left out.`]], l);
  }
  // A stated fee that misses (60,000 against 70,000) is refused, and the message says the amount ties. Removing the row gives 1,000,000.
  const e = r3({funding: FD + '01/04/2027,Total,1000000,60000\n'}).errors;
  assert.deepEqual([e.length, e[0].msg], [1, '“Total” makes row 4 a total row: its amount equals the sum of the other rows, $1,000,000, but its fee of $60,000 is not their $70,000.']);
  // "Total labor" (T3) over a one-row group of 10,000 is kept, and the note says what it does equal. 10 + 10 + 11 + 5 + 12 = 48,000.
  const rd = r3ok({actuals: 'month,line,cost\n01/2027,0001,10000\n01/2027,Total labor,10000\n02/2027,0001,11000\n02/2027,0002,5000\n03/2027,0001,12000\n'});
  assert.equal(costs(rd), 48000);
  assert.ok(msgs(rd).includes('“Total labor” on row 3: it equals the rows above it, $10,000, but a name that holds a total word needs two rows to be read as a total, so it was counted as an ordinary row.'));
});

test('R4 2: a running-total column beside the amount is not used; one in place of the amount is refused, and its fix clears it', () => {
  for (const [k, t, want, h] of [['actuals', 'month,cost,fee,cumulative cost\n01/2027,90000,6300,90000\n02/2027,95000,6650,185000\n03/2027,99000,6930,284000\n', 284000, 'cumulative cost'],
    ['actuals', 'month,cost,ITD\n01/2027,90000,90000\n02/2027,95000,185000\n', 185000, 'ITD'],
    ['funding', 'date,amount,funded to date\n01/04/2027,600000,600000\n03/16/2027,400000,1000000\n', 1000000, 'funded to date'],
    ['actuals', 'month,cost,running notes\n01/2027,90000,ok\n', 90000, 'running notes']]) {
    const rd = r3ok({[k]: t}), got = k === 'funding' ? funded(rd) : costs(rd);
    assert.deepEqual([got, rd.ignored.some(x => x.endsWith(': ' + h))], [want, true], h);
  }
  const e = r3({actuals: 'month,cumulative cost\n01/2027,90000\n02/2027,185000\n'}).errors[0];
  assert.deepEqual([e.msg, e.fix], ['The column “cumulative cost” holds running totals, and this page adds the months up itself.', 'Paste the amount for each month on its own, under a column named cost.']);
  // Following the fix: a cost column with 90,000 and 95,000 beside it reads 185,000.
  assert.equal(costs(r3ok({actuals: 'month,cost,cumulative cost\n01/2027,90000,90000\n02/2027,95000,185000\n'})), 185000);
});

test('R4 3a: a total label in a column the page does not read, and line columns named CLIN No.', () => {
  // Element column: Jan 60 + 30 = 90 (Total 90), Feb 62 + 31 = 93 (Total 93). Cost 183,000.
  let rd = r3ok({actuals: 'month,element,cost,fee\n01/2027,Labor,60000,4200\n01/2027,Material,30000,2100\n01/2027,Total,90000,6300\n02/2027,Labor,62000,4340\n02/2027,Material,31000,2170\n02/2027,Total,93000,6510\n'});
  assert.equal(costs(rd), 183000);
  assert.equal(r3ok({funding: 'date,description,amount,fee\n01/04/2027,CLIN 0001 increment,600000,42000\n01/04/2027,CLIN 0002 increment,400000,28000\n01/04/2027,Total,1000000,70000\n'}).d.funding.length, 2);
  for (const h of ['CLIN No.', 'CLIN #', 'Line no', 'Line number']) {
    rd = r3ok({funding: `date,${h},amount,fee\n01/04/2027,0001,600000,42000\n01/04/2027,0002,400000,28000\n01/04/2027,Total,1000000,70000\n`});
    assert.deepEqual([funded(rd), rd.d.funding.map(r => r.ln)], [1000000, ['0001', '0002']], h);
  }
});

test('R4 3b: SLINs and space-separated ids are loose children of their CLIN', () => {
  // 0001AA 400,000 + 0001AB 200,000 = 600,000 = 0001: the parent is left out. Funded 600,000.
  let rd = r3ok({funding: 'date,line,amount\n01/04/2027,0001,600000\n01/04/2027,0001AA,400000\n01/04/2027,0001AB,200000\n'});
  assert.deepEqual([funded(rd), msgs(rd)[0]], [600000, 'Line 0001 equals the sum of lines 0001AA and 0001AB under it, $600,000, so its rows were left out.']);
  assert.equal(funded(r3ok({funding: 'date,line,amount\n01/04/2027,0001,600000\n01/04/2027,0001 01,400000\n01/04/2027,0001 02,200000\n'})), 600000);
  // No tie: 0001 700,000 against 600,000. All three counted, 1,300,000, with a note giving both figures.
  rd = r3ok({funding: 'date,line,amount\n01/04/2027,0001,700000\n01/04/2027,0001AA,400000\n01/04/2027,0001AB,200000\n'});
  assert.equal(funded(rd), 1300000);
  assert.ok(msgs(rd).includes('Line 0001 has lines 0001AA and 0001AB under it but is not their sum: its amount is $700,000 and theirs add up to $600,000, so each was counted as a separate line.'));
});

test('R4 3c: more whole-label total phrases, trailing punctuation ignored', () => {
  // Each ties 600,000 + 400,000 = 1,000,000 with fee 70,000: funded 1,000,000.
  for (const l of ['Cum', 'YTD', 'FYTD', 'CTD', 'Inception to date', 'Funded to date', 'Sum:', 'TOTAL:', 'Total.'])
    assert.equal(funded(r3ok({funding: FD + `01/04/2027,${l},1000000,70000\n`})), 1000000, l);
});

test('R4 3d: a row with no label that equals the rows above it is kept and named', () => {
  // 600,000 + 400,000 = 1,000,000 on a row with a blank line: counted (2,000,000), with a note.
  const rd = r3ok({funding: FD + '01/04/2027,,1000000,70000\n'});
  assert.equal(funded(rd), 2000000);
  assert.ok(msgs(rd).includes('Row 4 equals the sum of all the rows above it, $1,000,000 with fee $70,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.'));
  // Removing it gives 1,000,000. A blank-line row that equals nothing (500,000) gets no note.
  assert.equal(funded(r3ok({funding: FD})), 1000000);
  assert.ok(!msgs(r3ok({funding: FD + '01/04/2027,,500000,35000\n'})).some(m => m.includes('It was counted')));
});

// ---------- fix round 5: the sum-row contract ----------
const fund = rows => 'date,line,amount,fee\n' + rows.map(r => r.join(',')).join('\n') + '\n';
const D1 = '01/04/2027';

test('R5 A1, B: strong labels tie to one row or more, are refused on no tie, and need no date', () => {
  // 600,000 + 400,000 = 1,000,000, fee 70,000: each strong label is left out. Funded 1,000,000.
  for (const l of ['Cumulative to date', 'Contract to date', 'Program to date', 'ETC', 'Estimate to complete', 'To go', 'Remaining', 'All', 'All CLINs', 'All lines', 'Sum:'])
    assert.equal(funded(r3ok({funding: FD + `${D1},${l},1000000,70000\n`})), 1000000, l);
  // "All" at 900,000 ties to nothing: refused with both figures.
  assert.equal(r3({funding: FD + `${D1},All,900000,70000\n`}).errors[0].msg, '“All” makes row 4 a total row, but its amount of $900,000 does not equal the $1,000,000 the other rows add up to, or any group of them.');
  // r5-03: a blank date on a labelled total is not asked for. 60 + 30 + 62 = 152,000; 60 + 30 = 90,000.
  assert.equal(funded(r3ok({funding: FD + ',Total,1000000,70000\n'})), 1000000);
  assert.equal(costs(r3ok({actuals: 'month,line,cost\n01/2027,0001,60000\n01/2027,0002,30000\n02/2027,0001,62000\n,Grand total,152000\n'})), 152000);
  assert.equal(costs(r3ok({actuals: 'month,element,cost\n01/2027,Labor,60000\n01/2027,Material,30000\n,Total,90000\n'})), 90000);
});

test('R5 A2: a total word anywhere in any text cell', () => {
  // Description cells: two rows of 600,000 and 400,000, so labels that do not end with the word need two rows, and have them.
  for (const l of ['Grand total (all CLINs)', 'Total for CLINs 0001-0002', 'Total direct'])
    assert.equal(funded(r3ok({funding: `date,description,amount\n${D1},CLIN 0001,600000\n${D1},CLIN 0002,400000\n${D1},${l},1000000\n`})), 1000000, l);
  // Element per month (r5-01): 60 + 30 = 90 and 62 + 31 = 93: cost 183,000.
  assert.equal(costs(r3ok({actuals: 'month,element,cost\n01/2027,Labor,60000\n01/2027,Material,30000\n01/2027,Total cost,90000\n02/2027,Labor,62000\n02/2027,Material,31000\n02/2027,Total cost,93000\n'})), 183000);
  // "Total direct" over one row of 60,000: needs two, so counted with a note. 60 + 60 = 120,000.
  const rd = r3ok({actuals: 'month,element,cost\n01/2027,Labor,60000\n01/2027,Total direct,60000\n'});
  assert.equal(costs(rd), 120000);
  assert.ok(msgs(rd).includes('“Total direct” on row 3: it equals the one other row, $60,000, but a name that holds a total word needs two rows to be read as a total, so it was counted as an ordinary row.'));
});

test('R5 A3 (round 8): a weak word marks nothing; a row that equals the rows above it is counted and named', () => {
  // "Overall program" 1,000,000 = 600,000 + 400,000 to the cent: counted, 2,000,000, with a note naming it.
  const rd = r3ok({funding: FD + `${D1},Overall program,1000000,70000\n`});
  assert.deepEqual([funded(rd), msgs(rd).filter(m => m.startsWith('Row 4'))], [2000000, ['Row 4 (“Overall program”) equals the sum of all the rows above it, $1,000,000 with fee $70,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.']]);
  // "Summary review" 100 against one row of 100: one row is not a group, so no note. 100 + 100 = 200.
  const r2 = r3ok({funding: `date,line,amount\n${D1},0001,100\n${D1},Summary review,100\n`});
  assert.deepEqual([funded(r2), msgs(r2).filter(m => m.includes('It was counted'))], [200, []]);
});

test('R5 A4 (round 8): a row with no date or month and no total label is refused, tie or not', () => {
  for (const amt of ['1000000,70000', '50000,3500']) {
    const e = r3({funding: FD + `,0003,${amt}\n`}).errors[0];
    assert.deepEqual([e.msg, e.fix], ['Row 4 has no date, so it cannot be placed in a month.', 'Enter its date as MM/DD/YYYY, or remove the row if it is a total.']);
  }
  // Dated, it is a fourth action. 600 + 400 + 50 = 1,050,000.
  assert.equal(funded(r3ok({funding: FD + `${D1},0003,50000,3500\n`})), 1050000);
});

test('R5 A5: a row with no label is named when it equals the other rows of its month', () => {
  // The unlabelled 1,000,000 sits above 600,000 and 400,000, all in January. Counted (2,000,000), with a note.
  const rd = r3ok({funding: `date,line,amount\n${D1},,1000000\n${D1},0001,600000\n${D1},0002,400000\n`});
  assert.equal(funded(rd), 2000000);
  assert.ok(msgs(rd).includes('Row 2 equals the sum of the other Jan 2027 rows, $1,000,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.'));
});

test('R5 A6: four-digit CLIN over two-digit SLIN numbers; shorter ids are not', () => {
  assert.equal(funded(r3ok({funding: `date,line,amount\n${D1},0001,600000\n${D1},000101,400000\n${D1},000102,200000\n`})), 600000);
  // 1 is not over 101 and 102: three lines, 100 + 50 + 50 = 200.
  assert.equal(funded(r3ok({funding: `date,line,amount\n${D1},1,100\n${D1},101,50\n${D1},102,50\n`})), 200);
});

test('R5 C: a row with no marker is never left out, and is named when it equals the rows above it', () => {
  // 600,000 + 400,000 and a third row of 1,000,000: three actions, 2,000,000, the third named, with or without a line column.
  let rd = r3ok({funding: `date,amount,fee\n${D1},600000,42000\n${D1},400000,28000\n${D1},1000000,70000\n`});
  assert.deepEqual([funded(rd), q4(rd)], [2000000, ['Row 4 equals the sum of all the rows above it, $1,000,000 with fee $70,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.']]);
  rd = r3ok({funding: FD + `${D1},0003,1000000,70000\n`});
  assert.deepEqual([funded(rd), q4(rd).filter(m => m.includes('It was counted'))], [2000000, ['Row 4 (“0003”) equals the sum of all the rows above it, $1,000,000 with fee $70,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.']]);
});

test('R5 D: a refusal names every other candidate still counted, and its fix reaches the right figure', () => {
  // Labor 60,000; "Total labor" 60,000 ties one row only (needs two), so counted; Material 30,000; Total 95,000 ties nothing.
  // The refusal quotes the rows counted: 60 + 60 + 30 = 150,000.
  const t = 'month,element,cost\n01/2027,Labor,60000\n01/2027,Total labor,60000\n01/2027,Material,30000\n01/2027,Total,95000\n';
  const e = r3({actuals: t}).errors[0];
  assert.equal(e.msg, '“Total” makes row 5 a total row, but its cost of $95,000 does not equal the $150,000 the other rows add up to, or any group of them. Rows that may also be totals and are still counted: “Total labor” on row 3.');
  assert.equal(e.fix, 'Remove the total row, and any row named above that is also a total. If it is a real line, rename it so its label does not read as a total.');
  // Removing both gives 60 + 30 = 90,000.
  assert.equal(costs(r3ok({actuals: 'month,element,cost\n01/2027,Labor,60000\n01/2027,Material,30000\n'})), 90000);
  // r5-01: Total direct 90,000 over Labor and Material, then G&A 9,000, then Total 99,000: both left out, 99,000.
  assert.equal(costs(r3ok({actuals: 'month,element,cost\n01/2027,Labor,60000\n01/2027,Material,30000\n01/2027,Total direct,90000\n01/2027,G&A,9000\n01/2027,Total,99000\n'})), 99000);
});

test('R5 E: one check line per box with the same figures as the notes', () => {
  // FD plus a tied Total: 2 rows, 1,000,000, 1 left out. A SLIN parent: 2 rows, 600,000, 1 left out.
  assert.equal(r3ok({funding: FD + `${D1},Total,1000000,70000\n`}).checks.funding, '2 rows used, $1,000,000; 1 total row left out');
  assert.equal(r3ok({funding: `date,line,amount\n${D1},0001,600000\n${D1},0001AA,400000\n${D1},0001AB,200000\n`}).checks.funding, '2 rows used, $600,000; 1 total row left out');
  // Actuals: 90 + 95 + 99 + 40 + 42 + 44 = 410,000 over 6 rows, nothing left out.
  assert.equal(r3ok({}).checks.actuals, '6 rows used, $410,000');
});

test('R5 F: a month that cannot be run is never named as met, in the slab, the commentary or the table', () => {
  const t = {facts: 'field,value\nestimated_cost,17000.68\nfunding,full\npop_end,02/04/2029\nnotice_days,89\ncontract,Invented s11-101\n',
    funding: 'date,amount\n05/29/2028,20321.57\n', actuals: 'month,cost\n10/2027,1107.78\n11/2027,1157.09\n12/2027,1005.89\n01/2028,840\n02/2028,1362.19\n',
    forecast: 'month,cost\n03/2028,792.37\n04/2028,1349.20\n05/2028,1561.81\n06/2028,1494.35\n08/2028,1613.87\n09/2028,1708.24\n10/2028,837\n11/2028,1743.75\n12/2028,1768.83\n01/2029,1699.73\n02/2029,1060.15\n'};
  const r = C.analyze(C.readAll(t).d, {basis: 'forecast'});
  // The window of 89 days from Apr, May and Jun 2028 reaches Jul 2028, which has no forecast row.
  assert.equal(C.noticeState(r).text, 'Notice test cannot be run from Apr 2028: no forecast for Jul 2028');
  assert.ok(C.commentary(r).some(p => p.includes('cannot be run from then: the forecast has no figure for Jul 2028.')));
  assert.ok(!C.commentary(r).some(p => /first met/.test(p)));
  for (const m of r.months) if (m.missing.length) assert.equal(m.met, false, C.monthLabel(m.month));
});

test('R5 G: the README prints every marker word the code uses', () => {
  // Only the Sum rows section counts, and each entry must appear as whole words ("all" inside "allowance" does not count).
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8'), sec = readme.slice(readme.indexOf('### Sum rows'), readme.indexOf('\n## ', readme.indexOf('### Sum rows'))).toLowerCase();
  assert.ok(sec.length > 500, 'the Sum rows section is there');
  const whole = w => new RegExp(`(^|[^a-z0-9])${w.replace(/[-]/g, '\\-')}([^a-z0-9]|$)`).test(sec);
  for (const w of [...C.STRONG, ...C.TOTAL_WORDS, ...C.WEAK, ...C.LABEL_COLS]) assert.ok(whole(w), w);
  assert.ok(!whole('zzz all lines zzz'), 'the check rejects a phrase that is not there');
});

// ---------- fix round 6 ----------
const act = t => C.readTable('actuals', t), tot = (o, k = 'cost') => Math.round(o.rows.reduce((a, r) => a + r[k], 0) * 100) / 100;

test('R6 1: a true total over a real row whose name holds a marker word ties, and a refusal quotes the rows counted', () => {
  // Round 9: a whole label cell Summary, Combined or Overall ties to the cent over two rows or more. "Summary" 65,000 = Labor
  // 60,000 + "Overall program management" 5,000 (and 67,000 in May): both left out, 132,000.
  let o = C.readTable('forecast', 'month,element,cost\n04/2027,Labor,60000\n04/2027,Overall program management,5000\n04/2027,Summary,65000\n05/2027,Labor,62000\n05/2027,Overall program management,5000\n05/2027,Summary,67000\n');
  assert.deepEqual([o.errors, tot(o), o.summary], [[], 132000, '4 rows used, $132,000; 2 total rows left out']);
  assert.equal(o.warnings[0].msg, '“Summary” on row 4 equals the sum of the rows above it, $65,000, so it was left out. If it is not a total, replace “Summary” with the row\'s own name and build again.');
  // Overall 15,000 = 10,000 + 5,000; Combined 42,000 = 40,000 + 2,000.
  assert.equal(tot(act('month,element,cost\n01/2027,Labor,10000\n01/2027,Overall program management,5000\n01/2027,Overall,15000\n')), 15000);
  assert.equal(tot(act('month,element,cost\n01/2027,Labor,40000\n01/2027,Summary report,2000\n01/2027,Combined,42000\n')), 42000);
  // A weak label that ties to nothing is an ordinary row the naming scan still tests: "Summary" 42,000 over a Notes total of
  // 30,000 (named) and Travel 12,000 is named too. 10 + 20 + 30 + 12 + 42 = 114,000.
  o = act('month,element,cost,notes\n01/2027,Labor,10000,\n01/2027,Material,20000,\n01/2027,,30000,Total\n01/2027,Travel,12000,\n01/2027,Summary,42000,\n');
  assert.deepEqual([tot(o), o.warnings.map(w => w.row)], [114000, [4, 6]]);
  // Over "Total station survey": 10,000.25 + 20,000.50 + 5,000.10 = 35,000.85, for a weak label, an ending and a mid total word.
  for (const l of ['Combined', 'Program total', 'Total cost'])
    assert.equal(tot(act(`month,element,cost\n01/2027,Labor,10000.25\n01/2027,Material,20000.50\n01/2027,Total station survey,5000.10\n01/2027,${l},35000.85\n`)), 35000.85, l);
  // Monthly: 60,000.10 + 5,000.20 + 30,000 = 95,000.30 and 62,000.10 + 5,000.20 + 31,000 = 98,000.30. Total 193,000.60.
  o = act('month,element,cost\n01/2027,Labor,60000.10\n01/2027,Total station survey,5000.20\n01/2027,Material,30000\n01/2027,Total cost,95000.30\n02/2027,Labor,62000.10\n02/2027,Total station survey,5000.20\n02/2027,Material,31000\n02/2027,Total cost,98000.30\n');
  assert.equal(tot(o), 193000.6);
  assert.ok(!o.warnings.some(w => w.msg.startsWith('“Total cost”') && /does not equal/.test(w.msg)), 'no note says a true total equals nothing');
  // Strong "Total" 15,000 = 10,000 + 5,000: left out. At 17,000 (past the 2 x $500 rounding allowance) it is refused, quoting the 15,000 counted.
  assert.equal(tot(act('month,element,cost\n01/2027,Labor,10000\n01/2027,Total station survey,5000\n01/2027,Total,15000\n')), 15000);
  assert.equal(act('month,element,cost\n01/2027,Labor,10000\n01/2027,Total station survey,5000\n01/2027,Total,17000\n').errors[0].msg,
    '“Total” makes row 4 a total row, but its cost of $17,000 does not equal the $15,000 the other rows add up to, or any group of them. Rows that may also be totals and are still counted: “Total station survey” on row 3.');
});

test('R6 3: a word in a column the page does not read marks nothing; line All on every row is refused', () => {
  // 100,000 + 110,000 + 120,000 = 330,000 with a type column of ETC; 600,000 + 400,000 with status Remaining or applies_to All.
  assert.equal(tot(C.readTable('forecast', 'month,line,cost,type\n04/2027,0001,100000,ETC\n05/2027,0001,110000,ETC\n06/2027,0001,120000,ETC\n')), 330000);
  assert.equal(tot(C.readTable('funding', 'date,line,amount,status\n10/01/2026,0001,600000,Obligated\n01/04/2027,0002,400000,Remaining\n'), 'amount'), 1000000);
  assert.equal(tot(C.readTable('funding', 'date,line,amount,applies_to\n10/01/2026,0001,600000,0001\n01/04/2027,0001,400000,All\n'), 'amount'), 1000000);
  // Line "All" on every row: each All is a total of nothing, so the box is refused, as at 6a85b00.
  assert.equal(C.readTable('funding', 'date,line,amount\n10/01/2026,All,500000\n01/04/2027,All,500000\n').errors.length, 2);
});

test('R6 4: the forecast line states the rows and dollars the engine uses', () => {
  // Actuals end Mar 2027, the period ends Dec 2027. Feb and Mar 2027 (early) and Jan 2028 (late) are not used: 2 rows, 300,000.
  const rd = r3ok({forecast: 'month,cost\n02/2027,100000\n03/2027,100000\n04/2027,150000\n05/2027,150000\n01/2028,50000\n'});
  assert.equal(rd.checks.forecast, '2 rows used, $300,000; 3 not used, see the notes');
  assert.equal(sum3(rd.d.forecast, 'cost'), 300000);
});

test('R6 5: a row equal to all rows above it in a table with no label column, and running totals in actuals from four months', () => {
  const F = t => r3ok({funding: t});
  assert.ok(msgs(F(`date,amount\n${D1},600000\n${D1},400000\n${D1},1000000\n`)).includes('Row 4 equals the sum of all the rows above it, $1,000,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.'));
  // 1,000,000 first, then 600,000 and 400,000 in the same month: the first is named by its month.
  assert.ok(msgs(F(`date,amount\n${D1},1000000\n${D1},600000\n${D1},400000\n`)).includes('Row 2 equals the sum of the other Jan 2027 rows, $1,000,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.'));
  // 100, 210, 330, 450 thousand: four months, never falling, 4.5 times the first. 100, 120, 150, 200: only twice, no note.
  const run = v => msgs(r3ok({actuals: 'month,cost\n' + v.map((x, i) => `0${i + 1}/2027,${x}000`).join('\n') + '\n', forecast: ''}));
  assert.ok(run([100, 210, 330, 450]).includes('The cost never falls across the 4 months from Jan 2027 to Apr 2027. If these are running totals, paste the amount for each month instead.'));
  assert.ok(!run([100, 120, 150, 200]).some(m => m.includes('never falls')));
});

test('R6 6: the box line goes stale on typing, and a refused file drop keeps the other boxes\' lines', () => {
  // UI code: checked in the source, and by hand in a browser (see PROJECT_STATE).
  assert.match(html, /ta\.addEventListener\('input', \(\) => \{ const c = \$\('#chk-' \+ k\)/);
  assert.match(html, /if \(rd\.checks\) for \(const k of \['funding', 'actuals', 'forecast'\]\)/);
  assert.match(html, /\$\{file\.name\} was not read: workbooks cannot be read directly\./);
});

test('R6 2: whole-thousand rows and a total each rounded to thousands still tie (the rounding rule was kept)', () => {
  // 12,000 + 17,000 = 29,000 shown; the true sum rounds to 30,000. Two rows allow 2 x 500 = 1,000: Total left out, 29,000.
  assert.equal(tot(act('month,element,cost\n01/2027,Labor,12000\n01/2027,Material,17000\n01/2027,Total,30000\n')), 29000);
});

// ---------- fix round 7 ----------
const MONTHLY = h => `month,${h},cost\n01/2027,Labor,60000\n01/2027,Material,30000\n01/2027,Total,90000\n02/2027,Labor,62000\n02/2027,Material,31000\n02/2027,Total,93000\n`;

test('R7 1 (round 8): a total word outside the date, line and label columns never leaves a row out, and a row that ties is named', () => {
  // 60,000 + 30,000 = 90,000 and 62,000 + 31,000 = 93,000. In a label column (Cost element) both Total rows are left out: 183,000.
  let o = act(MONTHLY('Cost element'));
  assert.deepEqual([o.errors, tot(o), o.summary], [[], 183000, '4 rows used, $183,000; 2 total rows left out']);
  // In any other column the page does not read the word: 366,000, and each Total row is named with the group it equals.
  for (const h of ['CLIN description', 'Labor category', 'Notes', 'Resource']) {
    o = act(MONTHLY(h));
    assert.deepEqual([o.errors, tot(o), o.warnings.map(w => w.msg)], [[], 366000, ['Row 4 equals the sum of all the rows above it, $90,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.', 'Row 7 equals the sum of the rows from row 5 to row 6, $93,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.']], h);
  }
  // A January Total of 95,000 ties to nothing: counted with no note; February's is named. 60 + 30 + 95 + 62 + 31 + 93 = 371,000.
  o = act(MONTHLY('Notes').replace('90000', '95000'));
  assert.deepEqual([o.errors, tot(o), o.warnings.length], [[], 371000, 1]);
  // A status column of All, Remaining or ETC marks nothing: 600,000 + 400,000 + 300,000 = 1,300,000, no note.
  const f = C.readTable('funding', 'date,amount,status\n10/01/2026,600000,All\n01/04/2027,400000,Remaining\n03/01/2027,300000,ETC\n');
  assert.deepEqual([tot(f, 'amount'), f.warnings], [1300000, []]);
});

test('R7 2: a box where every row is marked, and rows with no date or month', () => {
  // Total labor 60,000 and Total material 30,000 are counted; Total 90,000 is their sum and left out: 90,000.
  const o = act('month,element,cost\n01/2027,Total labor,60000\n01/2027,Total material,30000\n01/2027,Total,90000\n');
  assert.deepEqual([o.errors, tot(o)], [[], 90000]);
  // Every date or month blank: refused, naming each row, so analyze never runs on rows with no month.
  for (const [k, t] of [['funding', 'date,line,amount,fee\n,0001,2800000,196000\n,0002,1500000,105000\n'], ['actuals', 'month,line,cost,fee\n,0001,210000,14700\n,0002,100000,7000\n'],
    ['forecast', 'month,line,cost,fee\n,0001,390000,27300\n,0002,200000,14000\n'], ['funding', 'date,line,amount\n,All,600000\n,All,400000\n'], ['actuals', 'month,line,cost\n01/2027,0001,90000\n,Total labor,5000\n']]) {
    const rd = r3({[k]: t});
    assert.ok(rd.errors.length && rd.errors.every(e => e.row && /no (date|month)|a total row/.test(e.msg)), `${k}: ${JSON.stringify(rd.errors.map(e => e.msg))}`);
  }
  assert.equal(r3({actuals: 'month,line,cost\n01/2027,0001,90000\n,Total labor,5000\n'}).errors[0].msg, '“Total labor” on row 3 has no month, so it cannot be placed in a month.');
});

test('R7 3: a row left out as a total says how to keep it', () => {
  const note = t => C.readTable('actuals', t).warnings.map(w => w.msg).find(m => m.includes('left out'));
  // "Program total" 30,000 = 10,000 + 20,000; strong "Total" within 2 x 500 of 29,000; line All equal to the one other action.
  assert.equal(note('month,element,cost\n01/2027,Labor,10000\n01/2027,Material,20000\n01/2027,Program total,30000\n'),
    '“Program total” on row 4 equals the sum of the other rows, $30,000, so it was left out. If it is not a total, take “total” out of its label and build again.');
  assert.equal(note('month,element,cost\n01/2027,Labor,12000\n01/2027,Material,17000\n01/2027,Total,30000\n'),
    '“Total” on row 4 is within $1,000 of the sum of the other rows, $29,000, so it was left out. If it is not a total, replace “Total” with the row\'s own name and build again.');
  assert.match(C.readTable('funding', 'date,line,amount\n10/01/2026,0001,500000\n01/04/2027,All,500000\n').warnings[0].msg, /If it is not a total, replace “All” with the row's own line and build again\.$/);
  // A total word gets no $500 a row allowance: "Total station survey" 30,000 against 29,000 is counted, with a note.
  const o = act('month,element,cost\n01/2027,Labor,12000\n01/2027,Material,17000\n01/2027,Total station survey,30000\n');
  assert.deepEqual([tot(o), o.warnings.map(w => w.msg)], [59000, ['“Total station survey” on row 4 holds a total word but does not equal a sum of other rows, so it was counted as an ordinary row.']]);
});

// ---------- fix round 8: one sum-row rule, and its invariant ----------
test('R8 1: a strong label outside the date, line and label columns is counted and named; inside them it ties and is left out', () => {
  const N = 'It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.';
  for (const w of ['All', 'Remaining', 'ETC', 'To go', 'ITD', 'YTD', 'CTD', 'Cum', 'Inception to date', 'Contract to date', 'Estimate to complete', 'All CLINs']) {
    // r8-01: in Resource, 60 + 30 = 90 and 62 + 31 = 93 are counted twice, 366,000, and each total row is named.
    const o = act(MONTHLY('Resource').replace(/Total/g, w));
    assert.deepEqual([tot(o), o.warnings.map(x => x.row)], [366000, [4, 7]], w);
    assert.equal(o.warnings[0].msg, `Row 4 equals the sum of all the rows above it, $90,000. ${N}`, w);
    // In a label column (Element) the same word ties and both rows are left out: 183,000.
    assert.equal(tot(act(MONTHLY('Element').replace(/Total/g, w))), 183000, w);
  }
});

test('R8 2: Columns not used never lists a column the page reads for total words', () => {
  // Description is read for total words and is not listed; CLIN description and Notes are not read, and are listed.
  const o = C.readTable('actuals', 'month,line,Description,CLIN description,Notes,cost\n01/2027,0001,Labor,Labor,rework,60000\n');
  assert.deepEqual(o.ignored, ['CLIN description', 'Notes']);
  for (const h of C.LABEL_COLS) assert.deepEqual(C.readTable('actuals', `month,${h},cost\n01/2027,Labor,60000\n`).ignored, [], h);
});

test('R8 3: invariant over seeded boxes: a row that ties is left out with a note or counted with a note; none leaves without a note', () => {
  // Round 9: boxes also carry a fee column, line-id rollups (a CLIN row over its two SLINs) and totals above their group.
  let s = 8; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = a => a[Math.floor(rnd() * a.length)], WORDS = ['Total', 'Subtotal', 'All', 'ETC', 'YTD', 'Remaining', 'Total cost', 'Cum', 'Summary'];
  let boxes = 0, planted = 0, out = 0, named = 0, refused = 0;
  for (const kind of ['funding', 'actuals', 'forecast']) for (const mode of ['thousands', 'dollars', 'cents']) for (const plant of ['none', 'listed', 'unlisted']) for (let b = 0; b < 6; b++) {
    const lines = ['none', 'flat', 'rollup'][b % 3], fee = b % 2 === 1, above = b >= 3, A = kind === 'funding' ? 'amount' : 'cost';
    const cents = () => { const c = Math.round((kind === 'funding' ? 100000 + rnd() * 900000 : 5000 + rnd() * 60000) * 100); return mode === 'thousands' ? Math.round(c / 100000) * 100000 : mode === 'dollars' ? Math.round(c / 100) * 100 : c; };
    const f = c => (c / 100).toFixed(mode === 'cents' ? 2 : 0), fe = c => Math.round(c * 0.07 / (mode === 'cents' ? 1 : 100)) * (mode === 'cents' ? 1 : 100);
    const lines0 = [`${kind === 'funding' ? 'date' : 'month'},line,element,${A}${fee ? ',fee' : ''},notes`], tops = [], cell = (w, ln, el, c, fc, note) => `${w},${ln},${el},${f(c)}${fee ? ',' + f(fc) : ''},${note}`;
    const out0 = lines0; let all = [0, 0];
    for (let m = 1, nm = 2 + Math.floor(rnd() * 3); m <= nm; m++) {
      const when = kind === 'funding' ? `0${m}/1${m}/2027` : `0${m}/2027`, grp = [], sub = [0, 0];
      const real = (ln, c) => { const fc = fe(c); sub[0] += c; sub[1] += fc; grp.push(cell(when, ln, pick(['Labor', 'Material', 'Travel', 'Engineering']), c, fc, pick(['', '', 'rework', 'late invoice']))); };
      if (lines === 'rollup') { const a = cents(), c2 = cents(), fa = fe(a), fb = fe(c2); grp.push(cell(when, '0001', 'Labor', a + c2, fa + fb, '')); real('0001AA', a); real('0001AB', c2); real('0002', cents()); }
      else for (let i = 0, ne = 2 + Math.floor(rnd() * 2); i < ne; i++) real(lines === 'flat' ? `000${i + 1}` : '', cents());
      all = [all[0] + sub[0], all[1] + sub[1]];
      if (plant === 'none') { out0.push(...grp); continue; }
      const w = pick(WORDS), t = plant === 'listed' ? cell(when, '', w, sub[0], sub[1], '') : cell(when, '', '', sub[0], sub[1], w);
      if (above) { out0.push(t); tops.push(out0.length); out0.push(...grp); } else { out0.push(...grp, t); tops.push(out0.length); }
    }
    if (plant !== 'none' && !above && rnd() < 0.5) { out0.push(plant === 'listed' ? cell(kind === 'funding' ? '03/28/2027' : '03/2027', '', pick(WORDS), all[0], all[1], '') : cell(kind === 'funding' ? '03/28/2027' : '03/2027', '', '', all[0], all[1], pick(WORDS))); tops.push(out0.length); }
    const o = C.readTable(kind, out0.join('\n') + '\n'), tag = `${kind} ${mode} ${plant} ${b}\n${out0.join('\n')}`, noted = new Set(o.warnings.map(w => w.row));
    boxes++; planted += tops.length;
    // A labelled total in a box with a CLIN rollup is tested before the rollup and refused, naming the row (a stated limit).
    if (plant === 'listed' && lines === 'rollup' && o.errors.length) { refused++; assert.ok(o.errors.every(e => e.row), tag); continue; }
    assert.deepEqual(o.errors, [], tag);
    // Half one: no row leaves without a note naming it, or naming its line for a rollup.
    const kept = new Set(o.rows.map(r => r.row));
    for (let r = 2; r <= out0.length; r++) if (!kept.has(r)) { out++; assert.ok(noted.has(r) || o.warnings.some(w => w.msg.startsWith(`Line ${out0[r - 1].split(',')[1]} `)), `row ${r} left out with no note: ${tag}`); }
    // Half two: every planted total carries a note, and every counted row whose amount equals the counted rows above it, below it,
    // of its month or of the whole box (two or more) carries a note, or a row of that group does (a named row leaves later sums).
    for (const r of tops) { assert.ok(noted.has(r), `planted row ${r} silent: ${tag}`); if (kept.has(r)) named++; }
    const cnt = o.rows, eq = (a, g) => g.length >= 2 && Math.abs(a - g.reduce((t, y) => t + y[A], 0)) < 0.005;
    cnt.forEach((x, i) => {
      for (const [k, g] of [['above', cnt.slice(0, i)], ['below', cnt.slice(i + 1)], ['month', cnt.filter(y => y !== x && y.month === x.month)], ['box', cnt.filter(y => y !== x)]])
        if (eq(x[A], g)) assert.ok(noted.has(x.row) || g.some(y => noted.has(y.row)), `row ${x.row} ties the rows ${k}, silent: ${tag}`);
    });
  }
  // 162 boxes; planted totals are both left out (label columns) and counted with a note (other columns).
  assert.deepEqual([boxes, planted > 150, out > 50, named > 50, refused <= 18], [162, true, true, true, true], `${planted} planted, ${out} left out, ${named} counted with a note, ${refused} refused`);
});

// ---------- fix round 9: the naming scan reads both ways, over rollups and the whole box ----------
test('R9 1: totals the naming scan missed are counted and named: over rollups, above their group, alone in the box, fee off', () => {
  const N = 'It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again.';
  const F = t => C.readTable('funding', t), at = (o, r) => o.warnings.find(w => w.row === r).msg;
  // r9-01: CLIN 0001 is its SLINs' sum and is left out; Total 900,000 = 200 + 300 + 400 thousand above it is named. 1,800,000.
  let o = F('date,clin,clin description,amount\n01/15/2027,0001,Base,500000\n01/15/2027,0001AA,SLIN AA,200000\n01/15/2027,0001AB,SLIN AB,300000\n02/10/2027,0002,Option 1,400000\n03/01/2027,,Total,900000\n');
  assert.deepEqual([tot(o, 'amount'), at(o, 6)], [1800000, `Row 6 equals the sum of all the rows above it, $900,000. ${N}`]);
  // r9-02: a total above its group, 900,000 = 400 + 300 + 200 thousand below it.
  o = F('date,amount,notes\n10/01/2026,900000,FY27 total\n10/15/2026,400000,P00004\n12/10/2026,300000,P00005\n02/20/2027,200000,P00006\n');
  assert.deepEqual([tot(o, 'amount'), at(o, 2)], [1800000, `Row 2 equals the sum of all the other rows, $900,000. ${N}`]);
  // A lone grand total in the middle of the table, in a month of its own: 10 + 25 + 30 + 35 = 100 thousand. One note.
  o = act('month,cost\n01/2027,10000\n02/2027,25000\n03/2027,100000\n04/2027,30000\n05/2027,35000\n');
  assert.deepEqual([tot(o), o.warnings.map(w => w.msg)], [200000, [`Row 4 equals the sum of all the other rows, $100,000. ${N}`]]);
  // r9-04: Travel 30,000 = 10,000 + 20,000 by chance and is named; the Total 100,000 still ties with it counted back in. 200,000.
  o = act('month,element,cost,notes\n01/2027,Labor,10000,\n02/2027,Material,20000,\n03/2027,Travel,30000,\n04/2027,ODC,40000,\n04/2027,,100000,Total\n');
  assert.deepEqual([tot(o), at(o, 6)], [200000, `Row 6 equals the sum of all the rows above it, counting rows named in other notes, $100,000. ${N}`]);
  // r9-05: the amount ties to the cent and the fee is one cent off: named on the amount, with both fees.
  o = F('date,amount,fee,notes\n01/15/2027,10000.05,700.00,\n02/15/2027,20000.15,1400.01,\n03/15/2027,30000.45,2100.03,\n03/31/2027,60000.65,4200.05,Total\n');
  assert.equal(at(o, 5), `Row 5 equals the sum of all the rows above it, $60,000.65, but its fee is $4,200.05 and theirs add up to $4,200.04. ${N}`);
});

// ---------- fix round 10: the warning under the headline, and tests the scan needs ----------
test('R10 1: a row that may be a total is flagged under the headline, in the box line, the commentary and the draft', () => {
  const END = ' A total that is counted adds its amount twice, so the result shown may be wrong.';
  const cases = [
    ['funding', 'date,line,amount,fee,notes\n10/01/2026,0001,600000,42000,\n01/04/2027,0002,400000,28000,\n01/04/2027,,1000000,70000,Total\n', 4, 'Check before you rely on this result: funding row 4 may be a total and was counted.' + END],
    ['actuals', 'month,line,cost,fee\n01/2027,0001,90000,6300\n01/2027,0002,40000,2800\n02/2027,0001,95000,6650\n02/2027,0002,42000,2940\n03/2027,0001,99000,6930\n03/2027,0002,44000,3080\n03/2027,,143000,10010\n', 8, 'Check before you rely on this result: actual cost row 8 may be a total and was counted.' + END],
    ['forecast', 'month,cost,fee\n04/2027,150000,10500\n05/2027,150000,10500\n06/2027,150000,10500\n07/2027,450000,31500\n', 5, 'Check before you rely on this result: forecast row 5 may be a total and was counted.' + END]];
  for (const [k, t, row, line] of cases) {
    const rd = r3ok({[k]: t}), clean = r3ok({[k]: t.split('\n').filter((l, i) => i !== row - 1).join('\n')}), r = C.analyze(rd.d, {basis: 'forecast'});
    assert.equal(rd.check, line, k); assert.equal(clean.check, '', k);
    assert.match(rd.checks[k], /; 1 row may be a total, see the notes$/, k);
    assert.equal(C.commentary(r, null, '', rd.check)[0], line, k);
    assert.ok(C.draftNotice(r, '', rd.check).startsWith(`[${line}]\n\n[Date]`), k);
  }
  // Two boxes, two rows in one: a sentence per box, then the closing sentence once. Nothing on the sample.
  const two = r3ok({funding: cases[0][1].replace('Total\n', 'Total\n01/05/2027,,1000000,70000,Total\n'), actuals: cases[1][1]});
  assert.equal(two.check, 'Check before you rely on this result: funding rows 4 and 5 may be totals and were counted. Actual cost row 8 may be a total and was counted.' + END);
  assert.equal(C.readAll(C.SAMPLES).check, '');
  // The page puts the line under the headline as a link to the notes, announces it on each repaint, and the notes take focus.
  assert.match(html, /<h1>\$\{esc\(C\.headline\(r\)\)\}<\/h1>\n\s+\$\{check \? `<p class="chk"><a href="#msgs" data-act="notes" tabindex="0">/);
  assert.match(html, /if \(v\.rd\.check\) say\(v\.rd\.check\);/);
  assert.match(html, /<div id="msgs" aria-live="polite" tabindex="-1">/);
  assert.match(html, /act === 'notes'\) \{ e\.preventDefault\(\);.*\$\('#msgs'\)\.focus\(/);
});

test('R10 2: the scan reads upward, a named row ends the run, and a weak label ties only to the cent over two rows or more', () => {
  const F = t => C.readTable('funding', t);
  // r10-02: two Notes totals, each above its group: 500 = 200 + 300 and 700 = 400 + 300 thousand. Only the upward pass names them.
  let o = F('date,amount,notes\n01/10/2027,500000,FY27\n01/10/2027,200000,\n02/10/2027,300000,\n03/10/2027,700000,FY28\n03/10/2027,400000,\n04/10/2027,300000,\n');
  assert.deepEqual([tot(o, 'amount'), o.warnings.map(w => w.row)], [2400000, [2, 5]]);
  // A named row ends the run above the next one: 35 = 10 + 25, then 72 = 30 + 42 thousand, each in a month of its own.
  o = act('month,cost,notes\n01/2027,10000,\n02/2027,25000,\n03/2027,35000,Total\n04/2027,30000,\n05/2027,42000,\n06/2027,72000,Total\n');
  assert.deepEqual(o.warnings.map(w => w.row), [4, 7]);
  assert.match(o.warnings[1].msg, /^Row 7 equals the sum of the rows from row 5 to row 6, \$72,000\./);
  // A weak label within 40 cents of its group is not a tie: counted with no note. 10,000.00 + 20,000.40 + 30,000.00 = 60,000.40.
  o = act('month,element,cost\n01/2027,Labor,10000.00\n01/2027,Material,20000.40\n01/2027,Summary,30000.00\n');
  assert.deepEqual([tot(o), o.warnings], [60000.4, []]);
  // A weak label equal to one row is an ordinary row: 10,000 + 10,000.
  o = act('month,element,cost\n01/2027,Labor,10000\n01/2027,Summary,10000\n');
  assert.deepEqual([tot(o), o.summary], [20000, '2 rows used, $20,000']);
});

test('R10 3: a total word over a line-id rollup is named with a true note (r10-01)', () => {
  const o = C.readTable('funding', 'date,line,description,amount\n01/15/2027,0001,CLIN 0001,500000\n01/15/2027,0001AA,SLIN AA,200000\n01/15/2027,0001AB,SLIN AB,300000\n02/10/2027,0002,CLIN 0002,400000\n03/01/2027,,Total funded,900000\n');
  assert.deepEqual([tot(o, 'amount'), o.summary, o.warnings.map(w => w.msg)], [1800000, '4 rows used, $1,800,000; 1 total row left out; 1 row may be a total, see the notes',
    ['Line 0001 equals the sum of lines 0001AA and 0001AB under it, $500,000, so its rows were left out.', 'Row 6 (“Total funded”) equals the sum of all the rows above it, $900,000. It was counted. If it is a total, remove it and build again.']]);
});

// ---------- fix round 11: the line states no direction, and the box lines keep their own style ----------
test('R11 1: which rows reach the line, the closing sentence once, and the forecast sentence under every basis', () => {
  const END = 'A total that is counted adds its amount twice, so the result shown may be wrong.';
  // r11-02: forecast totals on the last actual month of the sample are named in the notes but not used, so no line.
  const fc = C.SAMPLES.forecast.replace(/\n?$/, '\n') + '11/2026,,100000,7000\n11/2026,,200000,14000\n11/2026,,300000,21000\n';
  const r11 = C.readAll({...C.SAMPLES, forecast: fc});
  assert.ok(C.readTable('forecast', fc).maybe.length > 0);
  assert.equal(r11.check, '');
  // A total-word row that ties to nothing is counted and kept, and reaches the line.
  const kept = r3ok({actuals: 'month,element,cost\n01/2027,Labor,10000\n01/2027,Material,20000\n01/2027,Total cost,45000\n'});
  assert.equal(kept.check, `Check before you rely on this result: actual cost row 4 may be a total and was counted. ${END}`);
  // Rows left out, by a rollup (row 2, a kept total word on line 0001) or as a tied total (row 4), are not in the line.
  assert.equal(r3ok({funding: 'date,line,description,amount\n01/15/2027,0001,Total base,500000\n01/15/2027,0001AA,SLIN AA,200000\n01/15/2027,0001AB,SLIN AB,300000\n01/20/2027,0002,CLIN 0002,400000\n'}).check, '');
  // That row was left out with its line, so no note may say it was counted as an ordinary row.
  assert.ok(!C.readTable('funding', 'date,line,description,amount\n01/15/2027,0001,Total base,500000\n01/15/2027,0001AA,SLIN AA,200000\n01/15/2027,0001AB,SLIN AB,300000\n01/20/2027,0002,CLIN 0002,400000\n').warnings.some(w => / ordinary row\.$/.test(w.msg)));
  assert.equal(r3ok({actuals: 'month,element,cost\n01/2027,Labor,10000\n01/2027,Material,20000\n01/2027,Total,30000\n'}).check, '');
  // Three boxes: the closing sentence once, at the end.
  const three = r3ok({funding: 'date,amount,notes\n10/01/2026,600000,\n01/04/2027,400000,\n01/04/2027,1000000,Total\n', actuals: 'month,line,cost\n10/2026,0001,81000\n10/2026,0002,31000\n11/2026,0001,83000\n11/2026,0002,34000\n12/2026,0001,86000\n12/2026,0002,37000\n01/2027,0001,90000\n01/2027,0002,40000\n02/2027,0001,95000\n02/2027,0002,42000\n03/2027,0001,99000\n03/2027,0002,44000\n03/2027,,143000\n',
    forecast: 'month,cost,fee\n04/2027,150000,10500\n05/2027,150000,10500\n06/2027,150000,10500\n07/2027,450000,31500\n'});
  assert.equal(three.check.split(END).length, 2); assert.ok(three.check.endsWith(END));
  assert.match(three.check, /^Check before you rely on this result: funding row 4 .* Actual cost row 14 .* Forecast row 5 may be a total and was counted\. A total/);
  // The trailing averages do not project from the forecast, but the run-out table and the commentary still give its run-out, so the
  // forecast sentence stays under every basis, and the line, the commentary and the draft carry the same sentence.
  for (const b of C.BASES) { const r = C.analyze(three.d, {basis: b});
    assert.equal(r.basis, b); assert.equal(C.commentary(r, null, '', three.check)[0], three.check, b); assert.ok(C.draftNotice(r, '', three.check).startsWith(`[${three.check}]`), b);
    if (b !== 'forecast') assert.match(C.commentary(r, null, '', '')[1], /Under the forecast \(/, b); }
  assert.match(html, /const check = v\.rd\.check; v\.draft = C\.draftNotice\(r, v\.note, check\); v\.cmt = C\.commentary\(r, v\.w, v\.note, check\);/);
});

test('R11 2: the headline line style is scoped to the headline, and its pointer to the notes is not printed', () => {
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  const sel = [...css.matchAll(/([^{}]*\.chk[^{}]*)\{/g)].flatMap(m => m[1].replace(/^@media[^{]*/, '').split(',')).map(x => x.trim()).filter(x => x.includes('.chk'));
  assert.ok(sel.length >= 3);
  for (const x of sel) assert.match(x, /^(\.slab|\.box) \.chk|^\.chk \.to$/, x);
  assert.match(css, /@media print\{[^}]*\.chk \.to[,{]/);
  assert.match(html, /<span class="to"> See the notes\.<\/span><\/a><\/p>/);
});
