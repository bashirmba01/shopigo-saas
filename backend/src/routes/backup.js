// Backup: full JSON dump of every tenant-scoped table for the caller's
// tenant (admin only). Platform tables (tenants/plans/platform_users) are
// intentionally NOT included — the owner panel (separate worker) handles those.
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireRole, requireTenant } from '../auth.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const TENANT_TABLES = [
  'users', 'products', 'product_variants', 'sales', 'sale_items', 'suppliers',
  'supplier_payments', 'purchase_orders', 'purchase_order_items', 'grn', 'grn_items',
  'customers', 'customer_ledger', 'employees', 'attendance', 'payroll', 'expenses',
  'tables_r', 'kot_orders', 'rooms', 'room_folios', 'room_folio_charges',
  'appointments', 'product_batches', 'settings', 'audit_log', 'day_closes', 'branches',
  'distribution_orders', 'distribution_order_items'
];

router.get('/export', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const dump = {};
  for (const t of TENANT_TABLES) {
    try {
      const r = await query(`SELECT * FROM "${t}" WHERE tenant_id = $1`, [tid]);
      dump[t] = r.rows;
    } catch {
      dump[t] = [];
    }
  }
  res.json({ exported_at: nowIso(), tenant_id: tid, tables: dump });
});

router.post('/restore', requireRole('admin'), async (req, res) => {
  const tid = req.user.tenantId;
  const { tables } = req.body || {};
  if (!tables || typeof tables !== 'object') {
    return res.status(400).json({ error: 'Invalid backup file: tables object missing' });
  }

  const client = await getClient();
  let restoredCount = 0;
  const restoredTables = [];

  try {
    await client.query('BEGIN');

    const deleteOrder = [
      'product_variants', 'sale_items', 'sales', 'grn_items', 'grn',
      'purchase_order_items', 'purchase_orders', 'supplier_payments', 'suppliers',
      'customer_ledger', 'customers', 'attendance', 'payroll', 'employees',
      'expenses', 'kot_orders', 'tables_r', 'room_folio_charges', 'room_folios', 'rooms',
      'appointments', 'product_batches', 'products', 'distribution_order_items', 'distribution_orders',
      'audit_log', 'day_closes'
    ];

    for (const t of deleteOrder) {
      if (tables[t]) {
        try {
          await client.query(`DELETE FROM "${t}" WHERE tenant_id = $1`, [tid]);
        } catch {}
      }
    }

    for (const [table, rows] of Object.entries(tables)) {
      if (!Array.isArray(rows) || rows.length === 0) continue;
      if (table === 'users' || table === 'settings' || table === 'tenants') continue;

      for (const row of rows) {
        const rowData = { ...row, tenant_id: tid };
        delete rowData.id;

        const cols = Object.keys(rowData);
        if (cols.length === 0) continue;

        const colNames = cols.map(c => `"${c}"`).join(', ');
        const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
        const vals = cols.map(c => rowData[c]);

        try {
          await client.query(
            `INSERT INTO "${table}" (${colNames}) VALUES (${placeholders})`,
            vals
          );
          restoredCount++;
        } catch {
          // ignore row insert issues if minor schema divergence
        }
      }
      restoredTables.push(table);
    }

    await client.query('COMMIT');
    res.json({ ok: true, restored_rows: restoredCount, tables: restoredTables });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch {}
    res.status(500).json({ error: `Restore failed: ${err.message}` });
  } finally {
    client.release();
  }
});

export default router;
