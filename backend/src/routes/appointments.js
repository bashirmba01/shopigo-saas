// Appointments: list by date, create, update.
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// GET /api/appointments?date=
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const date = req.query.date || todayKey();
  const r = await query(
    `SELECT a.*, e.name AS staff_name
     FROM appointments a LEFT JOIN employees e ON e.id = a.staff_id AND e.tenant_id = $1
     WHERE a.tenant_id = $1 AND a.date = $2 ORDER BY a.time, a.id`,
    [tid, date]
  );
  res.json({ date, data: r.rows });
});

// POST /api/appointments {date, time, service, staff_id, customer_name, phone}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { date, time, service, staff_id, customer_name, phone } = req.body || {};
  if (!date) return res.status(400).json({ error: 'date is required' });
  if (!customer_name || !String(customer_name).trim()) {
    return res.status(400).json({ error: 'customer_name is required' });
  }
  if (staff_id) {
    const er = await query('SELECT id FROM employees WHERE tenant_id = $1 AND id = $2', [tid, Number(staff_id)]);
    if (!er.rows[0]) return res.status(400).json({ error: 'Staff member not found' });
  }
  const ir = await query(
    `INSERT INTO appointments (tenant_id, date, time, service, staff_id, customer_name, phone, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'booked', $8) RETURNING id`,
    [tid, date, time || null, service || null, staff_id ? Number(staff_id) : null,
      String(customer_name).trim(), phone || null, nowIso()]
  );
  const newId = ir.rows[0].id;
  try { await logAudit(req.user.id, 'appointment.create', 'appointments', newId, { date, time, service }, tid); } catch {}
  res.status(201).json({ id: newId });
});

// PUT /api/appointments/:id {status, ...}
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const ar = await query('SELECT id FROM appointments WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!ar.rows[0]) return res.status(404).json({ error: 'Appointment not found' });
  const { date, time, service, staff_id, customer_name, phone, status } = req.body || {};
  const sets = [];
  const vals = [];
  if (date !== undefined) { sets.push(`date = $${vals.length + 1}`); vals.push(date || null); }
  if (time !== undefined) { sets.push(`time = $${vals.length + 1}`); vals.push(time || null); }
  if (service !== undefined) { sets.push(`service = $${vals.length + 1}`); vals.push(service || null); }
  if (staff_id !== undefined) {
    if (staff_id) {
      const er = await query('SELECT id FROM employees WHERE tenant_id = $1 AND id = $2', [tid, Number(staff_id)]);
      if (!er.rows[0]) return res.status(400).json({ error: 'Staff member not found' });
    }
    sets.push(`staff_id = $${vals.length + 1}`); vals.push(staff_id ? Number(staff_id) : null);
  }
  if (customer_name !== undefined) { sets.push(`customer_name = $${vals.length + 1}`); vals.push(customer_name || null); }
  if (phone !== undefined) { sets.push(`phone = $${vals.length + 1}`); vals.push(phone || null); }
  if (status !== undefined) { sets.push(`status = $${vals.length + 1}`); vals.push(status || null); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE appointments SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  try { await logAudit(req.user.id, 'appointment.update', 'appointments', id, { status }, tid); } catch {}
  res.json({ ok: true });
});

export default router;
