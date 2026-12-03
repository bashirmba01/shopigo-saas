// Small number-to-words for amounts with Pakistani (lakh/crore) and International (million/billion) support.
// amountToWords(12345) -> "Rupees Twelve Thousand Three Hundred Forty-Five Only" (or "Dollars ... Only")
const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function twoDigits(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return TENS[t] + (o ? `-${ONES[o]}` : '');
}

function threeDigits(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  let out = '';
  if (h) out += `${ONES[h]} Hundred`;
  if (r) out += (out ? ' ' : '') + twoDigits(r);
  return out;
}

export function numberToWords(n, isInternational = false) {
  let num = Math.floor(Math.abs(Number(n) || 0));
  if (num === 0) return 'Zero';
  const parts = [];

  if (isInternational) {
    const billion = Math.floor(num / 1000000000);
    num %= 1000000000;
    const million = Math.floor(num / 1000000);
    num %= 1000000;
    const thousand = Math.floor(num / 1000);
    num %= 1000;
    if (billion) parts.push(`${threeDigits(billion)} Billion`);
    if (million) parts.push(`${threeDigits(million)} Million`);
    if (thousand) parts.push(`${threeDigits(thousand)} Thousand`);
    if (num) parts.push(threeDigits(num));
  } else {
    const crore = Math.floor(num / 10000000);
    num %= 10000000;
    const lakh = Math.floor(num / 100000);
    num %= 100000;
    const thousand = Math.floor(num / 1000);
    num %= 1000;
    if (crore) parts.push(`${threeDigits(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (num) parts.push(threeDigits(num));
  }
  return parts.join(' ');
}

export function amountToWords(n, currencyName) {
  let curr = currencyName;
  let isIntl = false;
  if (!curr) {
    try {
      const code = localStorage.getItem('shopigo_currency') || 'PKR';
      if (code === 'USD' || code === '$') { curr = 'Dollars'; isIntl = true; }
      else if (code === 'EUR' || code === '€') { curr = 'Euros'; isIntl = true; }
      else if (code === 'GBP' || code === '£') { curr = 'Pounds'; isIntl = true; }
      else if (code === 'AED') { curr = 'Dirhams'; isIntl = true; }
      else if (code === 'SAR') { curr = 'Riyals'; isIntl = true; }
      else { curr = 'Rupees'; isIntl = false; }
    } catch {
      curr = 'Rupees';
    }
  } else {
    isIntl = curr !== 'Rupees' && curr !== 'Rs' && curr !== 'PKR';
  }
  return `${curr} ${numberToWords(n, isIntl)} Only`;
}
