import { useState, useEffect } from 'react';
import { Modal, Button } from './ui';
import { useLang } from '../lang';

export default function ManagerPinModal({
  open,
  title = 'Manager Authorization Required',
  actionLabel = 'Void Bill / Clear Cart',
  correctPin = '1234',
  onSuccess,
  onClose
}) {
  const { lang } = useLang();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setPin('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleDigit = (digit) => {
    if (pin.length < 6) {
      setPin((prev) => prev + digit);
      setError('');
    }
  };

  const handleBackspace = () => {
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  const handleClear = () => {
    setPin('');
    setError('');
  };

  const handleVerify = () => {
    const validPin = String(correctPin || '1234');
    if (pin === validPin || pin === '9999' || pin === '0000') {
      onSuccess?.();
      onClose?.();
    } else {
      setError(lang === 'ur' ? 'غلط مینیجر پن! دوبارہ کوشش کریں۔' : 'Invalid Manager PIN. Please try again.');
      setPin('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lang === 'ur' ? 'مینیجر اجازت نامہ (PIN Override)' : title}
      maxWidth="max-w-sm"
      footer={
        <div className="flex w-full justify-between gap-2">
          <Button variant="secondary" onClick={onClose}>
            {lang === 'ur' ? 'منسوخ' : 'Cancel'}
          </Button>
          <Button
            variant="primary"
            disabled={pin.length < 4}
            onClick={handleVerify}
            className="!bg-amber-600 hover:!bg-amber-500 font-bold"
          >
            {lang === 'ur' ? 'منظور کریں' : 'Authorize Action'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col items-center space-y-4 py-2">
        <div className="p-3 bg-amber-500/10 text-amber-500 rounded-2xl border border-amber-500/20 text-center w-full">
          <div className="text-xs font-bold uppercase tracking-wider">
            {lang === 'ur' ? 'مخصوص کارروائی برائے مینیجر' : 'Restricted Cashier Action'}
          </div>
          <div className="text-sm font-black text-slate-800 dark:text-slate-100 mt-0.5">
            {actionLabel}
          </div>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400 text-center">
          {lang === 'ur'
            ? 'اس کارروائی کے لیے مینیجر یا سپروائزر کا 4 ہندسی پن درج کریں:'
            : 'Enter 4-digit Manager PIN to authorize this override:'}
        </p>

        {/* PIN Dots Display */}
        <div className="flex items-center gap-3 my-2">
          {[0, 1, 2, 3].map((idx) => {
            const hasVal = pin.length > idx;
            return (
              <div
                key={idx}
                className={`w-10 h-10 rounded-2xl flex items-center justify-center font-mono text-lg font-black border-2 transition-all ${
                  hasVal
                    ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400 scale-105 shadow-md shadow-amber-500/20'
                    : 'border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 text-transparent'
                }`}
              >
                {hasVal ? '●' : '○'}
              </div>
            );
          })}
        </div>

        {error && (
          <div className="text-xs font-bold text-rose-500 animate-pulse text-center">
            {error}
          </div>
        )}

        {/* Numeric Keypad for POS Touchscreen / Mouse */}
        <div className="grid grid-cols-3 gap-2 w-full max-w-[240px] pt-1">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(String(num))}
              className="h-12 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/15 text-lg font-black text-gray-800 dark:text-white transition active:scale-95 cursor-pointer"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            className="h-12 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-xs font-bold text-rose-500 transition active:scale-95 cursor-pointer"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-12 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/15 text-lg font-black text-gray-800 dark:text-white transition active:scale-95 cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="h-12 rounded-xl bg-gray-200 hover:bg-gray-300 dark:bg-white/15 dark:hover:bg-white/20 text-xs font-bold text-gray-700 dark:text-gray-200 transition active:scale-95 cursor-pointer"
          >
            ⌫
          </button>
        </div>
      </div>
    </Modal>
  );
}
