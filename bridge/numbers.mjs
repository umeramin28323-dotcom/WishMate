export function normalize(raw) {
  let n = raw.replace(/[\s()-]/g, '').replace(/^00/, '+')
  if (/^03\d{9}$/.test(n)) n = '+92' + n.slice(1)
  if (/^923\d{9}$/.test(n)) n = '+' + n
  if (n.startsWith('+92')) return /^\+923\d{9}$/.test(n) ? n : null
  return /^\+[1-9]\d{7,14}$/.test(n) ? n : null
}

export async function askNumber(input, label, other) {
  for (;;) {
    const n = normalize(await input.question(label + ' (03XXXXXXXXX or +country code and full number): '))
    if (!n) console.log('Enter the complete mobile number. A country code alone is incomplete.')
    else if (n === other) console.log('Enter a different number for the recipient.')
    else return n
  }
}
