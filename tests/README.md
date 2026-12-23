# Structure tests

Row and column insert/delete rules for both workbook engines: references
below the edit shift, deleted SUM inputs become zero, other deleted references turn into `#REF!`, spanning ranges
shrink, absolute markers move, cross-sheet references follow, and string
literals stay untouched. The suite runs every rule against the native
engine (`ziran/gnumeric/workbook`) and the portable one
(`ziran/gnumeric/document`), and round-trips an edited workbook through a
save and reopen.

Run from this folder (the same pkg-config setup as the app build applies):

    ../../ziran/ziran update
    ../../ziran/ziran run .
