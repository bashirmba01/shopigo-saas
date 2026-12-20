/**
 * Serial / IMEI sale validation shared by POS and the sale engines.
 * A track_serial product must sell exactly one serial per unit: every
 * cart line for it carries one serial, qty stays 1, and a serial can
 * never be sold twice.
 */

export function validateSaleSerials(items, { serialRegistry = [], soldSerials = new Set(), productsById = {} } = {}) {
  const soldSet = soldSerials instanceof Set ? soldSerials : new Set(soldSerials || []);
  const seen = new Set();
  for (const it of items || []) {
    const prod = productsById[it.product_id] || it._product || null;
    const trackSerial = Boolean(it.track_serial ?? prod?.track_serial);
    const serial = String(it.serial_no || '').trim();
    if (trackSerial) {
      if (!serial) {
        return { ok: false, error: `Serial / IMEI required for ${prod?.name || it.name || 'this item'}` };
      }
      if (Number(it.qty || 1) !== 1) {
        return { ok: false, error: `Serial-tracked items sell one unit per line: ${prod?.name || it.name || 'item'}` };
      }
    }
    if (serial) {
      if (seen.has(serial)) return { ok: false, error: `Duplicate serial number in this sale: ${serial}` };
      seen.add(serial);
      if (soldSet.has(serial)) return { ok: false, error: `Serial number already sold: ${serial}` };
      const reg = serialRegistry.find((s) => String(s.serial_no) === serial);
      if (reg && reg.status && reg.status !== 'in_stock') {
        return { ok: false, error: `Serial number already sold: ${serial}` };
      }
      if (reg && it.product_id && String(reg.product_id) !== String(it.product_id)) {
        return { ok: false, error: `Serial ${serial} belongs to a different product` };
      }
    }
  }
  return { ok: true };
}

/** Cart lines that still need a serial before checkout can complete. */
export function cartLinesMissingSerial(cart) {
  return (cart || []).filter((l) => l.track_serial && !String(l.serial_no || '').trim());
}

export function cartSerialIssues(cart) {
  const missing = cartLinesMissingSerial(cart);
  if (missing.length) return { ok: false, error: `Serial / IMEI required for ${missing[0].name}` };
  const seen = new Set();
  for (const l of cart || []) {
    const s = String(l.serial_no || '').trim();
    if (!s) continue;
    if (seen.has(s)) return { ok: false, error: `Duplicate serial number in cart: ${s}` };
    seen.add(s);
    if (l.track_serial && Number(l.qty || 1) !== 1) {
      return { ok: false, error: `Serial-tracked items sell one unit per line: ${l.name}` };
    }
  }
  return { ok: true };
}
