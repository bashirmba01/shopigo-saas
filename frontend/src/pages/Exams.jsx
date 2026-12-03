import { useEffect, useState, useRef } from 'react';
import { api, settingsApi, assetUrl } from '../api';
import { useToast } from '../toast';
import { Button, Field, Input, Select, Modal, cx } from '../components/ui';
import { IconAward, IconSchool, IconSearch, IconUser } from '../components/icons';

export default function Exams() {
  const toast = useToast();
  const [terms, setTerms] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const [cfg, setCfg] = useState({});

  const [selectedTerm, setSelectedTerm] = useState('');
  const [selectedClass, setSelectedClass] = useState('');

  const [marksGrid, setMarksGrid] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const marksFileInputRef = useRef(null);

  // Term Modal
  const [termModalOpen, setTermModalOpen] = useState(false);
  const [newTermName, setNewTermName] = useState('');

  // DMC / Report Card Modal
  const [dmcModalOpen, setDmcModalOpen] = useState(false);
  const [selectedStudentForDmc, setSelectedStudentForDmc] = useState(null);
  const [dmcData, setDmcData] = useState(null);

  const loadInitial = async () => {
    try {
      setLoading(true);
      const [termRes, clsRes, subRes, cfgRes] = await Promise.all([
        api('/api/school/exam-terms'),
        api('/api/school/classrooms'),
        api('/api/school/subjects'),
        settingsApi.get().catch(() => ({})),
      ]);
      const tList = termRes.terms || [];
      const cList = clsRes.classrooms || [];
      setTerms(tList);
      setClassrooms(cList);
      setSubjects(subRes.subjects || []);
      setCfg(cfgRes || {});

      if (tList.length > 0) setSelectedTerm(String(tList[0].id));
      if (cList.length > 0) setSelectedClass(String(cList[0].id));
    } catch (err) {
      toast.error(err.message || 'Failed to load exam data');
    } finally {
      setLoading(false);
    }
  };

  const loadMarksSheet = async () => {
    if (!selectedTerm || !selectedClass) return;
    try {
      setLoading(true);
      const [stdRes, marksRes] = await Promise.all([
        api(`/api/school/students?classroom_id=${selectedClass}&status=Active`),
        api(`/api/school/exam-marks?exam_term_id=${selectedTerm}&classroom_id=${selectedClass}`),
      ]);
      const stdList = stdRes.students || [];
      const existingMarks = marksRes.marks || [];
      setStudents(stdList);

      // Initialize grid with existing or blank marks
      const grid = stdList.map((std) => {
        const studentMarks = {};
        subjects.forEach((sub) => {
          const match = existingMarks.find(
            (m) => m.student_id === std.id && m.subject_id === sub.id
          );
          studentMarks[sub.id] = {
            theory: match ? match.theory_marks : '',
            practical: match ? match.practical_marks : '',
            total_max: match ? match.total_max : sub.total_marks,
          };
        });
        return {
          student: std,
          marks: studentMarks,
        };
      });
      setMarksGrid(grid);
    } catch (err) {
      toast.error(err.message || 'Failed to load marks sheet');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitial();
  }, []);

  useEffect(() => {
    loadMarksSheet();
  }, [selectedTerm, selectedClass]);

  const updateMark = (studentId, subjectId, field, val) => {
    setMarksGrid((prev) =>
      prev.map((row) => {
        if (row.student.id !== studentId) return row;
        return {
          ...row,
          marks: {
            ...row.marks,
            [subjectId]: {
              ...row.marks[subjectId],
              [field]: val,
            },
          },
        };
      })
    );
  };

  const handleSaveMarks = async () => {
    try {
      setSaving(true);
      const recordsToSave = [];
      marksGrid.forEach((row) => {
        subjects.forEach((sub) => {
          const item = row.marks[sub.id];
          if (item && (item.theory !== '' || item.practical !== '')) {
            recordsToSave.push({
              student_id: row.student.id,
              subject_id: sub.id,
              theory_marks: Number(item.theory) || 0,
              practical_marks: Number(item.practical) || 0,
              total_max: Number(item.total_max) || sub.total_marks || 100,
            });
          }
        });
      });

      await api('/api/school/exam-marks', {
        method: 'POST',
        body: {
          exam_term_id: selectedTerm,
          classroom_id: selectedClass,
          records: recordsToSave,
        },
      });
      toast.success('Marks saved and grades computed successfully');
      loadMarksSheet();
    } catch (err) {
      toast.error(err.message || 'Failed to save marks');
    } finally {
      setSaving(false);
    }
  };

  const exportMarksCSV = () => {
    if (marksGrid.length === 0) {
      toast.error('No students in this class to export');
      return;
    }
    const cls = classrooms.find((c) => String(c.id) === String(selectedClass));
    const term = terms.find((t) => String(t.id) === String(selectedTerm));
    const clsName = cls ? `${cls.name}-${cls.section}` : 'Class';
    const termName = term ? term.name : 'Term';

    const headers = ['Roll No', 'Admission No', 'Student Name'];
    subjects.forEach((s) => {
      headers.push(`${s.name} (Theory)`);
      headers.push(`${s.name} (Practical)`);
    });
    headers.push('Total Obtained', 'Max Total', 'Percentage');

    const rows = marksGrid.map((row) => {
      const r = [
        `"${row.student.roll_no || ''}"`,
        `"${row.student.admission_no || ''}"`,
        `"${row.student.full_name || ''}"`,
      ];
      let rowObt = 0;
      let rowMax = 0;
      subjects.forEach((s) => {
        const item = row.marks[s.id] || { theory: '', practical: '', total_max: 100 };
        const th = item.theory !== '' ? Number(item.theory) : '';
        const pr = item.practical !== '' ? Number(item.practical) : '';
        r.push(th !== '' ? th : 0);
        r.push(pr !== '' ? pr : 0);
        rowObt += (Number(th) || 0) + (Number(pr) || 0);
        rowMax += Number(item.total_max) || s.total_marks || 100;
      });
      const pct = rowMax > 0 ? Math.round((rowObt / rowMax) * 100) : 0;
      r.push(rowObt, rowMax, `"${pct}%"`);
      return r.join(',');
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `marks-sheet-${clsName}-${termName}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Marks sheet CSV exported successfully');
  };

  const handleImportMarksCSV = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result;
        if (!text) return;
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) {
          toast.error('CSV file has no data rows');
          return;
        }

        const parseCsvLine = (line) => {
          const res = [];
          let cur = '';
          let inQuotes = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
              if (inQuotes && line[i + 1] === '"') {
                cur += '"';
                i++;
              } else {
                inQuotes = !inQuotes;
              }
            } else if (ch === ',' && !inQuotes) {
              res.push(cur.trim());
              cur = '';
            } else {
              cur += ch;
            }
          }
          res.push(cur.trim());
          return res;
        };

        const headers = parseCsvLine(lines[0]);
        const subColIndices = {};
        subjects.forEach((s) => {
          const sNameLower = s.name.trim().toLowerCase();
          headers.forEach((h, idx) => {
            const hLower = h.toLowerCase();
            if (hLower.includes(sNameLower)) {
              if (hLower.includes('prac')) {
                subColIndices[`${s.id}_pr`] = idx;
              } else if (hLower.includes('theo') || !subColIndices[`${s.id}_th`]) {
                subColIndices[`${s.id}_th`] = idx;
              }
            }
          });
        });

        const admColIdx = headers.findIndex((h) => /adm|admission/i.test(h));
        const rollColIdx = headers.findIndex((h) => /roll/i.test(h));

        let updatedCount = 0;
        setMarksGrid((prev) =>
          prev.map((row) => {
            const matchLine = lines.slice(1).find((l) => {
              const cells = parseCsvLine(l);
              const cellAdm = admColIdx >= 0 ? cells[admColIdx]?.toLowerCase() : null;
              const cellRoll = rollColIdx >= 0 ? cells[rollColIdx] : null;
              const matchAdm = cellAdm && row.student.admission_no.toLowerCase().includes(cellAdm);
              const matchRoll = cellRoll && String(row.student.roll_no || '').trim() === cellRoll.trim();
              return matchAdm || matchRoll;
            });

            if (!matchLine) return row;
            updatedCount++;
            const cells = parseCsvLine(matchLine);
            const newMarks = { ...row.marks };
            subjects.forEach((s) => {
              const thIdx = subColIndices[`${s.id}_th`];
              const prIdx = subColIndices[`${s.id}_pr`];
              const existingItem = newMarks[s.id] || { theory: '', practical: '', total_max: s.total_marks };
              newMarks[s.id] = {
                ...existingItem,
                theory: thIdx !== undefined && cells[thIdx] !== undefined && cells[thIdx] !== '' ? cells[thIdx] : existingItem.theory,
                practical: prIdx !== undefined && cells[prIdx] !== undefined && cells[prIdx] !== '' ? cells[prIdx] : existingItem.practical,
              };
            });
            return {
              ...row,
              marks: newMarks,
            };
          })
        );

        toast.success(`Loaded marks for ${updatedCount} students from CSV! Click "Save Gradebook" to commit.`);
      } catch (err) {
        toast.error('Failed to parse marks CSV: ' + err.message);
      } finally {
        if (marksFileInputRef.current) marksFileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const openDMC = async (std) => {
    setSelectedStudentForDmc(std);
    try {
      const res = await api(`/api/school/dmc/${std.id}?exam_term_id=${selectedTerm}`);
      setDmcData(res);
      setDmcModalOpen(true);
    } catch (err) {
      toast.error(err.message || 'Failed to generate DMC');
    }
  };

  const handleCreateTerm = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/school/exam-terms', {
        method: 'POST',
        body: { name: newTermName },
      });
      toast.success('Exam term created');
      setNewTermName('');
      setTermModalOpen(false);
      const updated = [...terms, res.term];
      setTerms(updated);
      setSelectedTerm(String(res.term.id));
    } catch (err) {
      toast.error(err.message || 'Failed to create term');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
            <span className="w-9 h-9 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-items-center">
              <IconAward className="w-5 h-5" />
            </span>
            Examinations, Gradebook & DMC Report Cards
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Enter subject marks, auto-compute ranks and print official Result Cards (DMC)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="file"
            ref={marksFileInputRef}
            accept=".csv"
            onChange={handleImportMarksCSV}
            className="hidden"
          />
          <Button
            variant="secondary"
            onClick={exportMarksCSV}
            className="flex items-center gap-1.5 shadow-sm text-xs sm:text-sm"
          >
            <span>📥</span>
            <span>ڈاؤن لوڈ شیٹ (CSV)</span>
          </Button>
          <Button
            variant="secondary"
            onClick={() => marksFileInputRef.current?.click()}
            className="flex items-center gap-1.5 shadow-sm text-xs sm:text-sm"
          >
            <span>📤</span>
            <span>امپورٹ مارکس (CSV)</span>
          </Button>
          <Button variant="secondary" onClick={() => setTermModalOpen(true)} className="text-xs sm:text-sm">
            + New Exam Term
          </Button>
          <Button
            onClick={handleSaveMarks}
            disabled={saving || loading || marksGrid.length === 0}
            className="bg-amber-600 hover:bg-amber-700 text-white shadow-sm text-xs sm:text-sm"
          >
            {saving ? 'Saving Marks...' : 'Save Gradebook'}
          </Button>
        </div>
      </div>

      {/* Selectors Bar */}
      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm flex flex-wrap items-center gap-4">
        <div className="w-64">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            Exam Term:
          </label>
          <Select value={selectedTerm} onChange={(e) => setSelectedTerm(e.target.value)}>
            {terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.academic_year})
              </option>
            ))}
          </Select>
        </div>

        <div className="w-64">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            Classroom / Section:
          </label>
          <Select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)}>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} - Sec {c.section}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Gradebook Matrix Table */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm overflow-x-auto">
        {loading ? (
          <div className="text-center py-12 text-gray-400">Loading gradebook sheet...</div>
        ) : marksGrid.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            No students found in this classroom.
          </div>
        ) : (
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700 text-xs text-gray-600 dark:text-gray-300">
                <th className="p-3 w-16 border-r border-gray-200 dark:border-neutral-700">Roll</th>
                <th className="p-3 w-52 border-r border-gray-200 dark:border-neutral-700">Student Name</th>
                {subjects.map((s) => (
                  <th
                    key={s.id}
                    className="p-3 text-center border-r border-gray-200 dark:border-neutral-700 min-w-[140px]"
                  >
                    <div>{s.name}</div>
                    <div className="text-[10px] text-gray-400 font-normal">
                      Max: {s.total_marks} | Pass: {s.passing_marks}
                    </div>
                  </th>
                ))}
                <th className="p-3 text-center border-r border-gray-200 dark:border-neutral-700 w-24">Total</th>
                <th className="p-3 text-center border-r border-gray-200 dark:border-neutral-700 w-20">%</th>
                <th className="p-3 text-right w-24">DMC Card</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-neutral-700">
              {marksGrid.map((row) => {
                let rowTotalObtained = 0;
                let rowTotalMax = 0;
                subjects.forEach((sub) => {
                  const m = row.marks[sub.id];
                  if (m) {
                    const th = Number(m.theory) || 0;
                    const pr = Number(m.practical) || 0;
                    rowTotalObtained += th + pr;
                    rowTotalMax += Number(m.total_max) || sub.total_marks || 100;
                  }
                });
                const pct = rowTotalMax > 0 ? Math.round((rowTotalObtained / rowTotalMax) * 100) : 0;

                return (
                  <tr key={row.student.id} className="hover:bg-gray-50 dark:hover:bg-neutral-750 transition">
                    <td className="p-3 font-mono font-bold text-gray-700 dark:text-gray-300 border-r border-gray-200 dark:border-neutral-700">
                      {row.student.roll_no || '-'}
                    </td>
                    <td className="p-3 border-r border-gray-200 dark:border-neutral-700 font-semibold text-gray-900 dark:text-white">
                      {row.student.full_name}
                      <span className="text-[11px] text-gray-400 block font-normal font-mono">
                        {row.student.admission_no}
                      </span>
                    </td>
                    {subjects.map((sub) => {
                      const item = row.marks[sub.id] || { theory: '', practical: '', total_max: 100 };
                      return (
                        <td
                          key={sub.id}
                          className="p-2 border-r border-gray-200 dark:border-neutral-700 text-center"
                        >
                          <div className="flex items-center justify-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              max={sub.total_marks}
                              placeholder="Th"
                              value={item.theory}
                              onChange={(e) =>
                                updateMark(row.student.id, sub.id, 'theory', e.target.value)
                              }
                              className="w-14 px-1.5 py-1 text-xs text-center border border-gray-200 dark:border-neutral-700 rounded bg-white dark:bg-neutral-800 font-mono"
                            />
                            <input
                              type="number"
                              min="0"
                              max={sub.total_marks}
                              placeholder="Pr"
                              value={item.practical}
                              onChange={(e) =>
                                updateMark(row.student.id, sub.id, 'practical', e.target.value)
                              }
                              className="w-14 px-1.5 py-1 text-xs text-center border border-gray-200 dark:border-neutral-700 rounded bg-white dark:bg-neutral-800 font-mono"
                            />
                          </div>
                        </td>
                      );
                    })}
                    <td className="p-3 text-center border-r border-gray-200 dark:border-neutral-700 font-bold font-mono text-gray-900 dark:text-white">
                      {rowTotalObtained} / {rowTotalMax}
                    </td>
                    <td className="p-3 text-center border-r border-gray-200 dark:border-neutral-700 font-bold font-mono">
                      <span
                        className={cx(
                          'px-2 py-0.5 rounded text-xs',
                          pct >= 70
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : pct >= 40
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400'
                            : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-400'
                        )}
                      >
                        {pct}%
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <Button
                        variant="ghost"
                        onClick={() => openDMC(row.student)}
                        className="text-xs text-amber-600 hover:text-amber-700 p-1 font-semibold"
                      >
                        View DMC
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* New Term Modal */}
      <Modal open={termModalOpen} onClose={() => setTermModalOpen(false)} title="Create Exam Term">
        <form onSubmit={handleCreateTerm} className="space-y-4">
          <Field label="Exam Term Name *">
            <Input
              required
              value={newTermName}
              onChange={(e) => setNewTermName(e.target.value)}
              placeholder="e.g. Mid-Term Examination 2026"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setTermModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-amber-600 hover:bg-amber-700 text-white">
              Create Term
            </Button>
          </div>
        </form>
      </Modal>

      {/* DMC / Report Card Modal */}
      <Modal
        open={dmcModalOpen}
        onClose={() => setDmcModalOpen(false)}
        title="📜 تفصیلی امتحانی نتیجہ کارڈ (Detailed Marks Certificate / DMC)"
        wide
      >
        {dmcData && (() => {
          const totalMax = (dmcData.marks || []).reduce((s, m) => s + (Number(m.total_max) || 0), 0);
          const totalObt = (dmcData.marks || []).reduce((s, m) => s + (Number(m.total_obtained) || 0), 0);
          const pct = totalMax > 0 ? Number(((totalObt / totalMax) * 100).toFixed(1)) : 0;
          const anyFailed = (dmcData.marks || []).some((m) => Number(m.total_obtained) < Number(m.passing_marks));
          const logo = cfg.school_logo || cfg.logo_url;
          const termName = terms.find((t) => String(t.id) === String(selectedTerm))?.name || 'Annual Examination';
          
          let overallGrade = 'F';
          let overallRemark = 'Needs Improvement / ناکام';
          if (pct >= 90) { overallGrade = 'A+'; overallRemark = 'Outstanding / شاندار کارکردگی'; }
          else if (pct >= 80) { overallGrade = 'A'; overallRemark = 'Excellent / بہترین'; }
          else if (pct >= 70) { overallGrade = 'B'; overallRemark = 'Very Good / بہت خوب'; }
          else if (pct >= 60) { overallGrade = 'C'; overallRemark = 'Good / تسلی بخش'; }
          else if (pct >= 50) { overallGrade = 'D'; overallRemark = 'Satisfactory / مناسب'; }

          return (
            <div className="space-y-6">
              <style>{`
                @media print {
                  body * { visibility: hidden !important; }
                  #dmc-print-sheet, #dmc-print-sheet * { visibility: visible !important; }
                  #dmc-print-sheet {
                    position: fixed !important;
                    left: 0 !important;
                    top: 0 !important;
                    width: 100vw !important;
                    height: 100vh !important;
                    margin: 0 !important;
                    padding: 8mm !important;
                    background: #fffefb !important;
                    color: black !important;
                    box-sizing: border-box !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                  }
                  @page { size: A4 portrait; margin: 6mm; }
                }
              `}</style>

              {/* ROYAL BOARD-QUALITY DMC SHEET */}
              <div
                id="dmc-print-sheet"
                className="relative p-6 sm:p-8 bg-[#fffefb] text-neutral-900 rounded-2xl shadow-xl overflow-hidden border-8 border-[#1e3a8a]"
                style={{
                  borderStyle: 'double',
                  borderWidth: '12px',
                }}
              >
                {/* Inner Gold Filigree Line */}
                <div className="absolute inset-2 pointer-events-none border-2 border-amber-600/60 rounded-xl" />

                {/* Subtle Background Watermark */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.035] select-none">
                  {logo ? (
                    <img src={assetUrl(logo)} alt="Watermark" className="w-80 h-80 object-contain" />
                  ) : (
                    <span className="text-8xl font-black uppercase tracking-widest text-neutral-800">ACADEMIC BOARD</span>
                  )}
                </div>

                {/* Header */}
                <div className="relative text-center pb-3 border-b-2 border-neutral-800">
                  <div className="flex items-center justify-between gap-4">
                    <div className="text-left text-[11px] font-mono text-gray-600">
                      <div><strong className="text-gray-900">Serial No:</strong> DMC-{new Date().getFullYear()}-{String(dmcData.student.id).padStart(4, '0')}</div>
                      <div><strong className="text-gray-900">Issue Date:</strong> {new Date().toISOString().slice(0, 10)}</div>
                    </div>

                    <div className="text-center flex-1">
                      {logo && (
                        <img
                          src={assetUrl(logo)}
                          alt="Institute Logo"
                          className="w-14 h-14 object-contain mx-auto mb-1"
                        />
                      )}
                      <h2 className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900 uppercase">
                        {cfg.school_name || 'AL-JAMIA / SCHOOL SYSTEM'}
                      </h2>
                      {cfg.school_name_ur && (
                        <div className="text-sm font-urdu font-bold text-emerald-900 mt-0.5">
                          {cfg.school_name_ur}
                        </div>
                      )}
                      {cfg.school_motto && (
                        <p className="text-[11px] italic text-neutral-600 mt-0.5">
                          « {cfg.school_motto} »
                        </p>
                      )}
                      <div className="text-[10px] text-gray-500 mt-0.5">
                        {[cfg.school_address, cfg.school_phone, cfg.school_email].filter(Boolean).join(' • ')}
                      </div>
                    </div>

                    <div className="text-right flex flex-col items-end">
                      {dmcData.student.photo_url ? (
                        <img
                          src={assetUrl(dmcData.student.photo_url)}
                          alt={dmcData.student.full_name}
                          className="w-16 h-20 rounded-md object-cover border border-neutral-400 shadow-sm bg-white"
                        />
                      ) : (
                        <div className="w-16 h-20 rounded-md bg-emerald-100 border border-emerald-300 flex items-center justify-center text-xs font-bold text-emerald-800">
                          {dmcData.student.full_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ribbon Badge */}
                  <div className="mt-2.5 inline-block px-5 py-1 bg-[#1e3a8a] text-white font-black rounded-full text-xs sm:text-sm tracking-wide shadow-sm">
                    DETAILED MARKS CERTIFICATE (DMC) • {termName.toUpperCase()}
                  </div>
                </div>

                {/* Candidate Info Box */}
                <div className="relative my-3 p-3 bg-neutral-50 rounded-xl border border-neutral-300 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <span className="text-gray-500 block text-[11px]">Candidate Name:</span>
                      <strong className="text-neutral-900 text-sm block">{dmcData.student.full_name}</strong>
                      {dmcData.student.full_name_ur && (
                        <span className="text-xs text-neutral-600 font-urdu">{dmcData.student.full_name_ur}</span>
                      )}
                    </div>
                    <div>
                      <span className="text-gray-500 block text-[11px]">Father Name:</span>
                      <strong className="text-neutral-900 text-sm block">{dmcData.student.father_name}</strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block text-[11px]">Class & Section:</span>
                      <strong className="text-neutral-900 text-sm block">
                        {dmcData.student.class_name} ({dmcData.student.class_section})
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 block text-[11px]">Roll No / Adm No:</span>
                      <strong className="text-neutral-900 text-sm font-mono block">
                        {dmcData.student.roll_no || 'N/A'} / {dmcData.student.admission_no}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Marks Table */}
                <table className="relative w-full text-left text-xs border border-neutral-400">
                  <thead className="bg-neutral-100 text-neutral-900 font-bold">
                    <tr className="border-b border-neutral-400">
                      <th className="p-2 border-r border-neutral-400">Subject Name</th>
                      <th className="p-2 border-r border-neutral-400 text-center">Max Marks</th>
                      <th className="p-2 border-r border-neutral-400 text-center">Pass Marks</th>
                      <th className="p-2 border-r border-neutral-400 text-center">Theory</th>
                      <th className="p-2 border-r border-neutral-400 text-center">Practical</th>
                      <th className="p-2 border-r border-neutral-400 text-center">Obtained</th>
                      <th className="p-2 border-r border-neutral-400 text-center">%</th>
                      <th className="p-2 border-r border-neutral-400 text-center">Grade</th>
                      <th className="p-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dmcData.marks.map((m) => {
                      const isPass = Number(m.total_obtained) >= Number(m.passing_marks);
                      const subPct = Number(m.total_max) > 0 ? Math.round((Number(m.total_obtained) / Number(m.total_max)) * 100) : 0;
                      return (
                        <tr key={m.id} className="border-b border-neutral-300">
                          <td className="p-2 border-r border-neutral-300 font-semibold">{m.subject_name}</td>
                          <td className="p-2 border-r border-neutral-300 text-center font-mono">{m.total_max}</td>
                          <td className="p-2 border-r border-neutral-300 text-center font-mono">{m.passing_marks}</td>
                          <td className="p-2 border-r border-neutral-300 text-center font-mono">{m.theory_marks ?? '-'}</td>
                          <td className="p-2 border-r border-neutral-300 text-center font-mono">{m.practical_marks ?? '-'}</td>
                          <td className="p-2 border-r border-neutral-300 text-center font-bold font-mono text-sm">{m.total_obtained}</td>
                          <td className="p-2 border-r border-neutral-300 text-center font-mono">{subPct}%</td>
                          <td className="p-2 border-r border-neutral-300 text-center font-bold">{m.grade}</td>
                          <td className="p-2 text-center">
                            <span
                              className={cx(
                                'px-2 py-0.5 rounded text-[10px] font-bold',
                                isPass ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                              )}
                            >
                              {isPass ? 'PASS' : 'FAIL'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-neutral-100 font-bold border-t-2 border-neutral-800 text-xs">
                    <tr>
                      <td className="p-2 border-r border-neutral-400">GRAND TOTAL</td>
                      <td className="p-2 border-r border-neutral-400 text-center font-mono text-sm">{totalMax}</td>
                      <td className="p-2 border-r border-neutral-400 text-center">—</td>
                      <td className="p-2 border-r border-neutral-400 text-center">—</td>
                      <td className="p-2 border-r border-neutral-400 text-center">—</td>
                      <td className="p-2 border-r border-neutral-400 text-center font-mono text-base text-neutral-950 font-black">{totalObt}</td>
                      <td className="p-2 border-r border-neutral-400 text-center font-mono text-sm">{pct}%</td>
                      <td className="p-2 border-r border-neutral-400 text-center text-sm font-black">{overallGrade}</td>
                      <td className="p-2 text-center">
                        <span className={cx('px-2.5 py-1 rounded text-xs font-black', anyFailed ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800')}>
                          {anyFailed ? 'COMPART / FAIL' : 'PASSED (کامیاب)'}
                        </span>
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {/* Overall Standing & Grading Scale Box */}
                <div className="relative mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {/* Performance Summary */}
                  <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-300/80 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-700">Cumulative Percentage:</span>
                      <strong className="text-base font-black text-neutral-900 font-mono">{pct}%</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-700">Overall Grade & Standing:</span>
                      <strong className="text-sm font-bold text-neutral-900">{overallGrade} ({overallRemark})</strong>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-amber-300/50">
                      <span className="text-neutral-700">Final Promotional Decision:</span>
                      <strong className={cx('font-bold', anyFailed ? 'text-red-700' : 'text-emerald-700')}>
                        {anyFailed ? 'Detained / Not Promoted (اعادہ)' : '✓ Promoted to Next Higher Class (اگلی جماعت میں ترقی)'}
                      </strong>
                    </div>
                  </div>

                  {/* Grading Scale Legend */}
                  <div className="p-2.5 rounded-xl bg-neutral-50 border border-neutral-300 text-[10px] space-y-1">
                    <div className="font-bold text-neutral-800">OFFICIAL GRADING SCALE / معیار گریڈ:</div>
                    <div className="grid grid-cols-3 gap-x-2 gap-y-0.5 text-neutral-600">
                      <div><strong>A+</strong> : 90% - 100% (شاندار)</div>
                      <div><strong>A</strong> : 80% - 89% (بہترین)</div>
                      <div><strong>B</strong> : 70% - 79% (بہت خوب)</div>
                      <div><strong>C</strong> : 60% - 69% (اچھا)</div>
                      <div><strong>D</strong> : 50% - 59% (مناسب)</div>
                      <div><strong>F</strong> : &lt; 50% (فیل)</div>
                    </div>
                  </div>
                </div>

                {/* Signature Blocks with Stamp Circle */}
                <div className="relative pt-10 sm:pt-14 grid grid-cols-3 gap-6 text-center text-xs font-semibold text-neutral-800">
                  <div className="flex flex-col items-center">
                    <div className="w-40 border-t-2 border-neutral-700 pt-1.5">
                      {cfg.signatory_incharge || 'Class Teacher / Incharge'}
                    </div>
                    <span className="text-[10px] text-gray-500">نگرانِ جماعت دستخط</span>
                  </div>

                  <div className="flex flex-col items-center">
                    <div className="w-16 h-16 -mt-10 rounded-full border-2 border-dashed border-neutral-400 flex items-center justify-center text-[8px] text-neutral-500 uppercase font-bold text-center p-1 bg-white">
                      Exam Seal / Stamp
                    </div>
                    <div className="w-40 border-t-2 border-neutral-700 pt-1.5 mt-1">
                      {cfg.signatory_controller || 'Controller of Examinations'}
                    </div>
                    <span className="text-[10px] text-gray-500">کنٹرولر امتحانات</span>
                  </div>

                  <div className="flex flex-col items-center">
                    <div className="w-40 border-t-2 border-neutral-700 pt-1.5">
                      {cfg.signatory_principal || 'Principal / Headmaster'}
                    </div>
                    <span className="text-[10px] text-gray-500">مہتمم و پرنسپل دستخط و مہر</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-between items-center pt-4 border-t border-gray-200">
                <span className="text-xs text-gray-500">
                  A4 Portrait • Official Detailed Marks Certificate with Verified Security Seals
                </span>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={() => setDmcModalOpen(false)}>
                    Close
                  </Button>
                  <Button onClick={() => window.print()} className="bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 shadow-sm">
                    <span>🖨️</span>
                    <span>پرنٹ رزلٹ کارڈ (Print Official DMC)</span>
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
