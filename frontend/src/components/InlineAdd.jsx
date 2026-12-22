import { useState } from 'react';
import { Modal, Button, Field, Input } from './ui';

// Inline "+ Naya … Add Karein" for record-picker dropdowns.
// Usage: add <option value={ADD_NEW_VALUE}>＋ {addNewLabel(lang,'Customer')}</option>
// to the select; when chosen, open <InlineAddModal> instead of setting the
// value. On save the caller receives the created record and auto-selects it,
// so the original form (e.g. the POS cart) is never left or lost.
export const ADD_NEW_VALUE = '__add_new__';

export function addNewLabel(lang, en, roman, ur) {
  if (lang === 'ur') return `＋ نیا ${ur || en} شامل کریں`;
  if (lang === 'ur-roman') return `＋ Naya ${roman || en} Add Karein`;
  return `＋ Add New ${en}`;
}

const L = {
  name: { en: 'Name', 'ur-roman': 'Naam', ur: 'نام' },
  phone: { en: 'Phone (optional)', 'ur-roman': 'Phone (ikhtiyari)', ur: 'فون (اختیاری)' },
  save: { en: 'Save & Select', 'ur-roman': 'Save karke Select Karein', ur: 'محفوظ کر کے منتخب کریں' },
  cancel: { en: 'Cancel', 'ur-roman': 'Cancel', ur: 'منسوخ' },
};

/**
 * Small essential-fields-only create form.
 * fields: [{key,label,type?,required?,placeholder?,inputMode?}] — defaults to name+phone.
 * onSave(values) must create the record and return it (or throw with .message).
 * onCreated(record) is called after a successful save; modal closes itself.
 */
export function InlineAddModal({ open, onClose, title, lang = 'en', fields, onSave, onCreated }) {
  const F = fields || [
    { key: 'name', label: L.name[lang] || L.name.en, required: true },
    { key: 'phone', label: L.phone[lang] || L.phone.en, type: 'tel' },
  ];
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const rec = await onSave(values);
      setValues({});
      onCreated?.(rec);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'Save failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4">
        {F.map((f) => (
          <Field key={f.key} label={f.label}>
            <Input
              type={f.type || 'text'}
              inputMode={f.inputMode}
              required={f.required}
              autoFocus={f === F[0]}
              placeholder={f.placeholder || ''}
              value={values[f.key] || ''}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            />
          </Field>
        ))}
        {error && <p className="text-sm font-semibold text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2.5 pt-1">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {L.cancel[lang] || L.cancel.en}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? '…' : L.save[lang] || L.save.en}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
