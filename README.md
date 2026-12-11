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

One rule, with one promise: every row that equals a sum of other rows is either left out with a note or counted with a note, and no row is ever left out without a note.

**Where a total is read.** Only three places are read for total words: the date or month, the line, and a label column, one headed description, desc, element, cost element (costelement), item, name, label, category, title, task, wbs, wbs name (wbsname), wbs element (wbselement), account or activity, with case, spaces and punctuation ignored. Any other column (CLIN description, Labor category, Resource, Notes, Remarks, type, status) is listed under "Columns not used" and is never read for words.

**What marks a total there.**

1. **Strong label**: the whole of the cell, with trailing punctuation such as `:` ignored, is one of: total, totals, grand total, subtotal, sub total (or sub-total), sum, ITD, cum, cumulative, YTD, FYTD, CTD, ETC, estimate to complete, to go, remaining, all, all CLINs, all lines; or "to date" with up to two words before it (To date, Cumulative to date, Contract to date, Inception to date, Funded to date). A total word in the date or month cell counts as a strong label.
2. **Total word** anywhere in the cell: total, totals, subtotal, sub-total, sub total ("Total cost", "Grand total (all CLINs)", "Total for CLINs 0001-0002").

No other word marks a row. Summary, Overall, Combined and Rollup are ordinary words.

**Leaving a row out.** A marked row is compared with the sums of the counted rows: all of them, those back to the start of the box or to any earlier marked row, those forward to the end or to any later marked row (a total above its group), and those of its own month. Every marked row is a boundary, so nested totals tie at every level. A strong label ties within $1 or 0.1 percent, or, in a column of whole thousands, within $500 per summed row; it may tie to one row. A total word ties within $1 or 0.1 percent with no rounding allowance, to one row when the cell ends with the word ("Program total") and otherwise to two. A marked row that ends up counted is then an ordinary row, and every miss is tested again until nothing changes, so a true total over a real "Total station survey" row ties. A blank fee on a marked row is not compared.

- On a tie the row is left out, with a note that names it, the group it equals, and how to keep it (replace a strong label with the row's own line or name, or take the total word out of its label).
- On no tie a strong label refuses the box with both figures (line `All` on every row is refused this way). A total word is counted, with a note that says what it does equal.
- A marked row needs no date. A counted row with no date or month is refused, naming the row.

**Everywhere else a row is counted, never dropped, and never silent when it ties.** A row with no marker, a total word in a column that is not read, or a row with no label, that equals to the cent the sum of two or more counted rows directly above it (back to the start of the box, or back to the last marked or named row) or the other rows of its month, is counted and named in a note: "Row 4 equals the sum of all the rows above it, $90,000. It was counted. If it is a total, remove it, or label it Total in the line or a description column and build again." A named row leaves the later sums, so a grand total over named subtotals is named too.

So a true total labelled only in another column, such as `All` or `Total` under Resource or Notes, is counted: the box reads high (366,000 instead of 183,000 in the review case), and each such row is named in a note with the group it equals. Remove those rows, or put the label in the line or a label column, and build again.

**Line ids.** A line id above other ids is a rollup: dotted (0001 over 0001.1, compared by whole segments) is strict; 0001 over 0001-A, 0001_2, 0001 01, the SLINs 0001AA and 0001AB, or 000101 and 000102 under a four-digit CLIN, and 1.0 over 1.1, are loose. On a tie the parent's rows are left out with a note. On no tie a strict parent refuses the box; a loose one is counted with a note that names it, its lines and both figures.

A refusal quotes the sum of the rows actually counted, names every other marked row still counted, and its fix says to remove those that are totals too. Under each box one line gives the rows used, their sum and the rows left out ("12 rows used, $1,234,567; 2 total rows left out"), with the same figures as the notes. The forecast line counts only the rows the projection uses; forecast rows on or before the last actual month or after the period are named in its notes ("4 rows used, $600,000; 2 not used, see the notes"). Typing in a box marks its line as changed until the next build. A dropped workbook is not read and leaves the other boxes' lines as they were.

Limits, measured on seeded generated boxes:

- Clean boxes with no total row (seed 2026, 300 boxes for each box and money mode, 1 to 3 lines, 1 to 3 elements a line-month, free-text notes): no real row is lost in any of the 2,700. Boxes showing a note: funding 1 in 300 at whole thousands and none at dollars or cents; actuals 14 in 300 (4.7 percent) at whole thousands and none otherwise; forecast 10 in 300 (3.3 percent) at whole thousands and none otherwise. Each note names a row that happens to equal the rows above it or its month to the cent; it is still counted.
- A real row named with a total word ("Total station survey", "Totals board repair") is left out by chance, with a note that says how to keep it, in 46 files in 1,000 with whole-thousand figures (seed 77), and in none with whole dollars or cents. Every other such row gets a note that it was counted. Real rows named "Overall program management" or "Summary report prep" are never left out.
- A total rounded to thousands over rows that are not whole thousands ties only when it is within $1 or 0.1 percent. Paste the total as given, or remove it.
- A strong label such as `All` or `Remaining` in the line or a label column that equals another row or group exactly is left out, with a note: no rounding rule can tell it from a total.
- A total word or strong label only in a column the page does not read always counts the row, with a note when it equals its group to the cent. When it does not (a total rounded to thousands over rows in dollars), it is counted with no note.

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

Run it from the repository root. It needs only Node; nothing is installed. `tests/headroom.test.js` loads the calculation block out of `index.html` and checks, on hand-built fixtures with the working in the comments: the 60-day window by days, the Limitation of Funds and Limitation of Cost tests month by month, the first month met, run-out under each basis, fee in spend but not in the test, a mid-month funding action, the what-if, per-line results, varied days and percent, the paragraph (d) date, the draft notice text, every refusal with its table, row, column and fix, the warnings, the sample with its working, a leap-year February, a deobligation, sample data mixed with your own, unmatched line ids, an incomplete projection under Limitation of Cost, "met again", a what-if after the period, rows that read two ways, row-by-row sample tracking and Clear, figures that tie on 20 review data sets and 250 seeded random ones with cents, a seeded check over 162 generated boxes that every row equal to a group of other rows is left out with a note or counted with a note, and that none is left out without one, exports that carry the sample note, a verdict with no figure when forecast months are missing, an SVG export that is well-formed XML, and text from the data shown as text in tables, the notice and the SVG. GitHub Actions runs the same command on every push.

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
- A row is left out as a total only for a strong label or total word in the date, line or a label column that ties to its group. Any other total row is counted; when it equals the rows above it or its month to the cent a note names it, and otherwise it reads as an ordinary row with no note.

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
