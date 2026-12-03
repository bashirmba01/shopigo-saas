// Student & Staff ID cards — bulk print sheet: /print/id-cards?type=student&ids=1,2,3
// CR80 ratio (85.6mm × 54mm). Front + back per person, 2 cols × 5 rows
// (10 faces per A4 page), dashed cut guides. Rendered WITHOUT the app Shell.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api, settingsApi, assetUrl } from '../../api';
import { useLang } from '../../lang';
import { useToast } from '../../toast';
import { IconPrint, IconChevronLeft } from '../../components/icons';
import './print.css';

const ACCENT = '#0ea5e9';

function initials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

function CardFront({ e, store }) {
  const src = e.photo_url ? assetUrl(e.photo_url) : null;
  const logo = store.school_logo || store.logo_url || store.logo;
  const storeTitle = store.school_name || store.store_name || 'Shopigo';

  return (
    <div className="idcard">
      {/* accent band header */}
      <div style={{ background: ACCENT, color: '#fff', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
        {logo ? (
          <img
            src={assetUrl(logo)}
            alt=""
            style={{ width: 20, height: 20, objectFit: 'contain', background: '#fff', borderRadius: 4, padding: 1 }}
          />
        ) : null}
        <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {storeTitle.toUpperCase()}
        </div>
      </div>
      <div style={{ flex: 1, display: 'flex', gap: 8, padding: 8, alignItems: 'center' }}>
        {src ? (
          <img src={src} alt={e.name} style={{ width: 56, height: 68, objectFit: 'cover', borderRadius: 4, border: '1px solid #d1d5db', flexShrink: 0 }} />
        ) : (
          <div style={{ width: 56, height: 68, borderRadius: 4, background: '#e0f2fe', color: ACCENT, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 800, flexShrink: 0 }}>
            {initials(e.name)}
          </div>
        )}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, lineHeight: 1.25 }}>{e.name}</div>
          <div style={{ margin: '3px 0' }}>
            <span style={{ fontSize: 8.5, fontWeight: 700, background: ACCENT, color: '#fff', borderRadius: 4, padding: '2px 6px', textTransform: 'capitalize' }}>{e.role || '—'}</span>
          </div>
          <div style={{ fontSize: 8.5, color: '#4b5563', fontFamily: 'monospace' }}>{e.employee_code || `#${e.id}`}</div>
          <div style={{ fontSize: 8.5, color: '#4b5563' }}>{e.branch || '—'}</div>
        </div>
      </div>
      <div style={{ background: '#0f172a', color: '#fff', fontSize: 8, fontWeight: 700, textAlign: 'center', padding: 3, letterSpacing: 2 }}>STAFF ID CARD</div>
    </div>
  );
}

function CardBack({ e, store }) {
  const qrValue = `EMP-${e.id}`;
  return (
    <div className="idcard">
      <div style={{ background: '#0f172a', color: '#fff', fontSize: 8.5, fontWeight: 800, textAlign: 'center', padding: '4px 0', letterSpacing: 1 }}>IDENTIFICATION CARD</div>
      <div style={{ flex: 1, display: 'flex', gap: 10, padding: 8, alignItems: 'center' }}>
        <div style={{ flexShrink: 0, border: '1px solid #d1d5db', padding: 3, borderRadius: 4, background: '#fff' }}>
          <QRCodeSVG value={qrValue} size={64} level="M" />
        </div>
        <div style={{ fontSize: 8.5, lineHeight: 1.6 }}>
          <div><strong>ID:</strong> <span style={{ fontFamily: 'monospace' }}>{qrValue}</span></div>
          <div><strong>Blood:</strong> {e.blood_group || '—'}</div>
          <div><strong>Emergency:</strong> <span style={{ fontFamily: 'monospace' }}>{e.emergency_contact || '—'}</span></div>
          <div><strong>Phone:</strong> <span style={{ fontFamily: 'monospace' }}>{e.phone || '—'}</span></div>
        </div>
      </div>
      <div style={{ fontSize: 7.5, color: '#6b7280', textAlign: 'center', padding: '0 8px 2px' }}>
        This card is the property of the organization. If found, please return it.
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '2px 10px 6px' }}>
        <div style={{ fontSize: 8, color: '#6b7280' }}>Authorized Sign</div>
        <div style={{ width: 90, borderBottom: '1px solid #111' }} />
      </div>
    </div>
  );
}

function StudentCardFront({ s, store }) {
  const src = s.photo_url ? assetUrl(s.photo_url) : null;
  const logo = store.school_logo || store.logo_url || store.logo;
  const schoolTitle = store.school_name || store.store_name || 'AL-JAMIA / ISLAMIC SCHOOL';

  return (
    <div className="idcard">
      {/* Top Brand Header */}
      <div style={{ background: '#0284c7', color: '#fff', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
        {logo ? (
          <img
            src={assetUrl(logo)}
            alt=""
            style={{ width: 22, height: 22, objectFit: 'contain', background: '#fff', borderRadius: 4, padding: 1 }}
          />
        ) : null}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 9.5, fontWeight: 900, letterSpacing: 0.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {schoolTitle.toUpperCase()}
          </div>
          {store.school_name_ur && (
            <div style={{ fontSize: 8.5, opacity: 0.9, lineHeight: 1 }} className="font-urdu">
              {store.school_name_ur}
            </div>
          )}
        </div>
      </div>

      {/* Main Student Info */}
      <div style={{ flex: 1, display: 'flex', gap: 8, padding: '7px 8px', alignItems: 'center' }}>
        {src ? (
          <img
            src={src}
            alt={s.full_name}
            style={{ width: 56, height: 68, objectFit: 'cover', borderRadius: 5, border: '1px solid #cbd5e1', flexShrink: 0 }}
          />
        ) : (
          <div
            style={{ width: 56, height: 68, borderRadius: 5, background: '#e0f2fe', color: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 900, flexShrink: 0, border: '1px dashed #38bdf8' }}
          >
            {initials(s.full_name)}
          </div>
        )}

        <div style={{ minWidth: 0, flex: 1, lineHeight: 1.35 }}>
          <div style={{ fontSize: 11.5, fontWeight: 900, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {s.full_name}
          </div>
          <div style={{ fontSize: 8.5, color: '#64748b' }}>
            S/O: <strong style={{ color: '#334155' }}>{s.father_name || '—'}</strong>
          </div>
          <div style={{ margin: '3px 0' }}>
            <span style={{ fontSize: 8, fontWeight: 800, background: '#e0f2fe', color: '#0369a1', borderRadius: 3, padding: '1.5px 5px', border: '1px solid #bae6fd' }}>
              Class {s.class_name || '—'} {s.class_section ? `(${s.class_section})` : ''}
            </span>
          </div>
          <div style={{ fontSize: 8.5, color: '#475569', fontFamily: 'monospace' }}>
            Adm: <strong>{s.admission_no}</strong> {s.roll_no ? `· Roll: ${s.roll_no}` : ''}
          </div>
          <div style={{ fontSize: 8, color: '#64748b' }}>
            Blood: <strong style={{ color: '#dc2626' }}>{s.blood_group || '—'}</strong>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div style={{ background: '#0f172a', color: '#fff', fontSize: 8, fontWeight: 800, textAlign: 'center', padding: 3, letterSpacing: 1.5 }}>
        STUDENT IDENTITY CARD
      </div>
    </div>
  );
}

function StudentCardBack({ s, store }) {
  const qrValue = `SCH-STU-${s.admission_no}`;
  return (
    <div className="idcard">
      <div style={{ background: '#0f172a', color: '#fff', fontSize: 8.5, fontWeight: 800, textAlign: 'center', padding: '4px 0', letterSpacing: 1 }}>
        STUDENT IDENTITY CARD
      </div>
      <div style={{ flex: 1, display: 'flex', gap: 8, padding: 8, alignItems: 'center' }}>
        <div style={{ flexShrink: 0, border: '1px solid #d1d5db', padding: 3, borderRadius: 4, background: '#fff' }}>
          <QRCodeSVG value={qrValue} size={62} level="M" />
        </div>
        <div style={{ fontSize: 8.5, lineHeight: 1.55, minWidth: 0 }}>
          <div><strong>Adm #:</strong> <span style={{ fontFamily: 'monospace' }}>{s.admission_no}</span></div>
          <div><strong>Blood:</strong> <span style={{ color: '#dc2626', fontWeight: 800 }}>{s.blood_group || '—'}</span></div>
          <div><strong>Guardian:</strong> <span style={{ fontFamily: 'monospace' }}>{s.guardian_phone || s.emergency_contact || '—'}</span></div>
          {s.address && (
            <div style={{ fontSize: 8, color: '#4b5563', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <strong>Address:</strong> {s.address}
            </div>
          )}
        </div>
      </div>
      <div style={{ fontSize: 7, color: '#64748b', textAlign: 'center', padding: '0 8px 2px', lineHeight: 1.2 }}>
        This card is official institute property. If found, please return to office helpline: {store.school_phone || store.store_phone || 'Institute Desk'}.
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '2px 10px 5px' }}>
        <div style={{ fontSize: 7.5, color: '#475569', fontWeight: 700 }}>
          {store.signatory_principal || 'Principal / صدر'}
        </div>
        <div style={{ width: 85, borderBottom: '1px solid #334155' }} />
      </div>
    </div>
  );
}

export default function IdCardsPrint() {
  const [params] = useSearchParams();
  const { t, lang } = useLang();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [store, setStore] = useState({});
  const [loading, setLoading] = useState(true);
  const cardType = params.get('type') || 'staff';
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const ids = useMemo(() => {
    const raw = params.get('ids') || '';
    return raw.split(',').map((x) => Number(x)).filter(Boolean);
  }, [params]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (cardType === 'student') {
          const [stuRes, cfg] = await Promise.all([
            api('/api/school/students').catch(() => ({ students: [] })),
            settingsApi.get().catch(() => ({})),
          ]);
          if (!alive) return;
          const list = stuRes.students || [];
          setItems(ids.length ? list.filter((s) => ids.includes(s.id)) : list);
          setStore(cfg || {});
        } else {
          const [emps, cfg] = await Promise.all([
            api('/api/employees'),
            settingsApi.get().catch(() => ({})),
          ]);
          if (!alive) return;
          const list = Array.isArray(emps) ? emps : emps?.data || [];
          setItems(ids.length ? list.filter((e) => ids.includes(e.id)) : list);
          setStore(cfg || {});
        }
      } catch (err) {
        if (!alive) return;
        if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Error');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [cardType, ids]); // eslint-disable-line react-hooks/exhaustive-deps

  // 10 faces per A4 page (2 cols × 5 rows)
  const faces = [];
  items.forEach((item) => {
    faces.push({ item, side: 'front' });
    faces.push({ item, side: 'back' });
  });
  const pages = [];
  for (let i = 0; i < faces.length; i += 10) pages.push(faces.slice(i, i + 10));

  return (
    <div id="print-root">
      <div className="print-toolbar">
        <div className="pt-title">
          {cardType === 'student' ? 'Student ID Cards' : t('idc.title')} · {items.length}
        </div>
        <div className="pt-actions">
          <button className="print-btn" onClick={() => window.history.back()}>
            <IconChevronLeft className="w-4 h-4" /> {t('vch.back')}
          </button>
          <button className="print-btn primary" onClick={() => window.print()}>
            <IconPrint className="w-4 h-4" /> {t('idc.print')}
          </button>
        </div>
      </div>

      <div className="print-preview-wrap">
        {loading ? (
          <div className="idcard-sheet"><p>…</p></div>
        ) : items.length === 0 ? (
          <div className="idcard-sheet">
            <p className={fontCls}>
              {cardType === 'student' ? 'No students selected for ID cards' : t('idc.noEmployeesHint')}
            </p>
          </div>
        ) : (
          pages.map((page, pi) => (
            <div key={pi} className={`idcard-sheet${pi < pages.length - 1 ? ' idcard-page-break' : ''}`}>
              <div className="idcard-grid">
                {page.map((f, fi) => (
                  <div key={fi} className="idcard-cell">
                    {cardType === 'student' ? (
                      f.side === 'front' ? (
                        <StudentCardFront s={f.item} store={store} />
                      ) : (
                        <StudentCardBack s={f.item} store={store} />
                      )
                    ) : (
                      f.side === 'front' ? (
                        <CardFront e={f.item} store={store} />
                      ) : (
                        <CardBack e={f.item} store={store} />
                      )
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
