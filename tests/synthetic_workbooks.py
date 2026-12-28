"""Build independent synthetic inputs for Workbook and Werkzeug tests."""
import gzip
import json
from pathlib import Path
import sys
from xml.etree import ElementTree as ET

SHOP = [
    ['Item', 'Price', 'Count', 'Sum'],
    ['Bread', 2.5, 3, '=B2*C2'],
    ['Milk', 1.2, 4, '=B3*C3'],
    ['Käse, alt', 7.95, 1, '=B4*C4'],
    ['Total', '', '', '=sum(D2:D4)'],
    ['Big', '=IF(D5>20,"yes","no")'],
]


def draft(android):
    cells = {}
    for row, values in enumerate(SHOP):
        for col, value in enumerate(values):
            cell = dict(row=row, column=col, text=str(value))
            if 1 <= row <= 4 and col:
                cell['style'] = dict(format=522, digits=2)
            cells[row * 16384 + col] = cell
    sheets = [dict(name='Sheet1', visible=True, hidden={2: True}, cells=cells),
              dict(name='Summary', visible=True, tabColor=dict(hasBg=True, bgRgba=862362111),
                   cells={0: dict(row=0, column=0, text="='Sheet1'!D5*2")})]
    return json.dumps(dict(name='test.gnumeric', sheets=sheets) if android else sheets).encode()


def gnumeric(kind):
    tool = kind == 'werkzeug'
    grouped = kind in ('android', 'browser')
    book = ET.Element('Workbook', xmlns='http://www.gnumeric.org/v10.dtd')
    sheets = ET.SubElement(book, 'Sheets')
    sheet = ET.SubElement(sheets, 'Sheet')
    ET.SubElement(sheet, 'Name').text = 'shop.csv' if kind == 'linux' else 'Sheet1'
    if not tool:
        styles = ET.SubElement(sheet, 'Styles')
        region = ET.SubElement(styles, 'StyleRegion', startCol='1' if grouped else '3',
                               endCol='3', startRow='1', endRow='4')
        ET.SubElement(region, 'Style', Format='$#,##0.00' if grouped else '0.00')
    if grouped:
        ET.SubElement(ET.SubElement(sheet, 'Rows'), 'RowInfo', No='2', Hidden='1', Unit='15')
        summary = ET.SubElement(sheets, 'Sheet', TabColor='3333:6666:9999')
        ET.SubElement(summary, 'Name').text = 'Summary'
        ET.SubElement(ET.SubElement(summary, 'Cells'), 'Cell', Row='0', Col='0').text = "='Sheet1'!D5*2"
    cells = ET.SubElement(sheet, 'Cells')
    rows = [[123], ['=A1*2'], ['hello']] if tool else SHOP
    for row, values in enumerate(rows):
        for col, value in enumerate(values):
            if value == '':
                continue
            cell = ET.SubElement(cells, 'Cell', Row=str(row), Col=str(col))
            if not isinstance(value, str):
                cell.set('ValueType', '40')
            elif not value.startswith('=') or (row == 5 and not grouped):
                cell.set('ValueType', '60')
            elif col == 3 and 1 <= row <= 3:
                cell.set('ExprID', '1')
                if row > 1:
                    continue
            cell.text = str(value)
    return gzip.compress(ET.tostring(book, encoding='utf-8', xml_declaration=True), mtime=0)


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    for name, data in [('android-workbook.json', draft(True)), ('browser-localstorage.json', draft(False)),
                       ('linux-workbook.gnumeric', gnumeric('linux')),
                       ('werkzeug-0.4.7-workbook.gnumeric', gnumeric('werkzeug'))]:
        with (folder / name).open('xb') as output:
            output.write(data)
