# PROJECT STATE — headroom

Last updated: 2026-12-07

## Current status
- Headroom is one self-contained page, `index.html`, with no build step, no dependency and no network request. It turns contract facts, funding actions, monthly actual cost and an optional forecast into funding and burn figures for a cost-type contract.
- Outputs: a chart of funded value against cumulative spend with the projection; funds remaining and percent expended; run-out under the forecast and the trailing 3-month and 6-month averages; the 75 percent notice test under FAR 52.232-22 or 52.232-20 with the arithmetic and the first month-end met; a what-if for one planned funding action; a per-line table; a draft notice with judgments left blank; commentary; a monthly table with copy and CSV export; SVG and print.
- The page says plainly that it is arithmetic, not contract or legal advice, and that the contract's clauses govern.
- `tests/headroom.test.js` holds 52 tests, and `.github/workflows/test.yml` runs them on every push and pull request.
- The sample is invented: the Dunlin-2 ground segment contract with lines 0001 and 0002.
- No remote. Not published.

## Validation (2026-12-07)
- `node --test` from the repository root: 52 tests, 52 pass, 0 fail, on Node 22. Expected values are worked out by hand; the working is in the test comments.
- Clause text read at acquisition.gov in this session: 52.232-22 paragraphs (b), (c) and (d) and its date line, 52.232-20 paragraphs (a) and (b) and its date line, and 32.706-2 (a) and (b). The 30-to-90-day and 75-to-85-percent variation, and the "Task Order" substitution for "Schedule", are in the prescription text at the head of 52.232-20 and 52.232-22 (re-read in fix round 1), not in 32.706-2; the first build cited 32.706-2 for them, and that is corrected.
- Headless Chrome (system Google Chrome) opening `index.html` from `file://`: the sample renders with its chart; no console message or exception; no page-level horizontal scroll at 1280 and 375 pixels; light and dark schemes both checked by eye from screenshots.
- Also in headless Chrome: a day-first funding date shows the error panel with table, row, column and fix; a bad what-if amount is refused the same way; switching to the trailing 6-month average updates the headline; the page renders inside two sandboxed frames (scripts only) at 700 and 300 pixels with nothing logged.
- Not verified: a real file download, clipboard copy and print dialog in a desktop browser; that the download and print buttons are hidden inside a frame (the code is Bridge's, the frame screenshot did not show that area); a CSV export opened in Excel; Safari and Firefox; a screen reader pass; drag-and-drop of a file; an independent code review.

- Headless Chrome from `file://` at 1280 and 375 pixels, light and dark: the sample, four rows that read two ways (refused with both readings), own data beside a sample box (the banner names the sample box, Clear empties only that box, then "Your data"), own boxes holding some sample rows (a note with counts, no Clear), and three data sets with cents (every shown sum ties). No console message, no NaN or undefined, no horizontal scroll.
- The calculation core at commit a541261 and the current one give identical results (every month row, run-out, crossing, per-line and what-if figure, and identical commentary and draft text) on 3,000 seeded random data sets in whole dollars with no thousands commas. The comparison script is not in the repository.
- Against commit c1c2d01, 3,000 seeded data sets (odd seeds whole dollars, even seeds cents): 2,897 read and 103 refused the same way, 154,005 month rows, and every figure, commentary, draft, month table and per-line row identical. One data set gains the note that a money column never falls across six months; nothing else moves.
- Headless Chrome from `file://` at 1280 and 375 pixels, light and dark: a forecast with a missing month shows "Cannot be run" in the notice tile and the calculation block, with no test figure. No console message, no NaN or undefined, no horizontal scroll.

## Decisions that differ from the build spec
- Sample tracking is by box. A box is the invented sample only when the whole box equals the sample or the template by value; anything else is the user's, and Clear never deletes its rows. A user's box with rows equal to sample rows (every table row; in facts the contract and money rows) gets a note with the count. Both notes go on the slab banner, commentary, draft notice, CSV, copied table, SVG and print.
- Rows that are sums of other rows are found by their figures. A row whose label in the date, month or line column is a total phrase (Total, Grand total, Subtotal, Sub-total, ITD, Sum, Cumulative, To date) or holds total, totals, subtotal or sub-total as a word (Sum, ITD, Cumulative and To date count only as the whole label, so Sum Systems is an ordinary line) is left out with a note when it equals a sum of the rows that hold no total word: all of them, those back to the start of the box or to any earlier labelled row, those forward to the end or to any later labelled row, or those of its own month. Every labelled row is a boundary whether it ties or not, so nested totals tie at every level and one missed subtotal does not make the next one miss. A tie is within $1 or 0.1 percent; in a column whose figures are all whole thousands, within $500 per summed row when that is larger. A label that is only a total phrase (Total, Grand total, Subtotal, Sum, ITD, Cumulative, To date), or any total label in the date or month column, may equal a single row and is refused with both figures when it ties to nothing. A label that ends with total or subtotal (Program total, CLIN 0001 subtotal) may equal a single row and is otherwise counted as an ordinary row with a note. A label holding a total word elsewhere (Total station survey) needs two rows to tie and is otherwise counted with a note. A row with no total word is never tested as a sum, since funding steps such as 300,000 and 300,000 against 600,000 tie by chance. A tie that is not exact states the difference in its note. A line id that is the dotted start of other ids (0001 beside 0001.1 and 0001.2, compared by whole segments) is left out when it equals the lines under it and refused, naming the figure that misses, when it does not; looser relations (0001-A, 0001_B, or 1.0 over 1.1) are left out when they tie and are otherwise ordinary lines. A column headed as a running total (cumulative, cum, ITD, CTD, to date, running) is refused; a money column that never falls across six or more months and at least doubles gets a note.
- In comma-separated text a row with more cells than its header is refused. A row that fits its header but reads two ways is refused too: a run of unquoted cells starting in a money column (1 to 3 digits not starting with 0 after any currency mark, sign or bracket, then groups of exactly 3 digits, the last may carry cents, a closing bracket or a trailing minus; the joined run must be a number the page's own reader takes) where the row with the run joined is also valid (required columns filled). The message shows both readings. Tab-separated rows and quoted cells are never ambiguous.
- Money: any input amount with cents puts every money figure in cents. Every shown figure is rounded once and every shown sum or difference is worked from the rounded parts, so they tie; month-table running totals are summed from the monthly figures as shown. More than two digits after the point is refused.
- When the forecast basis lacks a month the 60-day window needs, the verdict, the slab, the commentary, the draft notice, the what-if text and the month table (page, copy and CSV) say the test cannot be run, name the months and state no test amount.
- Contract facts are a pasted `field,value` table like the other three inputs, so every input loads the same way and every refusal names a row and a column.
- The burn assumption is one choice for the headline, chart and notice test; the run-out table still shows all three.
- The notice test counts cost only and Limitation of Funds uses the allotment for cost (funding less fee portions), following the clause text. Run-out counts cost plus fee against total funding.
- The 60-day window is counted in days, prorating a month partly inside it, rather than as two whole months.
- When the test is met now, "first month met" is the start of the current run of met months, so a test met earlier and then cured by new funding is not reported as met since then.
- `notice_days` and `notice_percent` are accepted within the ranges the clause prescriptions allow and refused outside them. Paragraph (d) stays at sixty days.
- The chart has no in-chart 75 percent line: the test compares cost with the allotment for cost, while the chart shows cost plus fee against total funding, so drawing both on one axis would mislead. The test is shown as arithmetic and month by month in the table.
- No PNG export and no copy-image, to keep the page small. SVG, print, CSV and tab-separated copy remain.

## Known limits
- Notice tests are worked at month-ends only.
- Task orders are not modelled separately beyond the per-line view.
- Cost-sharing contracts are not handled.
- An allotment that includes fee is overstated unless the funding table has a fee column; the page warns when the facts carry a fee and the column is missing.
- The what-if action has no fee portion and no line.
- Run-out is by month, not by day.
- Missing actual months and months past the end of a forecast count as zero, with a note.
- Workbooks and semicolon-separated files are not read.
- A 3-digit line id after an amount under 1,000 in typed comma text reads two ways and is refused; quote the id or paste tab-separated.
- The running-total note (never falls over six months and doubles) can fire on a steadily growing program; it is a note only.

## Exact next step
1. Get an independent review of the clause arithmetic against the clause text (52.232-22 (b) to (d), 52.232-20 (a) and (b)), and of the refusals with random pastes.
2. Open `index.html` from Finder in Chrome and Safari; click Download CSV, Download SVG, Copy the draft and Print once each.

## Recent sessions
<!-- SESSIONS:newest-first -->
### 2026-12-07 - Claude - Fix round 3
- Sum rows found by their figures (total labels in any column, dotted rollups, loose id relations, running-total headers and a rising-column note); the thousands-split check covers every number form the reader takes; sample decided by whole box by value with a note for matching rows; lead line, CSV and copied table use shown figures; no test figures in the notice tile and calc block when forecast months are missing; more than two decimals rounded with a count; the line-id case of the two-way refusal has its own fix. 11 tests added, 7 updated.
### 2026-12-07 - Claude - Fix round 2
- Rows that read two ways under an unquoted thousands comma are refused with both readings; sample data decided row by row with per-box counts and a Clear that removes only invented rows; cents shown everywhere when the data has cents, with every shown sum and difference worked from rounded parts; the sample note on the CSV, copied table and SVG; no verdict figure when the forecast lacks a needed month; clearer fixes for three decimals and for commas in names or notes; the SVG test is now an XML well-formedness check. 6 tests added, 3 updated.
### 2026-12-07 — Claude — Fix round 1
- From an independent review: unquoted thousands commas refused with the quoting fix; sample parts tracked and named when mixed with own data; a failed build clears the results and shows an error panel; per-line no longer throws when a line has no projection; SVG export is valid XML; forecast late starts and gaps warned; no paragraph (d) date under Limitation of Cost; unmatched line ids warned and shown as "No funding on this line"; Limitation of Cost (b)(2) not compared on an incomplete forecast; "met again" wording; a what-if after the period says it changes nothing; refusal fixes that fit the mistake (facts turned on their side, `field,amount` header, notice_days example, workbook bytes); Clear the what-if touches only its fields; a bad what-if keeps the analysis and marks its field with aria-invalid; cents shown when rounded parts would not tie; percent signs and three-digit decimals refused in dollar cells; citations moved from 32.706-2 to the clause prescriptions. 15 tests added.
### 2026-12-07 — Claude — Initial build
- Read the two clauses and the prescription at acquisition.gov, built the page from the clause text, wrote 20 tests with hand-worked expected values, the samples and templates, the README, the license, the workflow and this file. Checked in headless Chrome at 1280 and 375 pixels, light and dark, and in sandboxed frames.
