import { useEffect, useState } from 'react';
import { api } from '../api';
import { useToast } from '../toast';
import { Button, Field, Input, Select, Modal, cx } from '../components/ui';
import { IconClock, IconSchool, IconUser, IconAlert } from '../components/icons';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8];

const PERIOD_DEFAULTS = {
  1: { start: '08:00', end: '08:45' },
  2: { start: '08:45', end: '09:30' },
  3: { start: '09:30', end: '10:15' },
  4: { start: '10:15', end: '11:00' },
  5: { start: '11:30', end: '12:15' }, // After Break
  6: { start: '12:15', end: '01:00' },
  7: { start: '01:00', end: '01:45' },
  8: { start: '01:45', end: '02:30' },
};

const SUBJECT_COLORS = [
  'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-900',
  'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900',
  'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-900',
  'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900',
  'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900',
  'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-900',
];

export default function Timetable() {
  const toast = useToast();
  const [classrooms, setClassrooms] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedClass, setSelectedClass] = useState('');
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [clashError, setClashError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [slotForm, setSlotForm] = useState({
    id: null,
    classroom_id: '',
    subject_id: '',
    teacher_id: '',
    day_of_week: 'Monday',
    period_no: 1,
    start_time: '08:00',
    end_time: '08:45',
    room_no: '',
  });

  const loadData = async () => {
    try {
      setLoading(true);
      const [clsRes, empRes, subRes] = await Promise.all([
        api('/api/school/classrooms'),
        api('/api/employees'),
        api('/api/school/subjects'),
      ]);
      const clsList = clsRes.classrooms || [];
      setClassrooms(clsList);
      setTeachers(Array.isArray(empRes) ? empRes : empRes?.employees || []);
      setSubjects(subRes.subjects || []);

      if (clsList.length > 0 && !selectedClass) {
        setSelectedClass(String(clsList[0].id));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load initial data');
    } finally {
      setLoading(false);
    }
  };

  const loadSlots = async () => {
    if (!selectedClass && !selectedTeacher) return;
    try {
      const q = selectedTeacher
        ? `?teacher_id=${selectedTeacher}`
        : `?classroom_id=${selectedClass}`;
      const res = await api(`/api/timetable${q}`);
      setSlots(res.slots || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load timetable slots');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    loadSlots();
  }, [selectedClass, selectedTeacher]);

  const openAddSlot = (day, pNo) => {
    setClashError(null);
    const timings = PERIOD_DEFAULTS[pNo] || { start: '08:00', end: '08:45' };
    setSlotForm({
      id: null,
      classroom_id: selectedClass || (classrooms[0]?.id ? String(classrooms[0].id) : ''),
      subject_id: subjects[0]?.id ? String(subjects[0].id) : '',
      teacher_id: teachers[0]?.id ? String(teachers[0].id) : '',
      day_of_week: day || 'Monday',
      period_no: pNo || 1,
      start_time: timings.start,
      end_time: timings.end,
      room_no: '',
    });
    setModalOpen(true);
  };

  const openEditSlot = (slot) => {
    setClashError(null);
    setSlotForm({
      id: slot.id,
      classroom_id: String(slot.classroom_id),
      subject_id: String(slot.subject_id),
      teacher_id: String(slot.teacher_id),
      day_of_week: slot.day_of_week,
      period_no: slot.period_no,
      start_time: slot.start_time,
      end_time: slot.end_time,
      room_no: slot.room_no || '',
    });
    setModalOpen(true);
  };

  const handleSaveSlot = async (e) => {
    e.preventDefault();
    setClashError(null);
    try {
      await api('/api/timetable/slot', {
        method: 'POST',
        body: slotForm,
      });
      toast.success('Period slot saved');
      setModalOpen(false);
      loadSlots();
    } catch (err) {
      if (err.status === 409) {
        setClashError(err.message || 'Teacher Clash Detected!');
      } else {
        toast.error(err.message || 'Failed to save slot');
      }
    }
  };

  const handleDeleteSlot = async (id) => {
    if (!window.confirm('Delete this scheduled period?')) return;
    try {
      await api(`/api/timetable/slot/${id}`, { method: 'DELETE' });
      toast.success('Period removed');
      loadSlots();
    } catch (err) {
      toast.error(err.message || 'Failed to delete');
    }
  };

  const getSlot = (day, pNo) => {
    return slots.find((s) => s.day_of_week === day && Number(s.period_no) === pNo);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
            <span className="w-9 h-9 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 grid place-items-center">
              <IconClock className="w-5 h-5" />
            </span>
            Period Timetable & Clash Scheduler
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Weekly period grid with real-time teacher and room clash prevention
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={() => window.print()} variant="secondary">
            Print Timetable
          </Button>
          <Button onClick={() => openAddSlot('Monday', 1)} className="bg-blue-600 hover:bg-blue-700 text-white">
            + Schedule Period
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            Filter by Classroom:
          </label>
          <Select
            value={selectedClass}
            onChange={(e) => {
              setSelectedClass(e.target.value);
              setSelectedTeacher('');
            }}
          >
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} - Sec {c.section} ({c.grade_level})
              </option>
            ))}
          </Select>
        </div>

        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            OR Filter by Teacher Schedule:
          </label>
          <Select
            value={selectedTeacher}
            onChange={(e) => {
              setSelectedTeacher(e.target.value);
              setSelectedClass('');
            }}
          >
            <option value="">-- All Classrooms View --</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.role})
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Timetable Grid */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700">
              <th className="p-3 font-semibold text-gray-700 dark:text-gray-300 w-32 border-r border-gray-200 dark:border-neutral-700">
                Day / Period
              </th>
              {PERIODS.map((p) => (
                <th
                  key={p}
                  className="p-3 font-semibold text-gray-700 dark:text-gray-300 min-w-[130px] text-center border-r border-gray-200 dark:border-neutral-700 last:border-r-0"
                >
                  <div>Period {p}</div>
                  <div className="text-[11px] font-normal text-gray-400">
                    {PERIOD_DEFAULTS[p]?.start} - {PERIOD_DEFAULTS[p]?.end}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-neutral-700">
            {DAYS.map((day) => (
              <tr key={day} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/50">
                <td className="p-3 font-bold text-gray-900 dark:text-gray-100 bg-gray-50/50 dark:bg-neutral-900/50 border-r border-gray-200 dark:border-neutral-700">
                  {day}
                </td>
                {PERIODS.map((p) => {
                  const slot = getSlot(day, p);
                  const colorClass = slot ? SUBJECT_COLORS[slot.subject_id % SUBJECT_COLORS.length] : '';
                  return (
                    <td
                      key={p}
                      className="p-2 border-r border-gray-200 dark:border-neutral-700 last:border-r-0 align-top h-24"
                    >
                      {slot ? (
                        <div
                          onClick={() => openEditSlot(slot)}
                          className={cx(
                            'h-full p-2.5 rounded-lg border flex flex-col justify-between cursor-pointer hover:shadow-md transition text-xs relative group',
                            colorClass
                          )}
                        >
                          <div>
                            <div className="font-bold text-sm tracking-tight truncate">
                              {slot.subject_name}
                            </div>
                            <div className="text-[11px] opacity-90 truncate mt-0.5">
                              {slot.teacher_name}
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[10px] opacity-75 mt-1 pt-1 border-t border-current/20">
                            <span>{slot.class_name} ({slot.class_section})</span>
                            {slot.room_no && <span>R:{slot.room_no}</span>}
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => openAddSlot(day, p)}
                          className="w-full h-full rounded-lg border border-dashed border-gray-200 dark:border-neutral-700 flex items-center justify-center text-gray-300 dark:text-neutral-600 hover:text-blue-500 hover:border-blue-300 transition text-xs font-semibold"
                        >
                          + Add
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Slot Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={slotForm.id ? 'Edit Period Slot' : 'Assign Period Slot'}
      >
        <form onSubmit={handleSaveSlot} className="space-y-4">
          {/* Clash Alert Banner */}
          {clashError && (
            <div className="p-3.5 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg flex items-start gap-3 text-red-700 dark:text-red-300 text-sm">
              <IconAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <strong>Clash Detected!</strong>
                <p className="mt-0.5 text-xs">{clashError}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Classroom *">
              <Select
                required
                value={slotForm.classroom_id}
                onChange={(e) => setSlotForm({ ...slotForm, classroom_id: e.target.value })}
              >
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - Sec {c.section}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Subject *">
              <Select
                required
                value={slotForm.subject_id}
                onChange={(e) => setSlotForm({ ...slotForm, subject_id: e.target.value })}
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Subject Teacher *">
              <Select
                required
                value={slotForm.teacher_id}
                onChange={(e) => setSlotForm({ ...slotForm, teacher_id: e.target.value })}
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.role})
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Room No (Optional)">
              <Input
                value={slotForm.room_no}
                onChange={(e) => setSlotForm({ ...slotForm, room_no: e.target.value })}
                placeholder="e.g. Lab 2"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Day of Week *">
              <Select
                value={slotForm.day_of_week}
                onChange={(e) => setSlotForm({ ...slotForm, day_of_week: e.target.value })}
              >
                {DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Period Number *">
              <Select
                value={slotForm.period_no}
                onChange={(e) => {
                  const p = Number(e.target.value);
                  const def = PERIOD_DEFAULTS[p] || { start: '08:00', end: '08:45' };
                  setSlotForm({ ...slotForm, period_no: p, start_time: def.start, end_time: def.end });
                }}
              >
                {PERIODS.map((p) => (
                  <option key={p} value={p}>
                    Period {p}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Start Time">
              <Input
                type="time"
                value={slotForm.start_time}
                onChange={(e) => setSlotForm({ ...slotForm, start_time: e.target.value })}
              />
            </Field>
            <Field label="End Time">
              <Input
                type="time"
                value={slotForm.end_time}
                onChange={(e) => setSlotForm({ ...slotForm, end_time: e.target.value })}
              />
            </Field>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-gray-200 dark:border-neutral-700">
            {slotForm.id ? (
              <button
                type="button"
                onClick={() => handleDeleteSlot(slotForm.id)}
                className="text-xs text-red-500 hover:text-red-700 font-semibold"
              >
                Remove Period
              </button>
            ) : (
              <div />
            )}
            <div className="flex gap-2">
              <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white">
                Save Period Slot
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
