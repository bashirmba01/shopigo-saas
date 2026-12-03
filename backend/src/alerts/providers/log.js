// log provider: dev/testing provider. Never touches the network —
// the message is just marked sent (the body is already stored in the
// message_queue row, which is what the log page + QA read).
export async function sendLogAlert(/* to, body, cfg */) {
  return { ok: true, provider: 'log' };
}
