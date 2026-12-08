# PROJECT STATE — headroom

Last updated: 2026-12-07 (fix round 1)

## Current status
- Headroom is one self-contained page, `index.html`, with no build step, no dependency and no network request. It turns contract facts, funding actions, monthly actual cost and an optional forecast into funding and burn figures for a cost-type contract.
- Outputs: a chart of funded value against cumulative spend with the projection; funds remaining and percent expended; run-out under the forecast and the trailing 3-month and 6-month averages; the 75 percent notice test under FAR 52.232-22 or 52.232-20 with the arithmetic and the first month-end met; a what-if for one planned funding action; a per-line table; a draft notice with judgments left blank; commentary; a monthly table with copy and CSV export; SVG and print.
- The page says plainly that it is arithmetic, not contract or legal advice, and that the contract's clauses govern.
- `tests/headroom.test.js` holds 35 tests, and `.github/workflows/test.yml` runs them on every push and pull request.
- The sample is invented: the Dunlin-2 ground segment contract with lines 0001 and 0002.
- Committed locally, not pushed, no remote. Not published.

## Validation (2026-12-07)
- `node --test` from the repository root: 20 tests, 20 pass, 0 fail, on Node 22. Expected values are worked out by hand; the working is in the test comments.
- Clause text read at acquisition.gov in this session: 52.232-22 paragraphs (b), (c) and (d) and its date line, 52.232-20 paragraphs (a) and (b) and its date line, and 32.706-2 (a) and (b). The 30-to-90-day and 75-to-85-percent variation, and the "Task Order" substitution for "Schedule", are in the prescription text at the head of 52.232-20 and 52.232-22 (re-read in fix round 1), not in 32.706-2; the first build cited 32.706-2 for them, and that is corrected.
- Headless Chrome (system Google Chrome) opening `index.html` from `file://`: the sample renders with its chart; no console message or exception; no page-level horizontal scroll at 1280 and 375 pixels; light and dark schemes both checked by eye from screenshots.
- Also in headless Chrome: a day-first funding date shows the error panel with table, row, column and fix; a bad what-if amount is refused the same way; switching to the trailing 6-month average updates the headline; the page renders inside two sandboxed frames (scripts only) at 700 and 300 pixels with nothing logged.
- Not verified: a real file download, clipboard copy and print dialog in a desktop browser; that the download and print buttons are hidden inside a frame (the code is Bridge's, the frame screenshot did not show that area); a CSV export opened in Excel; Safari and Firefox; a screen reader pass; drag-and-drop of a file; an independent code review.

- Fix round 1 (2026-12-07): `node --test` 35 of 35 pass on Node 22. Headless Chrome from `file://`: the sample, repro 01 (unquoted thousands), repro 02 (own data with the sample forecast and what-if left in) and repro 03 (a line with no forecast after a good build) checked for console messages, NaN or undefined on the page, and the new warnings; see the session entry below for results.

## Decisions that differ from the build spec
- Sample tracking (fix round 1): a box or the what-if is "sample" while it holds the sample text exactly. Mixed state shows a warning above the headline naming those parts with one button that clears them and rebuilds; the slab says "Sample, edited"; commentary and draft notice start with a line naming the sample parts. Pure sample text also starts with "Sample data, invented."
- A row with more cells than its header is refused in every table, because an unquoted `600,000` would otherwise read as 600.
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

## Exact next step
1. Lead review: read `index.html` and `tests/headroom.test.js`, run `node --test`, then commit on a branch.
2. Get an independent review of the clause arithmetic against the clause text (52.232-22 (b) to (d), 52.232-20 (a) and (b)), and of the refusals with random pastes.
3. Open `index.html` from Finder in Chrome and Safari; click Download CSV, Download SVG, Copy the draft and Print once each.

## Recent sessions
<!-- SESSIONS:newest-first -->
### 2026-12-07 — Claude — Fix round 1
- From an independent review: unquoted thousands commas refused with the quoting fix; sample parts tracked and named when mixed with own data; a failed build clears the results and shows an error panel; per-line no longer throws when a line has no projection; SVG export is valid XML; forecast late starts and gaps warned; no paragraph (d) date under Limitation of Cost; unmatched line ids warned and shown as "No funding on this line"; Limitation of Cost (b)(2) not compared on an incomplete forecast; "met again" wording; a what-if after the period says it changes nothing; refusal fixes that fit the mistake (facts turned on their side, `field,amount` header, notice_days example, workbook bytes); Clear the what-if touches only its fields; a bad what-if keeps the analysis and marks its field with aria-invalid; cents shown when rounded parts would not tie; percent signs and three-digit decimals refused in dollar cells; citations moved from 32.706-2 to the clause prescriptions. 15 tests added.
### 2026-12-07 — Claude — Initial build
- Read the two clauses and the prescription at acquisition.gov, built the page from the clause text, wrote 20 tests with hand-worked expected values, the samples and templates, the README, the license, the workflow and this file. Checked in headless Chrome at 1280 and 375 pixels, light and dark, and in sandboxed frames.
