import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { assetUrl, uploadsApi } from '../api';
import { IconAlert, IconImage } from './icons';

export const cx = (...parts) => parts.filter(Boolean).join(' ');

// ---------- Buttons ----------
export function Button({ variant = 'primary', className, ...props }) {
  const styles = {
    primary:
      'bg-accent hover:bg-accent-dark text-white font-bold shadow-sm',
    secondary:
      'border border-line dark:border-white/15 bg-surface dark:bg-white/5 text-ink hover:bg-gray-50 dark:hover:bg-white/10 font-semibold',
    danger: 'bg-danger hover:bg-red-700 text-white font-bold',
    ghost:
      'text-muted dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10 font-semibold',
  };
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-[8px] transition active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed text-[15px]',
        styles[variant],
        className
      )}
      {...props}
    />
  );
}

// ---------- Form ----------
export function Field({ label, children, hint, className }) {
  return (
    <label className={cx('block min-w-0', className)}>
      <span className="block text-sm font-semibold mb-1.5 text-gray-700 dark:text-gray-300">
        {label}
      </span>
      {children}
      {hint && <span className="block text-xs text-muted mt-1">{hint}</span>}
    </label>
  );
}

export function Input({ className, ...props }) {
  return <input className={cx('input', className)} {...props} />;
}

export function Select({ className, children, ...props }) {
  return (
    <select className={cx('input py-2 leading-normal', className)} {...props}>
      {children}
    </select>
  );
}

// ---------- Modal ----------
export function Modal({ open, onClose, title, children, wide = false, footer }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    // Lock background scroll while the dialog is up (mobile-safe).
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;
  const content = (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto modal-pop">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          'relative mt-auto sm:my-auto w-full max-w-[100vw] sm:max-w-[95vw] bg-surface rounded-t-[16px] sm:rounded-[12px] border border-line dark:border-white/10 shadow-2xl max-h-[94dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'
        )}
      >
        {title && (
          <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-line dark:border-white/10">
            <h2 className="min-w-0 text-base sm:text-lg font-bold text-ink break-words">{title}</h2>
            <button
              onClick={onClose}
              aria-label="Close"
              className="w-11 h-11 shrink-0 grid place-items-center rounded-[8px] text-muted hover:bg-gray-100 dark:hover:bg-white/10"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        )}
        <div className="px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto overscroll-contain flex-1 min-h-0">{children}</div>
        {footer && (
          <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-t border-line dark:border-white/10 flex flex-wrap justify-end gap-2.5 sm:gap-3 bg-surface [&>*]:flex-1 sm:[&>*]:flex-none">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

export function ConfirmModal({ open, title, message, confirmLabel, danger, onConfirm, onClose, busy }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy}>
            {busy ? 'Working…' : confirmLabel || 'Confirm'}
          </Button>
        </>
      }
    >
      <p className="text-[15px] text-gray-600 dark:text-gray-300">{message}</p>
    </Modal>
  );
}

// ---------- Skeletons / empty ----------
export function Skeleton({ className }) {
  return <div className={cx('skeleton rounded-[8px]', className)} />;
}

export function CardSkeleton({ className }) {
  return (
    <div className={cx('card p-5', className)}>
      <Skeleton className="h-4 w-1/3 mb-3" />
      <Skeleton className="h-8 w-2/3 mb-2" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}

export function EmptyState({ icon, title, message, actionLabel, onAction, actionTo, action }) {
  return (
    <div className="card p-10 flex flex-col items-center text-center gap-3">
      <div className="w-14 h-14 rounded-full bg-accent-light dark:bg-accent/15 grid place-items-center text-accent-dark dark:text-accent-strong">
        {icon}
      </div>
      <h3 className="text-lg font-bold text-ink">{title}</h3>
      <p className="text-sm text-muted max-w-sm">{message}</p>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="mt-2 inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-[8px] bg-accent hover:bg-accent-dark text-white font-bold shadow-sm transition active:scale-[0.97] text-[15px]"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && !actionTo && onAction && (
        <Button className="mt-2" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// Table-shaped placeholder for list pages (keeps column rhythm while data
// loads instead of a spinner or blank card).
export function TableSkeleton({ rows = 6, cols = 5, className }) {
  return (
    <div className={cx('card p-4 space-y-3', className)} aria-busy="true" aria-label="Loading">
      <div className="flex gap-3">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="h-3.5 flex-1" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-3">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cx('h-4 flex-1', c === 0 && 'max-w-[28%]')} />
          ))}
        </div>
      ))}
    </div>
  );
}

// ---------- Instant figure renderer (no intermediate count-up numbers on monetary values) ----------
export function AnimatedCounter({ value, format }) {
  const target = Number(value) || 0;
  return <span className="tabular-nums">{format ? format(target) : Math.round(target).toLocaleString('en-PK')}</span>;
}

// ---------- Stat card ----------
export function StatCard({ title, value, format, sub, icon, tone = 'accent' }) {
  const tones = {
    accent: 'bg-accent-light dark:bg-accent/15 text-accent-dark dark:text-accent-strong',
    blue: 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400',
    amber: 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400',
    red: 'bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400',
  };
  return (
    <div className="card lift p-4 sm:p-5 flex items-start justify-between gap-2.5 sm:gap-4 min-w-0">
      <div className="min-w-0">
        <p className="text-[13px] sm:text-sm font-medium text-muted leading-snug">{title}</p>
        <p className="text-[19px] sm:text-[27px] leading-tight font-extrabold font-mono text-ink mt-1 break-words">
          <AnimatedCounter value={value} format={format} />
        </p>
        {sub && <p className="text-xs text-muted mt-1">{sub}</p>}
      </div>
      <div className={cx('w-9 h-9 sm:w-11 sm:h-11 rounded-[12px] grid place-items-center shrink-0', tones[tone])}>
        {icon}
      </div>
    </div>
  );
}

// ---------- Charts: shared dark-aware tooltip ----------
export function ChartTooltip({ active, payload, label, format, labelFormat }) {
  if (!active || !payload || payload.length === 0) return null;
  const labelText = label !== undefined ? (labelFormat ? labelFormat(label) : label) : null;
  return (
    <div className="rounded-[8px] border border-line dark:border-white/10 bg-white dark:bg-[#1a212b] px-3 py-2 shadow-lg text-sm min-w-[120px]">
      {labelText !== null && labelText !== '' && (
        <div className="font-bold text-ink mb-1">{labelText}</div>
      )}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-muted">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.color || p.payload?.fill || '#0E9F6E' }} />
          <span className="font-mono font-bold text-ink">
            {format ? format(p.value) : p.value}
          </span>
          {p.name && p.name !== label && p.name !== labelText && (
            <span className="text-xs">{p.name}</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------- Product image ----------
// Renders the product photo; falls back to a colored tile with the category
// initial letter when the product has no image.
const FALLBACK_TONES = [
  ['bg-emerald-50 dark:bg-emerald-500/10', 'text-emerald-700 dark:text-emerald-400'],
  ['bg-sky-50 dark:bg-sky-500/10', 'text-sky-700 dark:text-sky-400'],
  ['bg-pink-50 dark:bg-pink-500/10', 'text-pink-700 dark:text-pink-400'],
  ['bg-violet-50 dark:bg-violet-500/10', 'text-violet-700 dark:text-violet-400'],
  ['bg-amber-50 dark:bg-amber-500/10', 'text-amber-700 dark:text-amber-400'],
];

export function productImageSrc(p) {
  return p?.image_url || null;
}

export function ProductImage({ product, size = 40, className }) {
  const src = productImageSrc(product);
  const tone = FALLBACK_TONES[
    (product?.category || product?.name || '').length % FALLBACK_TONES.length
  ];
  const letter = (product?.category || product?.name || '?').trim().charAt(0).toUpperCase();
  return (
    <span
      className={cx('shrink-0 rounded-[8px] overflow-hidden grid place-items-center font-extrabold', tone[0], tone[1], className)}
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {src ? (
        <img
          src={assetUrl(src)}
          alt={product?.name || 'Product'}
          className="w-full h-full object-cover"
          loading="lazy"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
            e.currentTarget.parentElement?.append(document.createTextNode(letter));
          }}
        />
      ) : (
        letter
      )}
    </span>
  );
}

// ---------- Stock dot ----------
export function stockStatus(p) {
  // Variant products: effective stock is the sum of variant stocks, and any
  // single variant at/below min makes the product "low" (per-variant alert).
  const variants = Array.isArray(p.variants) ? p.variants : [];
  const qty = variants.length > 0
    ? variants.reduce((s, v) => s + (Number(v.stock_qty) || 0), 0)
    : (Number(p.stock_qty) || 0);
  const min = Number(p.min_stock) || 0;
  if (qty <= 0) return 'out';
  if (qty <= min) return 'low';
  if (variants.some((v) => (Number(v.stock_qty) || 0) <= min)) return 'low';
  return 'ok';
}

export function StockDot({ product, className }) {
  const s = stockStatus(product);
  const color = s === 'ok' ? 'bg-success' : s === 'low' ? 'bg-warn' : 'bg-danger';
  return <span title={s} className={cx('inline-block w-2.5 h-2.5 rounded-full', color, className)} />;
}

// ---------- Badge ----------
export function Badge({ tone = 'gray', children, className }) {
  const tones = {
    gray: 'bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300',
    green: 'bg-green-50 dark:bg-green-500/10 text-green-700 dark:text-green-400',
    amber: 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400',
    red: 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-400',
    accent: 'bg-accent-light dark:bg-accent/15 text-accent-dark dark:text-accent-strong',
  };
  return (
    <span className={cx('inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold', tones[tone], className)}>
      {children}
    </span>
  );
}

export function AlertInline({ children }) {
  return (
    <div className="flex items-center gap-2 text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 rounded-[8px] px-3 py-2.5">
      <IconAlert className="w-4 h-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

// ---------- ImageUpload (Reusable drag-drop / file picker with preview & delete) ----------
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function ImageUpload({
  value,
  onChange,
  label = 'Upload Image',
  removeLabel = 'Remove',
  uploadingLabel = 'Uploading…',
  hint,
  shape = 'square', // 'square' | 'circle' | 'rect'
  className = '',
  disabled = false,
  // Logo mode: accept large originals (up to 10MB), downscale client-side to
  // max 1024px, and hand back a data URL instead of a server upload.
  downscale = false,
}) {
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');
  const inputRef = useRef(null);
  const preview = value ? assetUrl(value) : null;

  const uploadFile = async (file) => {
    if (!file || disabled) return;
    setErr('');
    if (downscale) {
      setUploading(true);
      try {
        const { downscaleLogoFile } = await import('../utils/logo.js');
        onChange(await downscaleLogoFile(file));
      } catch (e) {
        setErr(e.message || 'Upload failed');
      } finally {
        setUploading(false);
      }
      return;
    }
    if (!IMAGE_TYPES.includes(file.type)) {
      setErr('JPG, PNG, or WEBP only');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErr('File size must be under 2MB');
      return;
    }
    setUploading(true);
    try {
      const res = await uploadsApi.upload(file);
      onChange(res.url);
    } catch (e) {
      setErr(e.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const shapeCls = shape === 'circle' ? 'rounded-full' : shape === 'rect' ? 'rounded-xl' : 'rounded-[12px]';

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        disabled={disabled || uploading}
        onChange={(e) => {
          uploadFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {preview ? (
        <div className="flex items-center gap-4">
          <img
            src={preview}
            alt="Uploaded preview"
            className={cx('w-20 h-20 object-cover border border-line dark:border-white/10 shadow-sm shrink-0 bg-white dark:bg-neutral-800', shapeCls)}
          />
          <div className="flex flex-col gap-1.5">
            <Button
              type="button"
              variant="secondary"
              className="!min-h-[36px] !px-3 !text-xs"
              disabled={disabled || uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? uploadingLabel : 'Change Photo'}
            </Button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange('')}
              className="text-xs font-bold text-danger hover:underline text-start"
            >
              {removeLabel}
            </button>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (!disabled && e.dataTransfer.files?.[0]) uploadFile(e.dataTransfer.files[0]);
          }}
          onClick={() => !disabled && inputRef.current?.click()}
          className={cx(
            'flex flex-col items-center justify-center p-4 border-2 border-dashed rounded-xl cursor-pointer transition text-center min-h-[105px]',
            dragOver ? 'border-accent bg-accent/5' : 'border-line dark:border-white/15 hover:border-accent/50 bg-gray-50/50 dark:bg-white/5',
            disabled && 'opacity-60 cursor-not-allowed'
          )}
        >
          <IconImage className="w-7 h-7 text-muted mb-1" />
          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            {uploading ? uploadingLabel : label}
          </span>
          <span className="text-[11px] text-muted mt-0.5">
            {hint || 'Click or drag photo (Max 2MB)'}
          </span>
        </div>
      )}
      {err && <p className="text-xs text-danger font-medium mt-1">{err}</p>}
    </div>
  );
}
