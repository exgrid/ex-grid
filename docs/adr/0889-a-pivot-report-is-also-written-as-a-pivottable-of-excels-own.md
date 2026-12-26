# A Pivot Report is also written as a PivotTable of Excel's own

*Asked for by the user, 2026-12-24: item 56 of the enhancement list, Excel output as a real PivotTable.*

[ADR-0640](./0640-a-pivot-report-is-written-to-xlsx-as-the-cells-it-shows.md) writes the cells the report shows, and
left a real PivotTable for a decision of its own: it hands over the data with a starting layout, where the cells hand over a
report. This is that decision. **The cells stay the default way; this is a second function beside it**, for a reader who will
go on pivoting in Excel.

## 1. What the file holds

`writePivotTableXlsx` (`PivotTableXlsxWriter.WriteAsync`) takes what ADR-0640's write takes, a report source, a layout and the
settings, and writes two sheets:

- **The report**, `Pivot Report`: its cells as ADR-0640 writes them, laid where Excel lays a PivotTable's, and over them a
  PivotTable with the layout's fields in its areas. A viewer that knows no PivotTables shows the report all the same.
- **The records**, `Data`: every record of the source as an Excel Table, `PivotData`, which the PivotTable reads by name. A reader
  sees what the figures are made of, can add a row and press Refresh.

**Excel computes the PivotTable from the records when it opens the file.** The records are written once, in the Table; the
PivotTable's cache says that it holds none and is to be refreshed on opening. *Rejected:* the records a second time in the cache.
The file would be twice as large, and two copies in one file can disagree.

**The records are read through `details`**, the question Show Details asks, for the Source Version the report was computed from, with
no Item hidden. ADR-0640 supposed this for the bundled source alone; every report source that answers its records whole can be written.
One that caps them, or whose data moved on meanwhile, refuses, and so does the write.

**The records the report's filters leave out are in the file**, as they are in Excel's own: the reader may take the filter off. This
is said where the function is documented, because a file handed to someone else then holds more than the report shows.

## 2. A column of labels stands for what Excel has no field for

A date part (Year, Quarter, Month of a date) and a field in groups (ADR-0783) are written as a column of their Items' labels, beside
the date or number they come from, and the PivotTable lists them in the report's order. Excel can group a field itself, in a cache that
holds the groups' bounds. *Rejected:* its bounds are not ExPivot's at the ends, a refresh makes them again, and a date part shared by two
reports has no such group. A label reads the same in both.

A column whose name another has is numbered: a field grouped under its own name leaves `Quantity` and `Quantity2`.

## 3. What is carried

The areas and Σ Values' place among them; the form, repeated labels, subtotals and their place, the grand totals; the order by label or
by a value; hidden Items, a report filter's one Item or several; collapsed Items; Items with no data; the text of an empty cell;
Label, Value, Date and Top 10 Filters as Excel's own; every Show Values As with its Base Field and Base Item; the eleven Aggregations
Excel has; captions, the report's words, and number formats as ADR-0640 section 5 carries them.

A Date Filter on a report filter, where Excel has none, is written as the Items it hides on the day the file is written.

## 4. What is refused

**A PivotTable that would show another figure than the report, or the same figure under another name, is not written** (spine rule 1). By
name, reason `pivotTable`, with nothing written:

- Distinct Count and Median, which a PivotTable over a worksheet does not have, and a Custom Aggregation (ADR-0888);
- a date part summarised by anything but Count, since the file holds its label;
- two Items with one label, which Excel takes for one, and an Item of more than 255 characters;
- a date before 1900-03-01, which Excel's calendar does not hold;
- a Date Filter by a day over dates that carry a time, which Excel compares with the time;
- a Base Item no record has any more; every Item of a field hidden;
- a layout with no Value Field, or no field in Rows or Columns, and a source with no records.

Then ADR-0640's refusals: the source's, and more records than a worksheet has rows. A user who is refused can still write the cells, which
hold every report.

## 5. What is not carried, and said

The answer lists it by field: a slicer, a number format of a field's own labels that Excel has no code for, and Items with no data of a
date part or a group, which are labels in no record. No figure depends on any. A Value Field's number format is said as ADR-0640 says it.

## 6. The file layer writes the parts and does not read them

`addPivotTable` (`XlsxSheetWriter.AddPivotTable`) takes the text of two elements, the PivotTable's definition and its cache's, and gives them
their parts, their relationships and their place in the workbook. It refuses text that is another element's or that XML cannot carry. What
the elements say is the pivot package's, which has the layout; a model of PivotTables in the file layer would serve that one caller.

## Consequences

- **What Excel does with the file is read from its documentation and the standard, not yet from Excel** (readings 79 to 84 of
  [excel-behaviours.md](../specs/expivot/excel-behaviours.md)). The files pass Microsoft's Open XML validator, and LibreOffice opens
  them and computes the report's figures, save where it lacks the feature: it ignores a PivotTable's own Label, Value and Date Filters
  and its values' number formats, and shows one calculation for a field summarised three times or more.
- The two writers are held alike, to the character, by `tests/cases/pivot/xlsx-pivot-table.json`.
- ADR-0640 section 1's *Rejected for now* is decided here, and its statement that a server's source cannot be written this way no longer holds.
