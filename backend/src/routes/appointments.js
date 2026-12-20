// Appointments: list by date, create, update.
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const APPOINTMENT_STATUSES = ['booked', 'confirmed', 'done', 'completed', 'cancelled', 'no_show'];
const DONE_STATUSES = ['done', 'completed'];

function shapeAppointment(r) {
  if (!r) return r;
  const price = Number(r.price) || 0;
  const pct = Number(r.commission_pct) || 0;
  return {
    ...r,
    service_name: r.service,
    employee_id: r.staff_id,
    customer_phone: r.phone,
    price,
    duration_min: Number(r.duration_min) || 30,
    commission_pct: pct,
    commission_amount: Math.round(price * pct) / 100,
    walkin: !!r.walkin,
  };
}

function moneyFields(b) {
  const price = b.price === undefined ? 0 : Number(b.price);
  const duration = b.duration_min === undefined ? 30 : Number(b.duration_min);
  const pct = b.commission_pct === undefined ? 0 : Number(b.commission_pct);
  if (!Number.isFinite(price) || price < 0) return { error: 'price must be a non-negative number' };
  if (!Number.isFinite(duration) || duration <= 0 || duration > 1440) return { error: 'duration_min must be 1-1440' };
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { error: 'commission_pct must be 0-100' };
  return { price, duration, pct };
}

function validDateTime(date, time) {
  if (date !== undefined && date !== null && date !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return 'date must be YYYY-MM-DD';
  if (time !== undefined && time !== null && time !== '' && !/^\d{2}:\d{2}(:\d{2})?$/.test(String(time))) return 'time must be HH:MM';
  return null;
}

function toMinutes(t) {
  const m = String(t || '').match(/^(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

async function staffConflict(tid, staffId, date, time, durationMin = 30, excludeId = null) {
  if (!staffId || !date || !time) return false;
  const start = toMinutes(time);
  if (start === null) return false;
  const end = start + (Number(durationMin) || 30);
  const r = await query(
    `SELECT time, duration_min FROM appointments WHERE tenant_id = $1 AND staff_id = $2 AND date = $3
       AND COALESCE(status, 'booked') NOT IN ('cancelled', 'no_show') AND ($4::int IS NULL OR id <> $4)`,
    [tid, Number(staffId), date, excludeId]
  );
  return r.rows.some((row) => {
    const s = toMinutes(row.time);
    if (s === null) return false;
    const e = s + (Number(row.duration_min) || 30);
    return start < e && s < end;
  });
}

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
  res.json({ date, data: r.rows.map(shapeAppointment) });
});

// POST /api/appointments {date, time, service|service_name, staff_id|employee_id,
// customer_name, phone|customer_phone, price, duration_min, commission_pct, walkin}
router.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const b = req.body || {};
  const date = b.date;
  const time = b.time;
  const service = b.service ?? b.service_name;
  const staff_id = b.staff_id ?? b.employee_id;
  const customer_name = b.customer_name;
  const phone = b.phone ?? b.customer_phone;
  if (!date) return res.status(400).json({ error: 'date is required' });
  if (!customer_name || !String(customer_name).trim()) {
    return res.status(400).json({ error: 'customer_name is required' });
  }
  const badDt = validDateTime(date, time);
  if (badDt) return res.status(400).json({ error: badDt });
  const mf = moneyFields(b);
  if (mf.error) return res.status(400).json({ error: mf.error });
  if (staff_id) {
    const er = await query('SELECT id FROM employees WHERE tenant_id = $1 AND id = $2', [tid, Number(staff_id)]);
    if (!er.rows[0]) return res.status(400).json({ error: 'Staff member not found' });
    if (await staffConflict(tid, staff_id, date, time, mf.duration)) {
      return res.status(409).json({ error: 'Staff member already has an appointment at this time' });
    }
  }
  const ir = await query(
    `INSERT INTO appointments (tenant_id, date, time, service, staff_id, customer_name, phone, status, price, duration_min, commission_pct, walkin, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'booked', $8, $9, $10, $11, $12) RETURNING *`,
    [tid, date, time || null, service || null, staff_id ? Number(staff_id) : null,
      String(customer_name).trim(), phone || null, mf.price, mf.duration, mf.pct, !!b.walkin, nowIso()]
  );
  const newId = ir.rows[0].id;
  try { await logAudit(req.user.id, 'appointment.create', 'appointments', newId, { date, time, service, price: mf.price }, tid); } catch {}
  res.status(201).json({ id: newId, appointment: shapeAppointment(ir.rows[0]) });
});

// PUT /api/appointments/:id {status, ...}
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const ar = await query('SELECT id FROM appointments WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!ar.rows[0]) return res.status(404).json({ error: 'Appointment not found' });
  const b = req.body || {};
  const date = b.date;
  const time = b.time;
  const service = b.service !== undefined ? b.service : b.service_name;
  const staff_id = b.staff_id !== undefined ? b.staff_id : b.employee_id;
  const customer_name = b.customer_name;
  const phone = b.phone !== undefined ? b.phone : b.customer_phone;
  const status = b.status;
  const badDt = validDateTime(date, time);
  if (badDt) return res.status(400).json({ error: badDt });
  if (status !== undefined && status !== null && status !== '' && !APPOINTMENT_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${APPOINTMENT_STATUSES.join(', ')}` });
  }
  const mf = moneyFields({
    price: b.price === undefined ? 0 : b.price,
    duration_min: b.duration_min === undefined ? 30 : b.duration_min,
    commission_pct: b.commission_pct === undefined ? 0 : b.commission_pct,
  });
  if ((b.price !== undefined || b.duration_min !== undefined || b.commission_pct !== undefined) && mf.error) {
    return res.status(400).json({ error: mf.error });
  }
  if (date !== undefined || time !== undefined || staff_id !== undefined || b.duration_min !== undefined) {
    const cur = await query('SELECT date, time, staff_id, status, duration_min FROM appointments WHERE tenant_id = $1 AND id = $2', [tid, id]);
    const c = cur.rows[0];
    const effStaff = staff_id !== undefined ? staff_id : c.staff_id;
    const effDate = date !== undefined ? date : c.date;
    const effTime = time !== undefined ? time : c.time;
    const effStatus = status !== undefined ? status : c.status;
    const effDur = b.duration_min !== undefined ? mf.duration : (Number(c.duration_min) || 30);
    if (!['cancelled', 'no_show'].includes(effStatus) && await staffConflict(tid, effStaff, effDate, effTime, effDur, id)) {
      return res.status(409).json({ error: 'Staff member already has an appointment at this time' });
    }
  }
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
  if (b.price !== undefined) { sets.push(`price = $${vals.length + 1}`); vals.push(mf.price); }
  if (b.duration_min !== undefined) { sets.push(`duration_min = $${vals.length + 1}`); vals.push(mf.duration); }
  if (b.commission_pct !== undefined) { sets.push(`commission_pct = $${vals.length + 1}`); vals.push(mf.pct); }
  if (status !== undefined) {
    sets.push(`status = $${vals.length + 1}`); vals.push(status || null);
    if (DONE_STATUSES.includes(status)) { sets.push(`completed_at = $${vals.length + 1}`); vals.push(nowIso()); }
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  const ur = await query(`UPDATE appointments SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length} RETURNING *`, vals);
  try { await logAudit(req.user.id, 'appointment.update', 'appointments', id, { status }, tid); } catch {}
  res.json({ ok: true, appointment: shapeAppointment(ur.rows[0]) });
});

export default router;
