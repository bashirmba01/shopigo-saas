import { useRef, useState } from 'react';
import { importApi } from '../api';
import { useToast } from '../toast';
import { Button, Modal, Select, Field, Badge, cx } from './ui';
import { SHOPIGO_TEMPLATE_SAMPLES } from '../utils/excelClient';

const ACCEPT = '.xlsx,.csv';
const MAX_BYTES = 5 * 1024 * 1024;

const TYPE_LABEL = {
  products: 'Products',
  customers: 'Customers',
  suppliers: 'Suppliers',
};

function fmtCell(v) {
  if (v === null || v === undefined || v === '') return <span className="text-muted">—</span>;
  return String(v);
}

// Build a CSV of the error rows (row number + field + message) client-side.
function downloadErrorCsv(errors, type) {
  const lines = ['row,field,message'];
  for (const e of errors) {
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    lines.push([e.row, q(e.field), q(e.message)].join(','));
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `shopigo-${type}-import-errors.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// initialPreview is a screenshot-test hook: when provided, the modal opens
// with that dry_run payload instead of waiting for a file pick.
export function ImportModal({ open, onClose, type, onDone, initialPreview = null }) {
  const toast = useToast();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(initialPreview); // dry_run response
  const [mode, setMode] = useState('skip');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [sampleKey, setSampleKey] = useState(type === 'customers' || type === 'suppliers' ? type : 'grocery');

  const reset = () => {
    setFile(null);
    setPreview(null);
    setMode('skip');
    setResult(null);
    setBusy(false);
  };
  const close = () => {
    reset();
    onClose?.();
  };

  const downloadTemplate = async (opts = {}) => {
    try {
      await importApi.template(type, opts);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Template download failed');
    }
  };

  const pickFile = async (f) => {
    if (!f) return;
    const name = f.name.toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.csv')) {
      toast.error('Only .xlsx or .csv files are accepted');
      return;
    }
    if (f.size > MAX_BYTES) {
      toast.error('File too large — maximum 5 MB');
      return;
    }
    setFile(f);
    setPreview(null);
    setResult(null);
    setBusy(true);
    try {
      const res = await importApi.upload(type, f, { dryRun: true });
      setPreview(res);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Preview failed');
      setFile(null);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!file || !preview) return;
    setBusy(true);
    try {
      const res = await importApi.upload(type, file, { dryRun: false, mode });
      setResult(res);
      toast.success(`Imported ${res.imported}${res.updated ? `, updated ${res.updated}` : ''}${res.skipped ? `, skipped ${res.skipped}` : ''}`);
      onDone?.();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const label = TYPE_LABEL[type] || type;

  return (
    <Modal open={open} onClose={close} title={`Import ${label} from Excel`} wide>
      <div className="space-y-5">
        {/* Step 1 — template */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[10px] border border-line dark:border-white/10 p-3 bg-gray-50/50 dark:bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <span className="w-7 h-7 grid place-items-center rounded-full bg-accent-light dark:bg-accent/15 text-accent-strong font-extrabold text-sm shrink-0">1</span>
            <div>
              <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                Download formatted Excel template (سانچہ ڈاؤنلوڈ کریں)
              </p>
              <p className="text-xs text-muted">
                Pre-configured columns with exact headers and example rows
              </p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            {type === 'products' ? (
              <>
                <Button
                  variant="secondary"
                  className="!min-h-[36px] !text-xs font-bold"
                  onClick={() => {
                    setSampleKey('grocery');
                    downloadTemplate({ template: 'grocery' });
                  }}
                >
                  🛒 Grocery / Retail (.xlsx)
                </Button>
                <Button
                  variant="secondary"
                  className="!min-h-[36px] !text-xs font-bold text-sky-700 dark:text-sky-300 border-sky-500/40 bg-sky-500/10"
                  onClick={() => {
                    setSampleKey('wholesale');
                    downloadTemplate({ template: 'wholesale' });
                  }}
                >
                  📦 Wholesale / Carton (.xlsx)
                </Button>
                <Button
                  variant="secondary"
                  className="!min-h-[36px] !text-xs font-bold text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/10"
                  onClick={() => {
                    setSampleKey('commercial');
                    downloadTemplate({ template: 'commercial' });
                  }}
                >
                  🔧 Hardware / IMEI (.xlsx)
                </Button>
                <Button
                  variant="secondary"
                  className="!min-h-[36px] !text-xs font-bold text-rose-700 dark:text-rose-300 border-rose-500/40 bg-rose-500/10"
                  onClick={() => {
                    setSampleKey('garments');
                    downloadTemplate({ template: 'garments' });
                  }}
                >
                  👗 Garments Sizes (.xlsx)
                </Button>
                <Button
                  variant="secondary"
                  className="!min-h-[36px] !text-xs font-bold text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-500/40 bg-fuchsia-500/10"
                  onClick={() => {
                    setSampleKey('cosmetics');
                    downloadTemplate({ template: 'cosmetics' });
                  }}
                >
                  💄 Cosmetics Shades (.xlsx)
                </Button>
              </>
            ) : (
              <Button variant="secondary" className="!min-h-[38px] !text-sm" onClick={() => downloadTemplate({ template: type })}>
                Download {label} Template (.xlsx)
              </Button>
            )}
          </div>
        </div>

        {/* Visual Sample Format Preview (so users can see exact Excel columns & example data before uploading) */}
        {(() => {
          const activeKey = type === 'customers' || type === 'suppliers' ? type : (SHOPIGO_TEMPLATE_SAMPLES[sampleKey] ? sampleKey : 'grocery');
          const sampleSpec = SHOPIGO_TEMPLATE_SAMPLES[activeKey];
          if (!sampleSpec) return null;
          return (
            <div className="rounded-[10px] border border-line dark:border-white/10 p-3 bg-gray-50/40 dark:bg-white/[0.02] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-gray-800 dark:text-gray-200 flex items-center gap-1.5">
                  <span>{sampleSpec.icon}</span>
                  <span>Excel Sample Format Preview — {sampleSpec.label}</span>
                </div>
                {type === 'products' && (
                  <div className="flex gap-1">
                    {['grocery', 'wholesale', 'commercial', 'garments', 'cosmetics'].map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setSampleKey(k)}
                        className={cx(
                          'px-2 py-0.5 rounded text-[11px] font-bold border cursor-pointer transition',
                          activeKey === k
                            ? 'bg-accent text-white border-accent'
                            : 'bg-white dark:bg-white/5 border-line dark:border-white/10 text-muted hover:text-foreground'
                        )}
                      >
                        {SHOPIGO_TEMPLATE_SAMPLES[k].icon} {k === 'grocery' ? 'Retail' : k === 'wholesale' ? 'Wholesale' : k === 'commercial' ? 'Hardware/IMEI' : k === 'garments' ? 'Garments' : 'Cosmetics'}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="overflow-x-auto rounded-lg border border-line dark:border-white/10 bg-white dark:bg-[#0f141a]">
                <table className="w-full text-[11px] font-mono">
                  <thead className="bg-gray-100 dark:bg-white/10">
                    <tr>
                      {sampleSpec.headers.map((h) => (
                        <th key={h} className="text-start px-2 py-1.5 font-bold text-gray-700 dark:text-gray-200 whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line dark:divide-white/10">
                    {sampleSpec.rows.map((r, idx) => (
                      <tr key={idx}>
                        {sampleSpec.headers.map((h) => (
                          <td key={h} className="px-2 py-1 text-gray-600 dark:text-gray-300 whitespace-nowrap">{String(r[h] ?? '')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* Step 2 — file */}
        <div className="flex items-center gap-3 rounded-[10px] border border-line dark:border-white/10 p-3">
          <span className="w-7 h-7 grid place-items-center rounded-full bg-accent-light dark:bg-accent/15 text-accent-strong font-extrabold text-sm shrink-0">2</span>
          <p className="text-sm text-gray-600 dark:text-gray-300 flex-1">
            {file ? <span className="font-bold text-[#111418] dark:text-gray-100">{file.name}</span> : 'Choose your .xlsx or .csv file (max 5 MB).'}
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button variant="secondary" className="!min-h-[38px] !text-sm" onClick={() => inputRef.current?.click()} disabled={busy}>
            {file ? 'Choose another' : 'Choose file'}
          </Button>
        </div>

        {/* Step 3 — preview */}
        {busy && !preview && !result && (
          <p className="text-sm text-muted">Reading file…</p>
        )}
        {preview && !result && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-[10px] border border-line dark:border-white/10 p-3">
              <span className="w-7 h-7 grid place-items-center rounded-full bg-accent-light dark:bg-accent/15 text-accent-strong font-extrabold text-sm shrink-0">3</span>
              <p className="text-sm flex-1">
                <span className="font-extrabold text-success">{preview.ok}</span> valid
                {' · '}
                <span className={cx('font-extrabold', preview.error_count > 0 ? 'text-danger' : 'text-gray-500')}>
                  {preview.error_count} error{preview.error_count === 1 ? '' : 's'}
                </span>
                {' '}of {preview.total} rows
              </p>
              <div className="w-44">
                <Field label="Duplicates">
                  <Select value={mode} onChange={(e) => setMode(e.target.value)}>
                    <option value="skip">Skip duplicates</option>
                    <option value="update">Update duplicates</option>
                  </Select>
                </Field>
              </div>
              <Button onClick={confirm} disabled={busy || preview.ok === 0}>
                {busy ? 'Importing…' : `Confirm import (${preview.ok} rows)`}
              </Button>
            </div>

            <div className="overflow-x-auto rounded-[10px] border border-line dark:border-white/10 max-h-[300px] overflow-y-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="sticky top-0 bg-gray-50 dark:bg-white/5">
                  <tr>
                    <th className="text-start p-2 font-bold text-xs text-muted w-14">Row</th>
                    <th className="text-start p-2 font-bold text-xs text-muted w-20">Status</th>
                    <th className="text-start p-2 font-bold text-xs text-muted">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.preview.map((r) => (
                    <tr key={r.row} className={cx('border-t border-line dark:border-white/10 align-top', !r.ok && 'bg-danger/5')}>
                      <td className="p-2 font-mono text-xs">{r.row}</td>
                      <td className="p-2">
                        {r.ok
                          ? <Badge tone="green">OK</Badge>
                          : <Badge tone="red">{r.errors.length} error{r.errors.length === 1 ? '' : 's'}</Badge>}
                      </td>
                      <td className="p-2">
                        {!r.ok ? (
                          <ul className="space-y-1">
                            {r.errors.map((e, i) => (
                              <li key={i} className="text-xs">
                                <span className="font-mono font-bold text-danger">{e.field}</span>
                                <span className="text-gray-600 dark:text-gray-300"> — {e.message}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-600 dark:text-gray-300">
                            {Object.entries(r.data).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => (
                              <span key={k}><span className="font-mono text-muted">{k}:</span> {fmtCell(v)}</span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted">Showing first {preview.preview.length} of {preview.total} rows.</p>
          </div>
        )}

        {/* Step 4 — result */}
        {result && (
          <div className="space-y-3">
            <div className="rounded-[10px] border border-line dark:border-white/10 p-4">
              <h3 className="font-extrabold text-lg mb-2">Import complete</h3>
              <div className="flex flex-wrap gap-2">
                <Badge tone="green">Imported: {result.imported}</Badge>
                {result.updated > 0 && <Badge tone="accent">Updated: {result.updated}</Badge>}
                {result.skipped > 0 && <Badge tone="gray">Skipped: {result.skipped}</Badge>}
                {result.errors?.length > 0 && <Badge tone="red">Errors: {result.errors.length}</Badge>}
              </div>
              {result.errors?.length > 0 && (
                <Button
                  variant="secondary"
                  className="!min-h-[38px] !text-sm mt-3"
                  onClick={() => downloadErrorCsv(result.errors, type)}
                >
                  Download error rows (CSV)
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={close} disabled={busy}>Close</Button>
        </div>
      </div>
    </Modal>
  );
}
