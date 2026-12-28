# Workbook's own engine

Workbook uses the BSD-3-Clause `ziran/spreadsheet` module for documents and
`ziran/formula` for calculation. The desktop app, command line and browser
share the same file codecs. The guest edits the host’s document through
`workbook-document`. The inventory below describes the engines before migration.

## Rules for contributors

- Work from public descriptions: OpenFormula (ODF 1.3 part 4), the ODF and
  Office Open XML file format standards, papers, textbooks and mathematical
  definitions. Name the source in a comment at each non-trivial algorithm.
- Do not read or copy the source of Gnumeric, goffice, LibreOffice, R, GSL or
  another GPL or LGPL project, and do not read the older Workbook engine.
- Comparing results with an installed spreadsheet program is fine.
- Permissively licensed code needs its notice in a `NOTICE` file. There is none
  so far, because no outside code is used.

## Verification and file compatibility

The [tests](../tests/README.md) exercise the editor, guest client, charts and
file transfers with synthetic data. Test libraries are separate from app data.
The legacy reader accepts Android sheet arrays and browser draft envelopes.
The file picker uses spreadsheet formats. A normal `.gnumeric` save writes
standard gzip-compressed Gnumeric XML without claiming an application version.
If a live pivot, unsupported cached result or another feature needs private XML,
the writer refuses the conversion. Keep the edits open and the original intact.
Use XLSX or ODS for supported live pivots. Check `importOmissions()` before
Excel export and never replace an Excel source on a timer.

Workbook draws waterfall subtotals, funnels, histograms, Pareto charts,
box plots and multilevel treemaps and sunbursts. Histogram limits and category
aggregation are supported, as are custom x14 icon lists and hidden values.
Worksheet values take precedence over cached ChartEx points. Separate cached
category levels are read in document order and grouped by point index.
Country maps use compressed or inline XML geometry and attribution, with a linear color scale
and an equirectangular projection. Missing geometry is never fetched.
Spreadsheet’s `tests/excel_extensions.py` covers synthetic imports and
export guards. `tests/excel_references.py` checks independent XLSX fixtures.
Workbook also draws supported x14 icons, color scales and data bars.
Excel extension omissions block XLSX replacement. ChartEx also blocks
ODS and Gnumeric conversion because those writers cannot preserve it. ODS
retains table names and stripe settings in private metadata that other
editors may discard.

### Built-in Excel tables

Spreadsheet resolves the 21 Light, 28 Medium and 11 Dark presets through the
same regional formatting rules as custom styles. `tests/table_gallery.py` in
Spreadsheet compares eight RGB samples per preset with the independent
[Excel Design gallery](https://cdn.ablebits.com/_img-blog/table-styles/excel-table-styles.png).
It also reopens 2,400 synthetic cells through ODS, including column bands,
emphasis and totals. The gallery shows the Office theme. The comparison covers
engine values at sampled positions, not a full-screen pixel comparison.
[Preset definitions](https://github.com/apache/poi/blob/trunk/poi-ooxml/src/main/resources/org/apache/poi/xssf/usermodel/presetTableStyles.xml)
provide the border weights and region rules for options outside the gallery.

The engine checks Medium 9 against the
[Excel example](https://xlsxwriter.readthedocs.io/working_with_tables.html)
using the original Office blue theme. The [totals image](https://xlsxwriter.readthedocs.io/_images/tables12.png)
shows alternating `#B8CCE4` and `#DCE6F1` fills after conversion from its embedded
profile to sRGB. White separators measure one pixel between body rows and
three against the header and totals. The header measures `#4E81BD`, one red
level below the workbook accent `#4F81BD`. Keep the source accent. Other
themes remain approximate. The [Light 11 example](https://xlsxwriter.readthedocs.io/_images/tables11.png)
uses `#9BBB59` for the header and thin row dividers, with a double
rule above totals. See Spreadsheet `tests/tables.py` for both presets.

Of the 653 original formula names, 651 have implementations in Formula.
`ATL_LAST` needs an explicit host feed and `GETENV` is restricted. The candidate
returns `#N/A` for both without host data. DDE is outside that inventory and stays
unsupported. A count of implemented names does not guarantee identical results
for every argument. Compare synthetic inputs with the installed program and run
the formula and document suites in their respective modules.

## Inventory of 23 December 2026

### Calculation

| Where | Engine today | Functions | Origin |
|---|---|---:|---|
| Linux app, `cell`, Werkzeug on Linux | installed `libspreadsheet` 1.12.57 | 639 | Gnumeric, GPL |
| Web, Android, Werkzeug on both | `workbook__engine.c` (98,110 generated lines) | 598 in its manifest, plus basic ones such as `SUM` and `IF` that the manifest leaves out | 514 internal functions ported from Gnumeric by their commits' own words, 331 matched to its results. All of it counts as ported |

Together that is 653 function names, found by asking the installed program
which names it knows and adding the manifest. 14 of them, such as `XLOOKUP` and
`TEXTSPLIT`, exist only on the web and Android. The rewrite adds the names of
the OpenFormula and Office Open XML standards that both engines lack, such as
`NORM.DIST` and `LEGACY.CHIDIST`, because imported files use them.

| Group | Names today | Estimated new lines |
|---|---:|---:|
| Values, formula parser, references, recalculation | | 1,800 |
| Cells, sheets, styles, fill, copy, undo | | 1,500 |
| Typed input and number formats | | 1,000 |
| Math, text, logic, lookup, dates, conditional sums, basic statistics | 263 | 2,700 |
| Finance and bonds | 57 | 900 |
| Distributions, special functions, random numbers | 148 | 1,900 |
| Matrices, regression, statistical tests | 40 | 1,200 |
| Engineering, conversions, bits, complex numbers | 68 | 900 |
| Database | 13 | 150 |
| Option prices, Hebrew dates, telephone traffic, number theory | 64 | 1,200 |
| File formats | | 3,500 |
| Charts | | 900 |

### Documents

| Part | Linux | Web | Android | Origin |
|---|---|---|---|---|
| Cells, styles, merges, sheets, undo | `ziran/gnumeric/gnumeric.c` on `libspreadsheet` | `ziran/gnumeric/document.c` | `document.c` | bindings ours, library GPL; `document.c` ours |
| References and number text | library | `ziran/formula` | `ziran/formula` | ours. Its history has no port |
| `.gnumeric` | read, write | read, write (`browser-host.js`) | read, write (`WorkbookFiles.java`) | library GPL; the two others ours |
| `.ods` | read, write | read values, formulas and merges | read values, formulas and merges | library GPL; the two others ours |
| `.xlsx` | read | no | no | library GPL |
| `.csv` | read, write | read, write | read, write | `ziran/csv`, ours |
| Embedded charts | drawn by goffice | no | no | library GPL |
| Drawings and form controls | yes | yes | yes | ours |
| Print, file dialogs | GTK through `dialogs.c` | browser | system | ours |

### Unsure

- `tests/fixtures/*.gnumeric` in the archived branch hold formulas compared with
  Gnumeric. The new tests use published values instead.
- The number tables of the older engine (distributions, `CONVERT`, Hebrew dates)
  count as ported and are not reused.
