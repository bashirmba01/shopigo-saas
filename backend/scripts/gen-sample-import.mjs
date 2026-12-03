// One-off generator: docs/samples/sample-import.xlsx
// 200 product rows, exactly 5 bad rows:
//   - 1 missing name, 1 negative price, 1 bad expiry, 2 duplicate SKUs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

const rows = [
  ['name', 'sku', 'barcode', 'category', 'cost_price', 'sale_price', 'tax_rate', 'stock_qty', 'low_stock_alert', 'expiry_date'],
];
const cats = ['Grocery', 'Dairy', 'Bakery', 'Beverages', 'Household'];
for (let i = 1; i <= 200; i++) {
  const sku = `SKU-${String(i).padStart(4, '0')}`;
  rows.push([
    `Product ${i}`,
    sku,
    `89000000${String(1000 + i)}`,
    cats[i % cats.length],
    100 + i,
    120 + i,
    0,
    10 + (i % 50),
    5,
    i % 7 === 0 ? '2027-12-31' : '',
  ]);
}
// Bad row 1 (excel row 51): missing name
rows[50][0] = '';
// Bad row 2 (excel row 101): negative price
rows[100][5] = -25;
// Bad row 3 (excel row 151): bad expiry
rows[150][9] = 'not-a-date';
// Bad rows 4+5 (excel rows 181, 182): duplicate SKUs (dup of row 11's SKU)
rows[180][1] = rows[10][1];
rows[181][1] = rows[10][1];

const ws = XLSX.utils.aoa_to_sheet(rows);
ws['!cols'] = rows[0].map(() => ({ wch: 18 }));
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, 'products');
const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'samples', 'sample-import.xlsx');
fs.writeFileSync(outPath, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
console.log('wrote', outPath, 'with', rows.length - 1, 'data rows');
