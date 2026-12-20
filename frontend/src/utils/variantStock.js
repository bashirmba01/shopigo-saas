/**
 * Variant stock + weight-pricing helpers shared by POS and the offline
 * (SaaS fallback) sale engine.
 *
 * Invariant: when a product has variants, product.stock_qty is the SUM of
 * variant stock_qty values. Sales deduct from the sold variant; returns and
 * voids restore to the same variant.
 */

export function hasVariants(p) {
  return Array.isArray(p?.variants) && p.variants.length > 0;
}

export function variantStockTotal(p) {
  if (!hasVariants(p)) return Number(p?.stock_qty || 0) || 0;
  return p.variants.reduce((s, v) => s + (Number(v.stock_qty) || 0), 0);
}

/** Effective sellable stock: the variant's own stock when a variant is
 *  selected, otherwise the product total (variant sum when variants exist). */
export function effectiveStock(p, variant) {
  if (!p && !variant) return 0;
  if (variant) return Number(variant.stock_qty) || 0;
  return variantStockTotal(p);
}

export function findVariant(p, variantId) {
  if (!hasVariants(p) || !variantId) return null;
  return p.variants.find((v) => String(v.id) === String(variantId)) || null;
}

const round3 = (n) => Math.round(Number(n) * 1000) / 1000;

/**
 * Apply a sale deduction. Returns { ok, variants, stock_qty, error }.
 * Rejects when the variant (or product) stock is insufficient — a sale must
 * never oversell one size/color while another size still has stock.
 */
export function applyVariantSale(p, variantId, units) {
  const qty = round3(units);
  if (!(qty > 0)) return { ok: false, error: 'Invalid quantity' };
  if (hasVariants(p)) {
    const variant = findVariant(p, variantId);
    if (!variant) return { ok: false, error: 'Variant selection required' };
    const avail = Number(variant.stock_qty) || 0;
    if (qty > avail) {
      return { ok: false, error: `Only ${avail} available for ${variant.variant_name || 'this variant'}` };
    }
    const variants = p.variants.map((v) =>
      String(v.id) === String(variantId) ? { ...v, stock_qty: round3(avail - qty) } : v
    );
    return { ok: true, variants, stock_qty: variants.reduce((s, v) => s + (Number(v.stock_qty) || 0), 0) };
  }
  const avail = Number(p?.stock_qty || 0) || 0;
  if (qty > avail && !p?.is_service) {
    return { ok: false, error: `Only ${avail} available` };
  }
  return { ok: true, variants: p?.variants, stock_qty: Math.max(0, round3(avail - qty)) };
}

/** Restore stock for a return/void of a variant line. */
export function applyVariantReturn(p, variantId, units) {
  const qty = round3(units);
  if (hasVariants(p) && variantId) {
    const variant = findVariant(p, variantId);
    if (variant) {
      const variants = p.variants.map((v) =>
        String(v.id) === String(variantId)
          ? { ...v, stock_qty: round3((Number(v.stock_qty) || 0) + qty) }
          : v
      );
      return { variants, stock_qty: variants.reduce((s, v) => s + (Number(v.stock_qty) || 0), 0) };
    }
  }
  return { variants: p?.variants, stock_qty: round3((Number(p?.stock_qty || 0) || 0) + qty) };
}

/** Total cart quantity already committed to one product+variant across ALL
 *  cart lines (weight sales create one line per weight, so per-line checks
 *  alone can oversell a variant). */
export function cartVariantQty(cart, productId, variantId) {
  return (cart || []).reduce((s, l) => {
    if (String(l.product_id) !== String(productId)) return s;
    if (String(l.variant_id || '') !== String(variantId || '')) return s;
    return s + (Number(l.qty) || 0) * (Number(l.unit_multiplier) || 1);
  }, 0);
}

/** Weight pricing: line total for a scale sale, rounded to paisa. */
export function weightLineTotal(ratePerKg, kg) {
  return Math.round(Number(ratePerKg || 0) * Number(kg || 0) * 100) / 100;
}

/** Resolve a custom loose entry (grams / kg / rupees) to kilograms. */
export function resolveCustomKg({ grams, kg, rupees, ratePerKg } = {}) {
  if (Number(kg) > 0) return round3(kg);
  if (Number(grams) > 0) return round3(Number(grams) / 1000);
  if (Number(rupees) > 0 && Number(ratePerKg) > 0) return round3(Number(rupees) / Number(ratePerKg));
  return 0;
}

/** Per-variant low-stock rows for alerts: variants at/below min_stock. */
export function lowStockVariants(p) {
  if (!hasVariants(p)) return [];
  const min = Number(p.min_stock) || 0;
  return p.variants
    .filter((v) => (Number(v.stock_qty) || 0) <= min)
    .map((v) => ({
      product_id: p.id,
      product_name: p.name,
      variant_id: v.id,
      variant_name: v.variant_name || '',
      stock_qty: Number(v.stock_qty) || 0,
      min_stock: min,
    }));
}
