# Workbook's own engine

Workbook is getting a new calculation and document engine, written from public
sources and released under BSD-3-Clause like the rest of the repository. It
replaces the Gnumeric library on Linux and the older C engine on Android and
the web. This page lists what Workbook offers today, where that code comes
from and what the new engine covers.

## Rules for contributors

- Work from public descriptions: OpenFormula (ODF 1.3 part 4), the ODF and
  Office Open XML file format standards, papers, textbooks and mathematical
  definitions. Name the source in a comment at each non-trivial algorithm.
- Do not read or copy the source of Gnumeric, goffice, LibreOffice, R, GSL or
  another GPL or LGPL project, and do not read the older Workbook engine.
- Comparing results with an installed spreadsheet program is fine.
- Permissively licensed code needs its notice in a `NOTICE` file. There is none
  so far, because no outside code is used.

## Testing the replacement engine

The [candidate tests](../tests/README.md) use their own manifest and lock. They
mount the same editor and guest client with `ziran/spreadsheet` and exercise
private files on each host. Production still uses its existing engine. A candidate
save never migrates a production library.

Of the 653 original formula names, 651 have implementations in Formula.
`ATL_LAST` needs an explicit host feed and `GETENV` is restricted. The candidate
returns `#N/A` for both without host data. DDE is outside that inventory and stays
unsupported. A count of implemented names does not guarantee identical results
for every argument. Compare synthetic inputs with the installed program and run
the formula and document suites in their respective modules.

For JSON exchange, save the edited input and any unchanged original style
fields. A flattened list of displayed values loses formulas and references.
The writer checks the sparse layout and refuses features the old format cannot
represent, such as pivot tables, array formulas or defined ranges. The Linux
integration test also uses `ssconvert` to edit the two synthetic Gnumeric files
between launches and checks the returned formula, value and formatting.

Excel replacement requires confirmation. A fixed-layout report can retain its
pivot cache when its local source values change. Gnumeric and ODS carry private
extensions for supported pivots. Another editor can discard those extensions.
Check `importOmissions()` after edits and handle a null `fileBytes()` result by
keeping both the original file and pending edits. For the supported layouts and
refusal cases, see the Spreadsheet module's README and `tests/xlsx_pivot.py`.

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
