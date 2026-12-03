import { useEffect, useState } from 'react';
import { api } from '../api';
import { useToast } from '../toast';
import { Button, Field, Input, Select, Modal } from '../components/ui';
import { IconQuran, IconUser, IconCheck } from '../components/icons';

export default function HifzDiary() {
  const toast = useToast();
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    sabaq: '',
    sabqi: '',
    manzil: '',
    tajweed_rating: 5,
    mistakes_count: 0,
    teacher_remarks: '',
  });

  const loadStudents = async () => {
    try {
      const res = await api('/api/school/students?status=Active');
      const list = res.students || [];
      setStudents(list);
      if (list.length > 0) setSelectedStudent(String(list[0].id));
    } catch (err) {
      toast.error(err.message || 'Failed to load students');
    }
  };

  const loadHistory = async () => {
    if (!selectedStudent) return;
    try {
      setLoading(true);
      const res = await api(`/api/school/hifz/${selectedStudent}`);
      setHistory(res.records || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load Hifz history');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudents();
  }, []);

  useEffect(() => {
    loadHistory();
  }, [selectedStudent]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/school/hifz', {
        method: 'POST',
        body: {
          student_id: selectedStudent,
          ...form,
        },
      });
      toast.success('Hifz sabaq recorded successfully');
      setForm({
        date: new Date().toISOString().slice(0, 10),
        sabaq: '',
        sabqi: '',
        manzil: '',
        tajweed_rating: 5,
        mistakes_count: 0,
        teacher_remarks: '',
      });
      loadHistory();
    } catch (err) {
      toast.error(err.message || 'Failed to record entry');
    }
  };

  const currentStudent = students.find((s) => String(s.id) === String(selectedStudent));

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
          <span className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center">
            <IconQuran className="w-5 h-5" />
          </span>
          Madrasa Quran Hifz & Nazra Daily Diary (روزنامچہ حفظ القرآن)
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Daily record of Sabaq (سبق), Sabqi (سبقی / دہرائی), Manzil (منزل), and Tajweed accuracy
        </p>
      </div>

      {/* Main Grid: Entry Form + History Log */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Daily Entry Card */}
        <div className="bg-white dark:bg-neutral-800 p-5 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-gray-900 dark:text-white border-b pb-2 border-gray-100 dark:border-neutral-700">
            Daily Sabaq Entry (سبق و منزل اندراج)
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Select Student (طالبعلم) *">
              <Select
                value={selectedStudent}
                onChange={(e) => setSelectedStudent(e.target.value)}
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.admission_no}) - {s.class_name || 'Hifz'}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Date (تاریخ) *">
              <Input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
            </Field>

            <Field label="Sabaq - Today's Lesson (آج کا سبق) *">
              <Input
                required
                value={form.sabaq}
                onChange={(e) => setForm({ ...form, sabaq: e.target.value })}
                placeholder="e.g. Para 16, Surah Maryam Ayah 1-25"
              />
            </Field>

            <Field label="Sabqi - Yesterday Revision (سبقی / گزشتہ سبق)">
              <Input
                value={form.sabqi}
                onChange={(e) => setForm({ ...form, sabqi: e.target.value })}
                placeholder="e.g. Para 15 Complete"
              />
            </Field>

            <Field label="Manzil - Weekly Revision (منزل / دور)">
              <Input
                value={form.manzil}
                onChange={(e) => setForm({ ...form, manzil: e.target.value })}
                placeholder="e.g. Para 1 to 4"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Tajweed (1-5 Stars)">
                <Select
                  value={form.tajweed_rating}
                  onChange={(e) => setForm({ ...form, tajweed_rating: Number(e.target.value) })}
                >
                  <option value="5">★★★★★ (Excellent / بہترین)</option>
                  <option value="4">★★★★☆ (Very Good / عمدہ)</option>
                  <option value="3">★★★☆☆ (Good / مناسب)</option>
                  <option value="2">★★☆☆☆ (Needs Work / کمزور)</option>
                  <option value="1">★☆☆☆☆ (Repeat / دہرائی لازم)</option>
                </Select>
              </Field>

              <Field label="Mistakes Count">
                <Input
                  type="number"
                  min="0"
                  value={form.mistakes_count}
                  onChange={(e) => setForm({ ...form, mistakes_count: Number(e.target.value) })}
                />
              </Field>
            </div>

            <Field label="Teacher Remarks (استاد کے تاثرات)">
              <Input
                value={form.teacher_remarks}
                onChange={(e) => setForm({ ...form, teacher_remarks: e.target.value })}
                placeholder="ماشاءاللہ بہترین یاد کیا"
              />
            </Field>

            <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white">
              Save Daily Record (محفوظ کریں)
            </Button>
          </form>
        </div>

        {/* Right: History Timeline */}
        <div className="lg:col-span-2 bg-white dark:bg-neutral-800 p-5 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b pb-2 border-gray-100 dark:border-neutral-700">
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                Progress Timeline (سابقہ ریکارڈ)
              </h2>
              {currentStudent && (
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  Student: <strong>{currentStudent.full_name}</strong> ({currentStudent.admission_no})
                </span>
              )}
            </div>
            <span className="text-xs px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-bold">
              {history.length} Entries Recorded
            </span>
          </div>

          {loading ? (
            <div className="text-center py-12 text-gray-400">Loading progress diary...</div>
          ) : history.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              No Hifz entries found for this student. Fill the form to add one.
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="p-4 rounded-xl border border-gray-200 dark:border-neutral-700 bg-gray-50/60 dark:bg-neutral-850 space-y-2 hover:border-emerald-300 transition"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-gray-500 dark:text-gray-400">
                      {h.date}
                    </span>
                    <span className="text-amber-500 text-xs font-bold tracking-wider">
                      {'★'.repeat(h.tajweed_rating || 5)}{'☆'.repeat(5 - (h.tajweed_rating || 5))}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-lg">
                      <span className="text-emerald-700 dark:text-emerald-400 block font-semibold">Sabaq (سبق):</span>
                      <strong className="text-gray-900 dark:text-white">{h.sabaq}</strong>
                    </div>
                    <div className="bg-blue-50 dark:bg-blue-950/40 p-2 rounded-lg">
                      <span className="text-blue-700 dark:text-blue-400 block font-semibold">Sabqi (سبقی):</span>
                      <span className="text-gray-900 dark:text-white">{h.sabqi || 'N/A'}</span>
                    </div>
                    <div className="bg-purple-50 dark:bg-purple-950/40 p-2 rounded-lg">
                      <span className="text-purple-700 dark:text-purple-400 block font-semibold">Manzil (منزل):</span>
                      <span className="text-gray-900 dark:text-white">{h.manzil || 'N/A'}</span>
                    </div>
                  </div>

                  {h.teacher_remarks && (
                    <p className="text-xs italic text-gray-600 dark:text-gray-300 pt-1 border-t border-gray-200/50 dark:border-neutral-700">
                      Remark: {h.teacher_remarks}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
