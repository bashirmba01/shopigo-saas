import { useEffect, useState } from 'react';
import { api, fmtRs } from '../api';
import { useToast } from '../toast';
import { Button, Field, Input, Select, Modal, cx } from '../components/ui';
import { IconSchool, IconSearch, IconUser } from '../components/icons';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';
import { useLang } from '../lang';

export default function Classrooms() {
  const toast = useToast();
  const [classrooms, setClassrooms] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const { lang } = useLang();
  const [addTeacherOpen, setAddTeacherOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState({
    name: '',
    section: 'A',
    grade_level: 'Primary',
    room_no: '',
    capacity: 35,
    class_teacher_id: '',
    monthly_tuition_fee: 2500,
    is_active: true,
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [clsRes, empRes] = await Promise.all([
        api('/api/school/classrooms'),
        api('/api/employees'),
      ]);
      setClassrooms(clsRes.classrooms || []);
      setTeachers(Array.isArray(empRes) ? empRes : empRes?.employees || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load classrooms');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      section: 'A',
      grade_level: 'Primary',
      room_no: '',
      capacity: 35,
      class_teacher_id: teachers[0]?.id || '',
      monthly_tuition_fee: 2500,
      is_active: true,
    });
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({
      name: c.name,
      section: c.section || 'A',
      grade_level: c.grade_level || 'Primary',
      room_no: c.room_no || '',
      capacity: c.capacity || 35,
      class_teacher_id: c.class_teacher_id || '',
      monthly_tuition_fee: c.monthly_tuition_fee || 0,
      is_active: c.is_active ?? true,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await api('/api/school/classrooms', {
        method: 'POST',
        body: editing ? { id: editing.id, ...form } : form,
      });
      toast.success(editing ? 'Classroom updated' : 'Classroom created');
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Error saving classroom');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this classroom? Students assigned will be unlinked.')) return;
    try {
      await api(`/api/school/classrooms/${id}`, { method: 'DELETE' });
      toast.success('Classroom deleted');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to delete');
    }
  };

  const filtered = classrooms.filter(
    (c) =>
      c.name.toLowerCase().includes(q.toLowerCase()) ||
      (c.section && c.section.toLowerCase().includes(q.toLowerCase())) ||
      (c.grade_level && c.grade_level.toLowerCase().includes(q.toLowerCase())) ||
      (c.class_teacher_name && c.class_teacher_name.toLowerCase().includes(q.toLowerCase()))
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
            <span className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center">
              <IconSchool className="w-5 h-5" />
            </span>
            Classrooms & Sections
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Manage grade levels, sections, class teachers, room capacities & tuition fees
          </p>
        </div>
        <Button onClick={openAdd} className="bg-emerald-600 hover:bg-emerald-700 text-white">
          + Add Classroom
        </Button>
      </div>

      {/* Search & Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="md:col-span-2 relative">
          <IconSearch className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search class, section, teacher..."
            className="pl-9"
          />
        </div>
        <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 flex items-center justify-between shadow-sm">
          <span className="text-sm text-gray-500 dark:text-gray-400">Total Classes</span>
          <span className="text-xl font-bold text-gray-900 dark:text-white">{classrooms.length}</span>
        </div>
        <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 flex items-center justify-between shadow-sm">
          <span className="text-sm text-gray-500 dark:text-gray-400">Total Students</span>
          <span className="text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {classrooms.reduce((acc, c) => acc + Number(c.student_count || 0), 0)}
          </span>
        </div>
      </div>

      {/* Grid of Classrooms */}
      {loading ? (
        <div className="text-center py-12 text-gray-400">Loading classrooms...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-neutral-800 rounded-xl border border-dashed border-gray-300 dark:border-neutral-700">
          <p className="text-gray-500">No classrooms found. Click "+ Add Classroom" to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((c) => {
            const pct = Math.min(100, Math.round(((Number(c.student_count) || 0) / (Number(c.capacity) || 35)) * 100));
            return (
              <div
                key={c.id}
                className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-5 shadow-sm hover:shadow-md transition space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-gray-900 dark:text-white">{c.name}</h3>
                      <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400">
                        Sec {c.section}
                      </span>
                    </div>
                    <span className="text-xs text-gray-400 dark:text-gray-500">{c.grade_level}</span>
                  </div>
                  <span className="text-xs font-mono px-2 py-1 bg-gray-100 dark:bg-neutral-700 text-gray-600 dark:text-gray-300 rounded">
                    Room {c.room_no || 'N/A'}
                  </span>
                </div>

                {/* Teacher Info */}
                <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-neutral-700/50 p-2.5 rounded-lg">
                  <IconUser className="w-4 h-4 text-emerald-600" />
                  <span className="truncate">
                    Incharge: <strong>{c.class_teacher_name || 'Not Assigned'}</strong>
                  </span>
                </div>

                {/* Capacity Gauge */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400">
                    <span>Enrolled: {c.student_count || 0}</span>
                    <span>Capacity: {c.capacity}</span>
                  </div>
                  <div className="w-full h-2 bg-gray-100 dark:bg-neutral-700 rounded-full overflow-hidden">
                    <div
                      className={cx(
                        'h-full transition-all',
                        pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Fee & Actions */}
                <div className="flex items-center justify-between pt-2 border-t border-gray-100 dark:border-neutral-700 text-sm">
                  <div>
                    <span className="text-xs text-gray-400 block">Monthly Fee</span>
                    <span className="font-bold text-gray-800 dark:text-gray-200">
                      {fmtRs(c.monthly_tuition_fee || 0)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEdit(c)}
                      className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 px-2.5 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(c.id)}
                      className="text-xs font-semibold text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Classroom' : 'New Classroom'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Class / Grade Name *">
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Grade 9, Nursery, Hifz-1"
              />
            </Field>
            <Field label="Section *">
              <Input
                required
                value={form.section}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                placeholder="e.g. A, B, Blue"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Grade Level / Category">
              <Select
                value={form.grade_level}
                onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
              >
                <option value="Pre-School">Pre-School / Montessori</option>
                <option value="Primary">Primary (Class 1-5)</option>
                <option value="Middle">Middle (Class 6-8)</option>
                <option value="Secondary">Secondary / Metric (9-10)</option>
                <option value="O-Level">O / A Levels</option>
                <option value="Hifz">Hifz-ul-Quran (Madrasa)</option>
                <option value="Darse Nizami">Darse Nizami / Aalim</option>
              </Select>
            </Field>
            <Field label="Room Number">
              <Input
                value={form.room_no}
                onChange={(e) => setForm({ ...form, room_no: e.target.value })}
                placeholder="e.g. Room 102, Lab A"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Class Teacher (Incharge)">
              <Select
                value={form.class_teacher_id}
                onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setAddTeacherOpen(true);
                  else setForm({ ...form, class_teacher_id: e.target.value });
                }}
              >
                <option value="">-- None Assigned --</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.role})
                  </option>
                ))}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Teacher', 'Teacher', 'استاد')}</option>
              </Select>
            </Field>
            <Field label="Class Student Capacity">
              <Input
                type="number"
                min="5"
                max="100"
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
              />
            </Field>
          </div>

          <Field label="Monthly Tuition Fee (PKR)">
            <Input
              type="number"
              min="0"
              value={form.monthly_tuition_fee}
              onChange={(e) => setForm({ ...form, monthly_tuition_fee: e.target.value })}
            />
          </Field>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-200 dark:border-neutral-700">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {editing ? 'Save Changes' : 'Create Class'}
            </Button>
          </div>
        </form>
      </Modal>
      <InlineAddModal
        open={addTeacherOpen}
        onClose={() => setAddTeacherOpen(false)}
        title={addNewLabel(lang, 'Teacher', 'Teacher', 'استاد')}
        lang={lang}
        onSave={async (v) => {
          const res = await api('/api/employees', { method: 'POST', body: { name: v.name.trim(), phone: (v.phone || '').trim(), role: 'teacher' } });
          return res?.employee || res;
        }}
        onCreated={(emp) => {
          if (emp?.id) { setTeachers((prev) => [...prev, emp]); setForm((f) => ({ ...f, class_teacher_id: emp.id })); }
        }}
      />
    </div>
  );
}
