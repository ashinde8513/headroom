# Headroom

Contract funding and burn for cost-type government contracts, in one HTML file.

Headroom is for the program finance analyst who has to answer two questions before the monthly review: how long does the money last, and is the funding notice line close? Paste four small tables (contract facts, funding actions, monthly actual cost and an optional monthly forecast) and it returns:

- a chart of funded value against cumulative spend, with the projection after the last actual month;
- funds remaining and percent expended;
- the run-out month under the forecast and under the trailing 3-month and 6-month averages;
- the 75 percent notice test for the clause that applies (Limitation of Funds for an incrementally funded contract, Limitation of Cost for a fully funded one), with the arithmetic shown and the first month-end at which the test is met;
- a what-if that adds one planned funding action and shows the new run-out and the new notice line;
- a per-line view when the tables carry a line column;
- a draft notice with the numbers filled in and every judgment left as a bracketed blank;
- commentary built only from the numbers, and a month-by-month table for Excel.

**It does arithmetic. It is not contract or legal advice, and it does not decide whether a notice is due. The clauses in your contract govern.**

There is no build step, no dependency, no account and no network request.

## Run it

Open `index.html` in a browser. It works from a double-click (`file://`), from any static host, and with the network disconnected. It opens with an invented sample. Read [Using this with work data](#using-this-with-work-data) before you paste anything of your own.

1. Paste each table into its box, or drop a CSV file on the box. The first row is the header.
2. Pick the burn after the last actual month: the forecast, or a trailing 3-month or 6-month average.
3. Optionally type a planned funding action (date and amount) to see the what-if.
4. Read the headline, check the notice test, copy the commentary or the draft notice, and copy the monthly table for Excel.

`samples/` holds the sample and a template for each of the four tables.

## Inputs

| Table | Columns | Notes |
|---|---|---|
| Contract facts | `field,value` rows: `contract`, `estimated_cost`, `fee`, `total_value`, `pop_end`, `funding`, and optionally `funded_through`, `notice_days`, `notice_percent` | `estimated_cost`, `pop_end` and `funding` (`incremental` or `full`) are required. `fee` defaults to 0, `total_value` to cost plus fee, `notice_days` to 60 and `notice_percent` to 75. |
| Funding actions | `date`, `amount`, optional `line`, optional `fee` | `fee` is the part of the action set aside for fee. A negative amount is a deobligation. |
| Monthly actual cost | `month`, `cost`, optional `fee`, optional `line` | Several rows for one month are added up. A missing month counts as zero, and the page says so. |
| Monthly forecast | `month`, `cost`, optional `fee`, optional `line` | Optional. Rows on or before the last actual month, or after the end of the period of performance, are left out with a note. |

Dates are `MM/DD/YYYY` (an ISO date such as `2027-03-15` also works). Months are `MM/YYYY`, `Jan 2027`, `January 2027`, `Jan-27` or a full date. A date such as `13/01/2027` is refused as day-first. Numbers are read in US format: `$`, thousands commas, `(1,234)` negatives and `-` for zero are read, and a decimal comma such as `1,5` is refused. In typed comma-separated text a number with thousands commas must be in quotes, such as `"600,000"`, or written `600000`: an unquoted `600,000` splits into two cells. The page refuses any row with more cells than its header, and any row that reads two ways: with `date,amount,fee`, the row `01/04/2027,600,000` is amount 600 and fee 000, or amount 600,000, so it is refused with both readings rather than guessed. The check covers every form the page reads as a number, such as `$ 90,000`, `€90,000`, `90,000-` and a dash for minus. Cells pasted from Excel arrive tab-separated and need nothing. In a dollar cell a percent sign (`11%`) is refused, and so is a number with exactly three digits after a whole part of 1 to 3 digits (`600.000` may be a thousands separator). Other amounts with more than two digits after the point are rounded to cents, and a note counts them. A workbook's bytes are recognised and refused with the fix. Header names are matched loosely (`CLIN` counts as `line`, `obligated` as `amount`). Rows that are sums of other rows are handled as set out under Sum rows below. A running-total column (cumulative, cum, ITD, CTD, to date, running) beside the amount column is listed with the columns not used; one standing in place of the amount column is refused. A money column that never falls across six or more months and at least doubles gets a note.

Every refusal names the table, the row, the column and the fix.

### Sum rows

A row is a candidate for a sum of other rows only when it carries one of these markers. Text cells are the date or month, the line, and a label column: one headed description, desc, element, cost element (costelement), item, name, label, category, title, task, wbs, wbs name (wbsname), wbs element (wbselement), account or activity, with case, spaces and punctuation ignored. Any other column the page does not read (CLIN description, Labor category, Notes, Remarks, type, status) marks more softly: only a total word or a weak word there makes a candidate, the row is left out only when it ties (to two rows or more, or to one when the cell ends with a total word, and a weak word to the cent), and otherwise it is counted with no note. Such a column never refuses a box. A strong label alone there (ETC, Remaining, All) marks nothing, since status and type columns hold those words on real rows: with All, Remaining, ETC or To go on random real rows, reading every marker word there left a real row out in 436 whole-thousand actuals files in 1,000; reading only total and weak words leaves none out. A column with a marker on every row marks nothing.

1. **Strong label**: the whole of a text cell, with trailing punctuation such as `:` ignored, is one of: total, totals, grand total, subtotal, sub total (or sub-total), sum, ITD, cum, cumulative, YTD, FYTD, CTD, ETC, estimate to complete, to go, remaining, all, all CLINs, all lines; or "to date" with up to two words before it (To date, Cumulative to date, Contract to date, Inception to date, Funded to date).
2. **Total word** anywhere in a text cell: total, totals, subtotal, sub-total, sub total ("Total cost", "Grand total (all CLINs)", "Total for CLINs 0001-0002").
3. **Weak word** anywhere in a text cell: sum, overall, combined, cumulative, rollup, roll-up, summary.
4. **A blank date or month cell.**
5. **No label at all** (no line id and no text) in a table whose other rows have labels.
6. **A line id above other ids**: dotted (0001 over 0001.1, compared by whole segments) is strict; 0001 over 0001-A, 0001_2, 0001 01, the SLINs 0001AA and 0001AB, or 000101 and 000102 under a four-digit CLIN, and 1.0 over 1.1, are loose.

A candidate is compared with the sums of the ordinary rows: all of them, those back to the start of the box or to any earlier candidate, those forward to the end or to any later candidate (a total above its group), and those of its own month. Every candidate is a boundary whether it ties or not, so nested totals tie at every level and one missed subtotal does not make the next one miss. A candidate that ends up counted (a weak or total-word row that ties to nothing) still adds into every group that spans it. After the first two passes every counted candidate is treated as an ordinary row and each candidate not yet left out is tested again, until nothing changes, so a true total over a real row named "Overall program management" or "Total station survey" ties to the sum that includes that row. A tie is within $1 or 0.1 percent; in a column whose figures are all whole thousands, within $500 per summed row when that is larger. A blank fee on a candidate is not compared. A tie that is not exact states the difference in its note.

- Markers 1 and 4 may tie to one row. On a tie the row is left out with a note; on no tie the box is refused with both figures. A row with marker 1 or 2 needs no date.
- Marker 2 may tie to one row when the cell ends with the total word ("Program total", "CLIN 0001 subtotal"), and otherwise needs two. On a tie the row is left out with a note; on no tie it is counted with a note that says what it does equal.
- Marker 3 needs two rows and a tie to the cent, since with the $1 or 0.1 percent allowance real rows named "Overall program management" were left out by chance in a test on 3,000 plausible files. On a tie the row is left out with a note; on no tie it is an ordinary row, with no note, and counts in the sums. Sum Systems is an ordinary line.
- Marker 5: the row is counted, and named in a note ("Row 4 has no label and equals the sum of the rows from row 2 to row 3, $1,000,000. It was counted; remove it if it is a subtotal.") when it equals the two or more rows directly above it or directly below it, up to the next candidate or unlabelled row.
- Marker 6, strict: on a tie the parent's rows are left out; on no tie the box is refused, naming the figure that misses. Loose: on a tie the parent's rows are left out; on no tie every row is counted and a note names the parent, its lines and both figures.

When every row in a box carries a marker, the rows are tested as usual, so "Total labor", "Total material" and "Total" leave the last row out as their sum. When no row ties and some would be refused (a funding table with line `All` on each row), there is nothing for a total to be a total of: every row is counted, with one note. A counted row must have a date or month: a row that keeps no date because its label was not a total (line `All` with a blank date) is refused, naming the row.

Every note that leaves a row out says how to keep it: take the total or weak word out of its label, replace a strong label with the row's own line or name, clear the word from the other column it sits in, or enter the missing date or month.

In a table with no line or label column, a last row that equals the sum of all the rows above it (two or more) is counted and named in a note, never left out, since one amount per row ties that way by chance in about 1 funding file in 100.

A row with none of these markers is an ordinary row, whatever its amount equals. A box holds one amount per row, so some row equals the sum of some others by chance (300,000 and 300,000 against 600,000 are three funding steps).

A refusal quotes the sum of the rows actually counted, names every other candidate that is still counted, and its fix says to remove those that are totals too, so following it reaches the right figure. Under each box one line gives the rows used, their sum and the rows left out ("12 rows used, $1,234,567; 2 total rows left out"), with the same figures as the notes. The forecast line counts only the rows the projection uses; forecast rows on or before the last actual month or after the period are named in its notes ("4 rows used, $600,000; 2 not used, see the notes"). Typing in a box marks its line as changed until the next build. A dropped workbook is not read and leaves the other boxes' lines as they were.

Limits, measured on 1,000 plausible files for each case (whole-thousand figures, 3 to 12 months, 2 to 6 elements, one real row whose name holds a marker word, no total row):

- A weak word ties only to the cent, but in whole-thousand data a real "Overall program management" row still equals some group of other rows exactly in 41 files in 1,000, and is left out with a note that says how to keep it. With whole dollars or cents: none in 1,000.
- A real "Total station survey" row is left out with a note that says how to keep it in 116 files in 1,000 with whole-thousand figures, mostly through the $500 a row rounding allowance. With whole dollars or cents: none in 1,000. Applying the allowance only when the rows summed are finer than the total cuts this to 46 in 1,000, but then a true total where each row and the total were rounded to thousands on their own ties in only 303 files in 1,000 instead of all 1,000, so that rule is not used. A strong label such as `All` or `Remaining`, or a blank date, that equals another row or group exactly is not helped by any rounding rule: it ties exactly.
- A total rounded to thousands over rows that are not whole thousands ties only when it is within $1 or 0.1 percent: 60 files in 1,000. Paste the total as given, or remove it.
- With one real marker-word row and a true total per month, 24 files in 1,113 with whole-thousand figures still read wrong with a note (11) or are refused (13); none is wrong without a note. With cents: none in 965.
- In a column the page does not read, a weak word such as Combined or Summary on random real rows (about 2 rows in 9) left a real row out, with a note, in 73 whole-thousand actuals files in 1,000; none with whole dollars or cents, and none in funding.
- A total of one line's rows in one month, in a table where the other line-months have no total, ties only to the windows above: all rows, back to an earlier candidate, forward to a later one, or its whole month. When none fits it is counted, with a note under a total word and with no note under a weak word such as Summary.

## How each number is built

- **Spent** = cost + fee to date. **Funded** at a month = the sum of funding actions dated on or before that month's end. **Remaining** = funded − spent. **Percent expended** = spent ÷ funded.
- **Projection.** After the last actual month, each month's cost and fee come from the forecast, or from the average of the last 3 or 6 calendar months of actuals (missing months count as zero), up to the end of the period of performance. Nothing is projected after it.
- **Run-out month** = the first month, from the last actual month on, whose cumulative spend reaches the funded amount at that month. If it is the last actual month itself, the page says funds ran out by then. If no month reaches it, funds last past the end of the period.
- **The next 60 days** start the day after a month's end. A month partly inside the window counts its share of days: from March 31, April counts in full (30 days) and 30 of May's 31 days count 30/31 of May's cost.
- **Notice test** at each month-end = cost to date + cost in the next N days (N = `notice_days`, 60 by default). Fee is not counted. The test is met when that is more than the line.
  - Limitation of Funds (`funding,incremental`): line = `notice_percent` × the amount allotted for cost at that month-end, which is the funding actions less their fee portions.
  - Limitation of Cost (`funding,full`): line = `notice_percent` × `estimated_cost`.
- **First month met.** When the test is met at the last actual month, the page gives the month the current run of met months began. When it is not met, it gives the next month-end, under the chosen burn, at which it is met.
- **Met again.** When the test was met at an earlier month-end and later fell below the line (usually because new funding raised it), the page names the first month it was met and says "met again" for the later run.
- **Paragraph (d)** of Limitation of Funds: when `funded_through` is given, the date sixty days before it. A fully funded contract gets no such date, and the page says `funded_through` is not used under Limitation of Cost.
- **Rounding.** Figures show whole dollars, or cents on every money figure when any amount you enter has cents. Each figure is rounded once, and every sum or difference on the page is worked from the rounded figures beside it, so they always add up. The month table's running totals, on the page and in the CSV, are summed from the monthly figures as shown.
- **Sample data.** The page opens with an invented sample. A box is the sample only when the whole box equals the sample or the template by value, so `2800000` and `"2,800,000"`, or `10/1/2025` and `10/01/2025`, still match. Anything else is your data. When sample boxes and your own are mixed, a banner names the sample boxes with a button that empties only those and a sample what-if; your boxes are never touched. When one of your boxes holds rows equal to sample rows, a note says how many. Both notes go on the commentary, the draft notice, the CSV, the copied table, the SVG and the printed page. In the CSV and the copied table the note is a last column, Data note, on every row, so the header stays on line 1 and every row has the same number of columns; with your own data and no matching rows there is no such column.
- **Missing forecast months.** If the forecast has no row for a month the next 60 days need, the verdict, the draft notice, the what-if text and the month table (and its CSV and copy) say the test cannot be run and name the month, instead of giving a test amount with that month at zero.
- **What-if** adds the planned action as funding allotted for cost on its date and runs everything again. An action dated after the end of the period of performance changes nothing, and the page says so. A refused what-if leaves the analysis standing without it. The page reports the new run-out and, for Limitation of Funds, the notice line from the later of that month and the last actual month, and the next month-end the test is met.
- **Per line**: each line is run on its own funding and actuals, with the contract's calendar. Run-out by line under the forecast needs a forecast with a line column; otherwise pick a trailing average. Line ids are matched exactly: `1` and `0001` are different lines, the page names lines with cost and no funding and lines with funding and no cost, and a line with no funding shows "No funding on this line" instead of a run-out.

The draft notice fills in the as-of date, cost to date, the window dates and cost, the test amount, the base and the line. The contract number, contractor name, Contracting Officer, the amount of additional funds or the revised estimate, its basis and timing, and the signature are left as bracketed blanks.

## The clauses this is built on

Read at acquisition.gov on 2026-12-07.

- **FAR 52.232-22, Limitation of Funds (Apr 1984)**, paragraph (c): "The Contractor shall notify the Contracting Officer in writing whenever it has reason to believe that the costs it expects to incur under this contract in the next 60 days, when added to all costs previously incurred, will exceed 75 percent of (1) the total amount so far allotted to the contract by the Government or, (2) if this is a cost-sharing contract, the amount then allotted to the contract by the Government plus the Contractor's corresponding share." Paragraph (b) contemplates that the Government will allot funds incrementally "up to the full estimated cost to the Government specified in the Schedule, exclusive of any fee." Paragraph (d) asks for notice of additional funds needed sixty days before the end of the period specified in the Schedule.
- **FAR 52.232-20, Limitation of Cost (Apr 1984)**, paragraph (b): notice whenever "(1) The costs the Contractor expects to incur under this contract in the next 60 days, when added to all costs previously incurred, will exceed 75 percent of the estimated cost specified in the Schedule; or (2) The total cost for the performance of this contract, exclusive of any fee, will be either greater or substantially less than had been previously estimated." Paragraph (a) states the estimated cost exclusive of any fee.
- **FAR 32.706-2** (a) and (b) prescribe 52.232-20 for a fully funded and 52.232-22 for an incrementally funded cost-reimbursement contract.
- **The prescription at the head of each clause** (52.232-20 and 52.232-22, re-read on 2026-12-07) says: "The 60-day period may be varied from 30 to 90 days and the 75 percent from 75 to 85 percent." So the page accepts `notice_days` from 30 to 90 and `notice_percent` from 75 to 85 and refuses anything else. The same text adds: ""Task Order" or other appropriate designation may be substituted for "Schedule" wherever that word appears in the clause."

## Tests

```bash
node --test
```

Run it from the repository root. It needs only Node; nothing is installed. `tests/headroom.test.js` loads the calculation block out of `index.html` and checks, on hand-built fixtures with the working in the comments: the 60-day window by days, the Limitation of Funds and Limitation of Cost tests month by month, the first month met, run-out under each basis, fee in spend but not in the test, a mid-month funding action, the what-if, per-line results, varied days and percent, the paragraph (d) date, the draft notice text, every refusal with its table, row, column and fix, the warnings, the sample with its working, a leap-year February, a deobligation, sample data mixed with your own, unmatched line ids, an incomplete projection under Limitation of Cost, "met again", a what-if after the period, rows that read two ways, row-by-row sample tracking and Clear, figures that tie on 20 review data sets and 250 seeded random ones with cents, exports that carry the sample note, a verdict with no figure when forecast months are missing, an SVG export that is well-formed XML, and text from the data shown as text in tables, the notice and the SVG. GitHub Actions runs the same command on every push.

## Limits

- The 75 percent test is arithmetic on the numbers given. "Has reason to believe" is a judgment the page does not make.
- Cost-sharing contracts (the second branch of Limitation of Funds paragraph (c)) are not handled: the contractor's share is not added to the allotment.
- Allotments are read from funding actions. If an action's amount includes fee and no `fee` column is given, the allotment for cost is overstated, and the page warns when the facts carry a fee.
- The what-if action is read as allotted for cost, with no fee portion.
- Paragraph (d) uses sixty days as the clause text says; `notice_days` changes only the paragraph (c) or (b)(1) window.
- Limitation of Cost paragraph (b)(2) is shown as projected cost against the estimated cost. Whether that is "substantially less" is left to you.
- The forecast is used as given. Months it does not cover count as zero.
- Run-out is reported by month, not by day.
- The test is worked at month-ends, so a test first met in the middle of a month is reported at that month's end.
- The clause prescriptions let "Task Order" or another designation stand in for "Schedule". The page does not model task orders separately beyond the per-line view.
- The month that holds the end of the period of performance is projected in full, even when the period ends mid-month.
- Workbooks and semicolon-separated files are not read. Paste the cells or save the sheet as CSV.
- In typed comma-separated text, a 3-digit line id after an amount under 1,000 (`8000,560,001` under `month,cost,fee,line`) reads two ways, fee 560 and line 001 or fee 560,001, and is refused. Put the id in quotes (`"001"`) or paste from Excel as tab-separated.
- A money column that rises month after month is only noted, not refused, because a growing program looks the same as running totals.
- Running totals pasted as monthly amounts are suspected from six months on when the last month is at least twice the first, and in actuals also from four months on when the last month is at least three times the first. Three months of running totals, or four or five that grow less than threefold, read as monthly amounts with no note. On random monthly actuals between $20,000 and $140,000 the note fires in 197 files in 10,000 at four months and 65 at five; it is a note only.
- A dotted parent line that carries its own cost beside its children (1 with 1.1 and 1.2, where 1 is not their sum) is refused, with a fix for each reading: remove the parent's rows, remove the children's rows, or renumber the children.
- A CLIN beside its SLINs (0001 with 0001AA and 0001AB, 0001 01, or 000101) is left out when it equals them; when it does not, every row is counted and a note names the CLIN, its SLINs and both figures, so check whether the CLIN row is a rollup.
- A row with no label is never left out. When it equals the two or more rows directly above or below it, it is counted and named in a note; remove it if it is a subtotal. In a table with no line or text column no row has a label, so a total row there with no marker is an ordinary row.
- Sum rows are found only by the markers under Sum rows. A total under another name, with no marker, is counted as an ordinary row.

## Using this with work data

The page runs entirely in the browser tab. It has no code that sends data anywhere, its Content-Security-Policy line blocks network requests, and it keeps data in memory only, so the numbers are gone when the tab closes. You can check this by reading the source, or by disconnecting from the network and using it.

That describes the page. It does not settle whether you may use it at work. Your employer's rules decide where contract and program financials may be loaded and which tools are approved, and those rules apply to a local HTML file as much as to a website. Get approval before you use Headroom on real contract or program data.

Every sample in this repository is invented: the Dunlin-2 ground segment contract, its lines 0001 and 0002 and all of its numbers are made up, and any likeness to a real contract or program is unintended.

## Layout

```
index.html                 the page: styles, calculation block, interface
tests/headroom.test.js     node:test suite
samples/                   the sample and a template for each of the four tables
.github/workflows/test.yml runs node --test
```

MIT License. © 2026 Resonance Ventures LLC.
