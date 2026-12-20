// Business-date helpers.
//
// A shop's "today" is the calendar date in the shop's timezone (default
// Asia/Karachi), NOT the UTC date and NOT the server's local date. Sales
// stamped 00:30 PKT belong to that PKT day; using UTC put 00:00–05:00 PKT
// sales on "yesterday" (day-close guard, invoice dates, promo windows and
// reports all shifted).
//
// Pure module (no DB imports) so it is unit-testable. Tenant override: the
// tenant's `timezone` setting; saleService/dayclose/reports fetch it via
// businessTodayFor().

export const DEFAULT_TIMEZONE = 'Asia/Karachi';

const TZ_PATTERN = /^[A-Za-z][A-Za-z0-9_+\-/]*$/;

// Validate a timezone string before it is ever interpolated into SQL.
// Returns the timezone if Intl accepts it, else the default.
export function safeTimezone(tz) {
  const t = String(tz || '').trim();
  if (!t || !TZ_PATTERN.test(t)) return DEFAULT_TIMEZONE;
  try {
    // Throws RangeError for unknown IANA names.
    new Intl.DateTimeFormat('en-CA', { timeZone: t });
    return t;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

// YYYY-MM-DD for `date` (default: now) in the given timezone.
export function businessToday(timezone = DEFAULT_TIMEZONE, date = new Date()) {
  const tz = safeTimezone(timezone);
  // en-CA gives YYYY-MM-DD ordering with these options.
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// Tenant-aware variant: reads the tenant's `timezone` setting through a
// pg client ({query}) or the pooled query function.
export async function tenantTimezone(clientOrQuery, tenantId) {
  try {
    const q = clientOrQuery && clientOrQuery.query
      ? clientOrQuery.query.bind(clientOrQuery)
      : clientOrQuery;
    const r = await q(
      'SELECT value FROM settings WHERE tenant_id = $1 AND key = $2',
      [tenantId, 'timezone']
    );
    return safeTimezone(r.rows[0]?.value);
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export async function businessTodayFor(clientOrQuery, tenantId, date = new Date()) {
  return businessToday(await tenantTimezone(clientOrQuery, tenantId), date);
}

// SQL fragment: business date of a timestamptz column in a validated tz.
// `tz` MUST come from safeTimezone() — it is interpolated, never user-raw.
export function businessDateSql(column, tz) {
  return `(${column} AT TIME ZONE '${safeTimezone(tz)}')::date`;
}

// Add n calendar days to a YYYY-MM-DD key (pure UTC math on the key, so
// DST/timezone never shifts the result).
export function addDaysKey(dateKey, n) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(n || 0)));
  const p = (x) => String(x).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

// Whole calendar days from aKey to bKey (bKey − aKey). Khata ageing uses
// calendar days in the shop timezone: a debit at 23:00 PKT is 7 din old
// on the 7th following calendar day, not after 7×24h of wall clock.
export function calendarDaysBetween(aKey, bKey) {
  const toMs = (k) => {
    const [y, m, d] = String(k).split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toMs(bKey) - toMs(aKey)) / 86400000);
}
