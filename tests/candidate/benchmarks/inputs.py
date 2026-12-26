"""Build small deterministic ODS inputs for the public candidate API."""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED


def document(rows, columns, formula):
    with BytesIO() as data:
        with ZipFile(data, 'w') as archive:
            archive.writestr(ZipInfo('mimetype'), 'application/vnd.oasis.opendocument.spreadsheet')
            archive.writestr(ZipInfo('content.xml'), f'''<office:document-content
 xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
 xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
 xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2">
 <office:body><office:spreadsheet><table:table table:name="Data">
 <table:table-row table:number-rows-repeated="{rows}">
 <table:table-cell table:number-columns-repeated="{columns}" {formula}
 office:value-type="float" office:value="1"/>
 </table:table-row></table:table></office:spreadsheet></office:body>
 </office:document-content>''', compress_type=ZIP_DEFLATED)
        return list(data.getvalue())


Path('build').mkdir(exist_ok=True)
with Path('build/large-inputs.ts').open('w') as out:
    for name, rows, cols, formula in [('large', 25000, 4, ''),
                                      ('over', 1048576, 500, 'table:formula="of:=1"')]:
        out.write(f'export const {name} = new Uint8Array({document(rows, cols, formula)});\n')
