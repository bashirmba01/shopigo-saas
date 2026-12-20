// Category management: list, create, update, delete per tenant.
import { query, getClient, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/categories?pack=&active=1
router.get('/', async (req, res) => {
  const tid = req.user.tenantId || req.user.tenant_id;
  const { pack } = req.query;
  let { active } = req.query;
  active = active === undefined || active === '' ? true : Number(active) !== 0;

  const conds = ['c.tenant_id = $1'];
  const params = [tid];

  if (active !== null) {
    conds.push(`c.is_active = $${params.length + 1}`);
    params.push(active);
  }

  if (pack && pack !== 'all') {
    conds.push(`(c.pack = $${params.length + 1} OR c.pack = 'all')`);
    params.push(pack);
  }

  const sql = `
    SELECT c.id, c.name, c.name_ur, c.icon, c.pack, c.sort_order, c.is_active, c.created_at,
           COUNT(p.id)::int as product_count
    FROM categories c
    LEFT JOIN products p ON p.tenant_id = c.tenant_id AND p.category = c.name AND p.is_active = true
    WHERE ${conds.join(' AND ')}
    GROUP BY c.id
    ORDER BY c.sort_order ASC, c.name ASC
  `;

  try {
    const r = await query(sql, params);
    res.json(r.rows.map(flags01));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/categories
router.post('/', async (req, res) => {
  const tid = req.user.tenantId || req.user.tenant_id;
  const { name, name_ur, icon, pack, sort_order } = req.body || {};

  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Category name is required' });
  }

  const cleanName = String(name).trim();
  const cleanNameUr = name_ur ? String(name_ur).trim() : null;
  const cleanIcon = icon ? String(icon).trim() : '📦';
  const cleanPack = pack ? String(pack).trim() : 'all';
  const cleanSort = Number(sort_order) || 0;

  try {
    const r = await query(
      `INSERT INTO categories (tenant_id, name, name_ur, icon, pack, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       ON CONFLICT (tenant_id, name) DO UPDATE
       SET name_ur = COALESCE(EXCLUDED.name_ur, categories.name_ur),
           icon = EXCLUDED.icon,
           pack = EXCLUDED.pack,
           sort_order = EXCLUDED.sort_order,
           is_active = true
       RETURNING *`,
      [tid, cleanName, cleanNameUr, cleanIcon, cleanPack, cleanSort]
    );
    res.status(201).json(flags01(r.rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/categories/:id
router.put('/:id', async (req, res) => {
  const tid = req.user.tenantId || req.user.tenant_id;
  const id = Number(req.params.id);
  const { name, name_ur, icon, pack, sort_order, is_active } = req.body || {};

  try {
    const current = await query('SELECT * FROM categories WHERE id = $1 AND tenant_id = $2', [id, tid]);
    if (!current.rows.length) return res.status(404).json({ error: 'Category not found' });

    const oldName = current.rows[0].name;
    const newName = name !== undefined ? String(name).trim() : oldName;
    const newNameUr = name_ur !== undefined ? (name_ur ? String(name_ur).trim() : null) : current.rows[0].name_ur;
    const newIcon = icon !== undefined ? String(icon).trim() : current.rows[0].icon;
    const newPack = pack !== undefined ? String(pack).trim() : current.rows[0].pack;
    const newSort = sort_order !== undefined ? (Number(sort_order) || 0) : current.rows[0].sort_order;
    const newActive = is_active !== undefined ? Boolean(is_active) : current.rows[0].is_active;

    if (!newName) return res.status(400).json({ error: 'Category name cannot be empty' });
    if (oldName !== newName) {
      const dup = await query('SELECT id FROM categories WHERE tenant_id = $1 AND name = $2 AND id <> $3', [tid, newName, id]);
      if (dup.rows.length) return res.status(400).json({ error: 'Category already exists' });
    }

    const client = await getClient();
    try {
      await client.query('BEGIN');
      const r = await client.query(
        `UPDATE categories
         SET name = $1, name_ur = $2, icon = $3, pack = $4, sort_order = $5, is_active = $6
         WHERE id = $7 AND tenant_id = $8
         RETURNING *`,
        [newName, newNameUr, newIcon, newPack, newSort, newActive, id, tid]
      );
      // If category name changed, update products that had old category name
      if (oldName !== newName) {
        await client.query(
          'UPDATE products SET category = $1 WHERE tenant_id = $2 AND category = $3',
          [newName, tid, oldName]
        );
      }
      await client.query('COMMIT');
      res.json(flags01(r.rows[0]));
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      if (err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''))) {
        return res.status(400).json({ error: 'Category already exists' });
      }
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/categories/:id
router.delete('/:id', async (req, res) => {
  const tid = req.user.tenantId || req.user.tenant_id;
  const id = Number(req.params.id);

  try {
    const cat = await query('SELECT name FROM categories WHERE id = $1 AND tenant_id = $2', [id, tid]);
    if (!cat.rows.length) return res.status(404).json({ error: 'Category not found' });

    // Products using this category move to Uncategorized (never orphaned).
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const moved = await client.query(
        "UPDATE products SET category = 'Uncategorized' WHERE tenant_id = $1 AND category = $2",
        [tid, cat.rows[0].name]
      );
      if ((moved.rowCount || 0) > 0) {
        await client.query(
          `INSERT INTO categories (tenant_id, name, icon, pack, sort_order, is_active) VALUES ($1, 'Uncategorized', '📦', 'all', 999, true)
           ON CONFLICT (tenant_id, name) DO UPDATE SET is_active = true`,
          [tid]
        );
      }
      await client.query('DELETE FROM categories WHERE id = $1 AND tenant_id = $2', [id, tid]);
      await client.query('COMMIT');
      res.json({ ok: true, message: 'Category deleted', products_moved: moved.rowCount || 0 });
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
