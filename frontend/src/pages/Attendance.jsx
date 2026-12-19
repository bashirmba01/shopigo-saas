import { useEffect, useState, useRef } from 'react';
import { api, assetUrl } from '../api';
import { useToast } from '../toast';
import { Button, Select, Input, Modal, cx } from '../components/ui';
import { IconClipboard, IconSchool, IconCheck } from '../components/icons';

const PERIODS = [
  { id: 0, label: 'Full Day (Daily Morning)' },
  { id: 1, label: 'Period 1' },
  { id: 2, label: 'Period 2' },
  { id: 3, label: 'Period 3' },
  { id: 4, label: 'Period 4' },
  { id: 5, label: 'Period 5' },
  { id: 6, label: 'Period 6' },
  { id: 7, label: 'Period 7' },
  { id: 8, label: 'Period 8' },
];

function playSuccessBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1760, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    /* ignore audio block */
  }
}

function playErrorBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  } catch {
    /* ignore audio block */
  }
}

export default function Attendance() {
  const toast = useToast();
  const [classrooms, setClassrooms] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedPeriod, setSelectedPeriod] = useState(0);

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // WhatsApp Absent Alerts state
  const [alertsModalOpen, setAlertsModalOpen] = useState(false);
  const [alertsData, setAlertsData] = useState(null);
  const [loadingAlerts, setLoadingAlerts] = useState(false);

  // Gate Scanner state
  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [gateBarcode, setGateBarcode] = useState('');
  const [gateScanning, setGateScanning] = useState(false);
  const [lastScannedStudent, setLastScannedStudent] = useState(null);
  const [gateError, setGateError] = useState(null);
  const [recentGateScans, setRecentGateScans] = useState([]);
  const barcodeInputRef = useRef(null);

  const openAlertsModal = async () => {
    try {
      setLoadingAlerts(true);
      setAlertsModalOpen(true);
      const res = await api(
        `/api/school/attendance/absent-alerts?classroom_id=${selectedClass || ''}&date=${selectedDate}`
      );
      setAlertsData(res);
    } catch (err) {
      toast.error(err.message || 'Failed to fetch absent alerts');
    } finally {
      setLoadingAlerts(false);
    }
  };

  const loadClassrooms = async () => {
    try {
      const res = await api('/api/school/classrooms');
      const list = res.classrooms || [];
      setClassrooms(list);
      if (list.length > 0 && !selectedClass) {
        setSelectedClass(String(list[0].id));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load classrooms');
    }
  };

  const loadAttendance = async () => {
    if (!selectedClass) return;
    try {
      setLoading(true);
      const res = await api(
        `/api/school/attendance?classroom_id=${selectedClass}&date=${selectedDate}&period_no=${selectedPeriod}`
      );
      setRecords(res.records || []);
    } catch (err) {
      toast.error(err.message || 'Failed to load attendance');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClassrooms();
  }, []);

  useEffect(() => {
    loadAttendance();
  }, [selectedClass, selectedDate, selectedPeriod]);

  // Keep barcode input focused whenever scanner modal is open
  useEffect(() => {
    if (gateModalOpen) {
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 150);
    }
  }, [gateModalOpen]);

  const setStatus = (studentId, status) => {
    setRecords((prev) =>
      prev.map((r) => (r.student_id === studentId ? { ...r, status } : r))
    );
  };

  const markAll = (status) => {
    setRecords((prev) => prev.map((r) => ({ ...r, status })));
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      await api('/api/school/attendance', {
        method: 'POST',
        body: {
          classroom_id: selectedClass,
          date: selectedDate,
          period_no: selectedPeriod,
          records: records.map((r) => ({
            student_id: r.student_id,
            status: r.status,
            remarks: r.remarks || null,
          })),
        },
      });
      toast.success('Attendance saved successfully');
      loadAttendance();
    } catch (err) {
      toast.error(err.message || 'Failed to save attendance');
    } finally {
      setSaving(false);
    }
  };

  const exportAttendanceCSV = () => {
    if (records.length === 0) {
      toast.error('No attendance records to export');
      return;
    }
    const cls = classrooms.find((c) => String(c.id) === String(selectedClass));
    const clsName = cls ? `${cls.name} (${cls.section})` : 'Classroom';
    const periodName = PERIODS.find((p) => p.id === selectedPeriod)?.label || 'Full Day';
    const headers = ['Date', 'Classroom', 'Period', 'Roll No', 'Admission No', 'Student Name', 'Father Name', 'Status', 'Guardian Phone', 'Remarks'];
    const rows = records.map((r) => [
      `"${selectedDate}"`,
      `"${clsName}"`,
      `"${periodName}"`,
      `"${(r.roll_no || '').replace(/"/g, '""')}"`,
      `"${(r.admission_no || '').replace(/"/g, '""')}"`,
      `"${(r.full_name || '').replace(/"/g, '""')}"`,
      `"${(r.father_name || '').replace(/"/g, '""')}"`,
      `"${r.status || 'Unmarked'}"`,
      `"${(r.guardian_phone || '').replace(/"/g, '""')}"`,
      `"${(r.remarks || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `attendance-${clsName.replace(/[\s()]/g, '_')}-${selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Attendance CSV exported successfully');
  };

  // Gate Scanner Execution
  const handleGateScan = async (e) => {
    if (e) e.preventDefault();
    const code = gateBarcode.trim();
    if (!code) return;

    try {
      setGateScanning(true);
      setGateError(null);
      const res = await api('/api/school/attendance/gate-scan', {
        method: 'POST',
        body: {
          barcode: code,
          date: selectedDate,
          period_no: selectedPeriod,
        },
      });

      playSuccessBeep();
      const std = res.student;
      setLastScannedStudent(std);
      setRecentGateScans((prev) => [
        {
          ...std,
          scanTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        },
        ...prev.slice(0, 19),
      ]);
      setGateBarcode('');

      // If current selected classroom matches, update local list
      if (String(std.classroom_id) === String(selectedClass)) {
        setRecords((prev) =>
          prev.map((r) => (r.student_id === std.id ? { ...r, status: 'Present' } : r))
        );
      }
    } catch (err) {
      playErrorBeep();
      setGateError(err.message || `No active student matched for: "${code}"`);
    } finally {
      setGateScanning(false);
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 50);
    }
  };

  const presentCount = records.filter((r) => r.status === 'Present').length;
  const absentCount = records.filter((r) => r.status === 'Absent').length;
  const lateCount = records.filter((r) => r.status === 'Late').length;
  const leaveCount = records.filter((r) => r.status === 'Leave').length;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
            <span className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center">
              <IconClipboard className="w-5 h-5" />
            </span>
            Daily & Period-wise Attendance
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Instant Gate Barcode/RFID scanner mode, register sheets, and WhatsApp absent alerts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            onClick={() => {
              setGateModalOpen(true);
              setGateError(null);
              setGateBarcode('');
            }}
            className="bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 text-xs sm:text-sm shadow-md"
          >
            <span>⚡</span>
            <span>گیٹ بارکوڈ اسکینر (Gate Scanner)</span>
          </Button>

          <Button
            type="button"
            onClick={openAlertsModal}
            className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 text-xs sm:text-sm shadow-md"
          >
            <span>📢</span>
            <span>غیر حاضر الرٹس (WhatsApp)</span>
            {absentCount > 0 && (
              <span className="bg-red-500 text-white text-xs px-2 py-0.5 rounded-full font-bold animate-pulse">
                {absentCount}
              </span>
            )}
          </Button>

          <Button
            type="button"
            variant="secondary"
            onClick={exportAttendanceCSV}
            className="flex items-center gap-1.5 text-xs sm:text-sm shadow-sm"
          >
            <span>📥</span>
            <span>ایکسپورٹ حاضری (CSV)</span>
          </Button>

          <Button
            onClick={handleSave}
            disabled={saving || loading || records.length === 0}
            className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm"
          >
            {saving ? 'Saving...' : 'Save Attendance'}
          </Button>
        </div>
      </div>

      {/* Control Bar */}
      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            Classroom:
          </label>
          <Select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)}>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} - Sec {c.section} ({c.grade_level})
              </option>
            ))}
          </Select>
        </div>

        <div className="w-44">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            Date:
          </label>
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          />
        </div>

        <div className="w-56">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            Period:
          </label>
          <Select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(Number(e.target.value))}
          >
            {PERIODS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex items-center gap-2 self-end">
          <button
            type="button"
            onClick={() => markAll('Present')}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition"
          >
            All Present
          </button>
          <button
            type="button"
            onClick={() => markAll('Absent')}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800 hover:bg-red-100 transition"
          >
            All Absent
          </button>
        </div>
      </div>

      {/* Summary KPI Pills */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 rounded-xl flex items-center justify-between">
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Present</span>
          <span className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{presentCount}</span>
        </div>
        <button
          type="button"
          onClick={openAlertsModal}
          className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 p-3 rounded-xl flex items-center justify-between text-start hover:ring-2 hover:ring-red-400 transition cursor-pointer"
          title="Click to view & send WhatsApp alerts"
        >
          <div>
            <span className="text-xs font-semibold text-red-800 dark:text-red-300 block">Absent</span>
            <span className="text-[10px] text-red-600 dark:text-red-400 flex items-center gap-1 font-medium">
              <span>Send WhatsApp</span>
              <span>💬</span>
            </span>
          </div>
          <span className="text-lg font-bold text-red-700 dark:text-red-400">{absentCount}</span>
        </button>

        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 rounded-xl flex items-center justify-between">
          <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">Late</span>
          <span className="text-lg font-bold text-amber-700 dark:text-amber-400">{lateCount}</span>
        </div>
        <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-3 rounded-xl flex items-center justify-between">
          <span className="text-xs font-semibold text-blue-800 dark:text-blue-300">Leave</span>
          <span className="text-lg font-bold text-blue-700 dark:text-blue-400">{leaveCount}</span>
        </div>
      </div>

      {/* Attendance Register List */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm overflow-hidden">
        {loading ? (
          <div className="text-center py-12 text-gray-400">Loading student attendance...</div>
        ) : records.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            No active students enrolled in this classroom.
          </div>
        ) : (
          <div className="table-scroll">
          <table className="w-full min-w-[640px] text-left text-sm table-sticky-first">
            <thead className="bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700 text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase">
              <tr>
                <th className="p-3.5 w-16">Roll</th>
                <th className="p-3.5">Student Name</th>
                <th className="p-3.5">Father Name</th>
                <th className="p-3.5 text-center w-80">Attendance Status</th>
                <th className="p-3.5 text-right">Parent WhatsApp Alert</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-neutral-700">
              {records.map((r) => {
                const isAbsent = r.status === 'Absent';
                const whatsappMsg = encodeURIComponent(
                  `محترم والد صاحب! آپ کا بچہ ${r.full_name} آج تاریخ ${selectedDate} اسکول سے غیر حاضر (Absent) ہے۔ براہ کرم وجہ سے مطلع فرمائیں۔`
                );
                return (
                  <tr
                    key={r.student_id}
                    className={cx(
                      'transition',
                      isAbsent
                        ? 'bg-red-50/40 dark:bg-red-950/20'
                        : 'hover:bg-gray-50 dark:hover:bg-neutral-750'
                    )}
                  >
                    <td className="p-3.5 font-mono font-bold text-gray-700 dark:text-gray-300">
                      {r.roll_no || '-'}
                    </td>
                    <td className="p-3.5 font-semibold text-gray-900 dark:text-white">
                      {r.full_name}
                      <span className="text-xs text-gray-400 font-mono ml-2">({r.admission_no})</span>
                    </td>
                    <td className="p-3.5 text-gray-600 dark:text-gray-300">{r.father_name}</td>
                    <td className="p-3.5">
                      <div className="flex items-center justify-center gap-1">
                        {['Present', 'Absent', 'Late', 'Leave'].map((st) => {
                          const active = r.status === st;
                          const styles = {
                            Present: active
                              ? 'bg-emerald-600 text-white font-bold shadow-sm'
                              : 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100',
                            Absent: active
                              ? 'bg-red-600 text-white font-bold shadow-sm'
                              : 'text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 hover:bg-red-100',
                            Late: active
                              ? 'bg-amber-600 text-white font-bold shadow-sm'
                              : 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100',
                            Leave: active
                              ? 'bg-blue-600 text-white font-bold shadow-sm'
                              : 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 hover:bg-blue-100',
                          };
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStatus(r.student_id, st)}
                              className={cx(
                                'px-3 py-1.5 rounded-lg text-xs font-semibold transition',
                                styles[st]
                              )}
                            >
                              {st}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="p-3.5 text-right">
                      {isAbsent && r.guardian_phone && (
                        <a
                          href={`https://wa.me/${r.guardian_phone.replace(/[^0-9]/g, '')}?text=${whatsappMsg}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition"
                        >
                          Send WhatsApp
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* 1. GATE BARCODE / RFID FAST SCANNER MODAL                    */}
      {/* ============================================================ */}
      <Modal
        open={gateModalOpen}
        onClose={() => setGateModalOpen(false)}
        title="⚡ گیٹ بارکوڈ و آر ایف آئی ڈی اسکینر (Gate Barcode / RFID Attendance)"
        wide
      >
        <div className="space-y-5">
          {/* Top Instructions & Barcode Input Field */}
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-300 dark:border-amber-700/60 shadow-inner">
            <form onSubmit={handleGateScan} className="flex flex-col sm:flex-row items-center gap-3">
              <div className="relative flex-1 w-full">
                <input
                  ref={barcodeInputRef}
                  type="text"
                  value={gateBarcode}
                  onChange={(e) => setGateBarcode(e.target.value)}
                  placeholder="Scan Student ID Card, Barcode or Enter Admission / Roll No..."
                  className="w-full text-base sm:text-lg font-mono font-bold px-4 py-3 rounded-xl border-2 border-amber-500 focus:outline-none focus:ring-4 focus:ring-amber-400/40 bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
                  autoFocus
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-amber-700 dark:text-amber-400 font-bold bg-amber-100 dark:bg-neutral-800 px-2 py-1 rounded">
                  Press Enter ↵
                </span>
              </div>
              <Button
                type="submit"
                disabled={gateScanning || !gateBarcode.trim()}
                className="bg-amber-600 hover:bg-amber-700 text-white px-6 py-3 text-base font-bold shadow-md shrink-0 w-full sm:w-auto"
              >
                {gateScanning ? 'اسکین ہو رہا ہے...' : 'اسکین کریں (Check-In)'}
              </Button>
            </form>

            <div className="flex items-center justify-between text-[11px] text-amber-800 dark:text-amber-300 font-medium mt-2 px-1">
              <span>💡 اسکینر گن سے کارڈ اسکین کریں، حاضری خودکار درج ہو کر بیپ بجے گی۔</span>
              <span>تاریخ: {selectedDate} • پیریڈ: {PERIODS.find((p) => p.id === selectedPeriod)?.label}</span>
            </div>
          </div>

          {/* Flash Error Banner */}
          {gateError && (
            <div className="p-3.5 rounded-xl bg-red-100 border border-red-300 text-red-800 text-sm font-bold flex items-center justify-between animate-shake">
              <div className="flex items-center gap-2">
                <span className="text-xl">⚠️</span>
                <span>{gateError}</span>
              </div>
              <button
                type="button"
                onClick={() => setGateError(null)}
                className="text-xs text-red-700 hover:underline font-bold"
              >
                بند کریں
              </button>
            </div>
          )}

          {/* Student Welcome Flash Card (Last Scanned) */}
          {lastScannedStudent && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-500 shadow-md flex flex-col sm:flex-row items-center gap-4 transition-all">
              {lastScannedStudent.photo_url ? (
                <img
                  src={assetUrl(lastScannedStudent.photo_url)}
                  alt={lastScannedStudent.full_name}
                  className="w-20 h-24 rounded-xl object-cover border-2 border-emerald-400 shadow-sm shrink-0 bg-white"
                />
              ) : (
                <div className="w-20 h-24 rounded-xl bg-emerald-200 dark:bg-emerald-900 text-emerald-900 dark:text-emerald-100 font-black text-2xl flex items-center justify-center shrink-0 border-2 border-emerald-400">
                  {lastScannedStudent.full_name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <h3 className="text-lg sm:text-xl font-black text-emerald-950 dark:text-white">
                    {lastScannedStudent.full_name}
                  </h3>
                  {lastScannedStudent.full_name_ur && (
                    <span className="text-sm font-urdu font-bold text-emerald-800 dark:text-emerald-300">
                      ({lastScannedStudent.full_name_ur})
                    </span>
                  )}
                  <span className="bg-emerald-600 text-white text-xs px-2.5 py-0.5 rounded-full font-bold shadow-sm">
                    ✓ حاضری لگ گئی (PRESENT)
                  </span>
                </div>
                <div className="text-xs text-gray-600 dark:text-gray-300 mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-4">
                  <span>ولدیت: <strong>{lastScannedStudent.father_name}</strong></span>
                  <span>کلاس: <strong className="text-indigo-600 dark:text-indigo-400">{lastScannedStudent.class_name} ({lastScannedStudent.class_section})</strong></span>
                  <span>رول نمبر: <strong className="font-mono">{lastScannedStudent.roll_no || '-'}</strong></span>
                  <span>داخلہ نمبر: <strong className="font-mono">{lastScannedStudent.admission_no}</strong></span>
                </div>
              </div>
            </div>
          )}

          {/* Recent Gate Scans Stream */}
          <div className="border border-gray-200 dark:border-neutral-700 rounded-xl overflow-hidden bg-white dark:bg-neutral-850">
            <div className="p-3 bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700 flex items-center justify-between text-xs font-bold text-gray-700 dark:text-gray-300">
              <span>آج کی تازہ ترین گیٹ انٹریز (Recent Scans: {recentGateScans.length})</span>
              <span className="text-[10px] text-gray-400">خودکار لائیو ریفریش</span>
            </div>

            {recentGateScans.length === 0 ? (
              <div className="text-center py-10 text-xs text-gray-400">
                ابھی تک کوئی کارڈ اسکین نہیں کیا گیا۔ اسکینر گن سے کارڈ اسکین کرنا شروع کریں۔
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto divide-y divide-gray-100 dark:divide-neutral-800">
                {recentGateScans.map((s, idx) => (
                  <div key={`${s.id}-${idx}`} className="p-2.5 flex items-center justify-between text-xs hover:bg-gray-50 dark:hover:bg-neutral-800 transition">
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-gray-400 text-[10px] w-16">{s.scanTime}</span>
                      <strong className="text-gray-900 dark:text-white">{s.full_name}</strong>
                      <span className="text-gray-500 text-[11px]">({s.class_name} - {s.class_section})</span>
                      <span className="font-mono text-gray-400 text-[10px]">Adm: {s.admission_no}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      Present
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2 border-t border-gray-200 dark:border-neutral-700">
            <Button variant="secondary" onClick={() => setGateModalOpen(false)}>
              گیٹ موڈ بند کریں (Close)
            </Button>
          </div>
        </div>
      </Modal>

      {/* ============================================================ */}
      {/* 2. ABSENT WHATSAPP ALERTS MODAL                              */}
      {/* ============================================================ */}
      <Modal
        open={alertsModalOpen}
        onClose={() => setAlertsModalOpen(false)}
        title="📢 غیر حاضر طلبہ کے والدین کو واٹس ایپ الرٹس (Absent WhatsApp Alerts)"
        wide
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
            <div>
              <div className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                {alertsData?.school_name || 'سکول انتظامیہ'} — مؤرخہ: {selectedDate}
              </div>
              <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                ایک کلک سے غیر حاضر طلبہ کے والدین کو خودکار واٹس ایپ پیغام ارسال کریں۔
              </div>
            </div>
            {alertsData?.alerts?.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const numbers = alertsData.alerts
                      .map((a) => a.phone)
                      .filter(Boolean)
                      .join(', ');
                    navigator.clipboard.writeText(numbers);
                    toast.success('تمام غیر حاضر والدین کے نمبرز کاپی ہو گئے!');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-neutral-800 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100 transition shadow-sm"
                >
                  📋 تمام نمبرز کاپی کریں
                </button>
              </div>
            )}
          </div>

          {loadingAlerts ? (
            <div className="text-center py-12 text-gray-400">غیر حاضر طلبہ کی تفصیلات لوڈ ہو رہی ہیں...</div>
          ) : !alertsData || alertsData.alerts?.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <span className="text-4xl">🎉</span>
              <h3 className="text-base font-bold text-gray-800 dark:text-gray-200">ماشاء اللہ! آج تمام طلبہ حاضر ہیں۔</h3>
              <p className="text-xs text-gray-500">منتخب کردہ تاریخ پر کوئی بھی طالب علم غیر حاضر نہیں ہے۔</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[60vh] overflow-y-auto pe-1">
              <div className="text-xs font-semibold text-gray-500 dark:text-gray-400 flex items-center justify-between">
                <span>کل غیر حاضر طلبہ: {alertsData.alerts.length}</span>
                <span>والدین کا واٹس ایپ نمبر</span>
              </div>

              {alertsData.alerts.map((al) => (
                <div
                  key={al.student_id}
                  className="p-3.5 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-850 hover:border-emerald-400 transition space-y-2.5 shadow-sm"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 dark:border-neutral-800 pb-2">
                    <div>
                      <span className="font-bold text-gray-900 dark:text-white text-sm">
                        {al.full_name}
                      </span>
                      <span className="text-xs text-gray-400 font-mono ms-2">
                        (رول نمبر: {al.roll_no || '-'})
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400 block sm:inline sm:ms-3">
                        ولدیت: <span className="font-semibold text-gray-700 dark:text-gray-300">{al.father_name || 'نامعلوم'}</span>
                      </span>
                      {al.class_name && (
                        <span className="text-xs text-emerald-700 dark:text-emerald-400 ms-2 font-medium">
                          • {al.class_name} {al.section ? `(${al.section})` : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-neutral-800 px-2.5 py-1 rounded-lg">
                        📱 {al.guardian_phone || 'کوئی نمبر نہیں'}
                      </span>
                    </div>
                  </div>

                  {/* Message preview box */}
                  <div className="p-2.5 rounded-lg bg-gray-50 dark:bg-neutral-900 text-xs text-gray-700 dark:text-gray-300 font-sans leading-relaxed whitespace-pre-line border border-gray-200/60 dark:border-neutral-800">
                    {al.message}
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(al.message);
                        toast.success(`پیغام برائے ${al.full_name} کاپی ہو گیا!`);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800 transition"
                    >
                      کاپی میسج
                    </button>
                    {al.whatsapp_url ? (
                      <a
                        href={al.whatsapp_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#20ba5a] text-white text-xs font-bold transition shadow-sm"
                      >
                        <span>💬</span>
                        <span>واٹس ایپ بھیجیں</span>
                      </a>
                    ) : (
                      <span className="text-xs text-red-500 font-semibold">
                        نمبر درج نہیں
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
