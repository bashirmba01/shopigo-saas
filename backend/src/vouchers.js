// Payment voucher numbering: PV-YYYYMMDD-#### per tenant per day.
// Race-safe: increments a per-(tenant, day) row inside the caller's
// transaction via INSERT ... ON CONFLICT ... RETURNING.
import { todayKey } from './saleService.js';

export async function nextVoucherNo(client, tenantId) {
  const day = todayKey().replace(/-/g, ''); // compact YYYYMMDD like INV- numbers
  const r = await client.query(
    `INSERT INTO voucher_sequences (tenant_id, day, seq)
     VALUES ($1, $2, 1)
     ON CONFLICT (tenant_id, day)
     DO UPDATE SET seq = voucher_sequences.seq + 1
     RETURNING seq`,
    [tenantId, day]
  );
  const seq = Number(r.rows[0].seq);
  return `PV-${day}-${String(seq).padStart(4, '0')}`;
}
