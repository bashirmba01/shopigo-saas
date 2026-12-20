// Counter PIN format: 4–6 digits (matches the PIN-login keypad).
export function validPinFormat(pin) {
  return /^\d{4,6}$/.test(String(pin ?? ''));
}
