// Timetable & Period Scheduler with Real-Time Clash Detection Engine
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';

const timetableRouter = newRouter();
timetableRouter.use(requireAuth, requireTenant);

// GET /api/timetable?classroom_id=1&teacher_id=2&day=Monday
timetableRouter.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, teacher_id, day } = req.query;

  let sql = `
    SELECT tp.*, 
           c.name as class_name, c.section as class_section,
           s.name as subject_name, s.code as subject_code, s.name_ur as subject_name_ur,
           e.name as teacher_name, e.employee_code as teacher_code
    FROM timetable_periods tp
    JOIN classrooms c ON c.id = tp.classroom_id AND c.tenant_id = $1
    JOIN subjects s ON s.id = tp.subject_id AND s.tenant_id = $1
    JOIN employees e ON e.id = tp.teacher_id AND e.tenant_id = $1
    WHERE tp.tenant_id = $1
  `;
  const params = [tid];

  if (classroom_id) {
    params.push(Number(classroom_id));
    sql += ` AND tp.classroom_id = $${params.length}`;
  }
  if (teacher_id) {
    params.push(Number(teacher_id));
    sql += ` AND tp.teacher_id = $${params.length}`;
  }
  if (day) {
    params.push(day);
    sql += ` AND tp.day_of_week = $${params.length}`;
  }

  sql += ` ORDER BY tp.day_of_week, tp.period_no`;

  try {
    const r = await query(sql, params);
    res.json({ slots: r.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/timetable/slot - Create or update a period slot with CLASH DETECTION
timetableRouter.post('/slot', async (req, res) => {
  const tid = req.user.tenantId;
  const {
    id,
    classroom_id,
    subject_id,
    teacher_id,
    day_of_week,
    period_no,
    start_time,
    end_time,
    room_no
  } = req.body || {};

  if (!classroom_id || !subject_id || !teacher_id || !day_of_week || !period_no) {
    return res.status(400).json({ error: 'classroom_id, subject_id, teacher_id, day_of_week, and period_no are required' });
  }

  // --- SMART CLASH DETECTION ENGINE ---
  // 1. Check if Teacher is already busy in ANY other class during the same period and day
  let teacherClashSql = `
    SELECT tp.id, tp.period_no, tp.day_of_week, c.name as class_name, c.section as class_section, s.name as subject_name, e.name as teacher_name
    FROM timetable_periods tp
    JOIN classrooms c ON c.id = tp.classroom_id
    JOIN subjects s ON s.id = tp.subject_id
    JOIN employees e ON e.id = tp.teacher_id
    WHERE tp.tenant_id = $1 
      AND tp.teacher_id = $2 
      AND tp.day_of_week = $3 
      AND tp.period_no = $4
  `;
  const clashParams = [tid, Number(teacher_id), day_of_week, Number(period_no)];
  if (id) {
    clashParams.push(Number(id));
    teacherClashSql += ` AND tp.id != $${clashParams.length}`;
  }

  const clashResult = await query(teacherClashSql, clashParams);
  if (clashResult.rows.length > 0) {
    const clash = clashResult.rows[0];
    return res.status(409).json({
      error: `Teacher Clash Detected! ${clash.teacher_name} is already assigned to ${clash.class_name} (${clash.class_section}) for ${clash.subject_name} on ${day_of_week} Period ${period_no}.`,
      clash_type: 'teacher_double_booking',
      clash
    });
  }

  // 2. Upsert the period slot
  try {
    if (id) {
      const upd = await query(
        `UPDATE timetable_periods 
         SET classroom_id = $1, subject_id = $2, teacher_id = $3, day_of_week = $4, period_no = $5, start_time = $6, end_time = $7, room_no = $8
         WHERE tenant_id = $9 AND id = $10 RETURNING *`,
        [Number(classroom_id), Number(subject_id), Number(teacher_id), day_of_week, Number(period_no), start_time || '08:00', end_time || '08:45', room_no || null, tid, Number(id)]
      );
      return res.json({ success: true, slot: upd.rows[0] });
    }

    const ins = await query(
      `INSERT INTO timetable_periods (tenant_id, classroom_id, subject_id, teacher_id, day_of_week, period_no, start_time, end_time, room_no)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (tenant_id, classroom_id, day_of_week, period_no) 
       DO UPDATE SET subject_id = excluded.subject_id, teacher_id = excluded.teacher_id, start_time = excluded.start_time, end_time = excluded.end_time, room_no = excluded.room_no
       RETURNING *`,
      [tid, Number(classroom_id), Number(subject_id), Number(teacher_id), day_of_week, Number(period_no), start_time || '08:00', end_time || '08:45', room_no || null]
    );
    res.json({ success: true, slot: ins.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/timetable/slot/:id
timetableRouter.delete('/slot/:id', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  await query('DELETE FROM timetable_periods WHERE tenant_id = $1 AND id = $2', [tid, id]);
  res.json({ success: true });
});

export default timetableRouter;
