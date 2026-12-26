"""Generate independent 2D and 3D surface inputs for chart-screen.py."""
from openpyxl import Workbook
from openpyxl.chart import Reference, SurfaceChart, SurfaceChart3D
sample = Workbook()
for kind, chart in [('surface', SurfaceChart()), ('surface3d', SurfaceChart3D())]:
    sheet = sample.active if kind == 'surface' else sample.create_sheet()
    sheet.title = kind
    for row in [(1, 2, 3), (4, 5, 6), (7, 8, 9)]:
        sheet.append(row)
    chart.add_data(Reference(sheet, min_col=1, max_col=3, min_row=1, max_row=3))
    sheet.add_chart(chart, 'E2')
sample.save('build/surfaces.xlsx')
