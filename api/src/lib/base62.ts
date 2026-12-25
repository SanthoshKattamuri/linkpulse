const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const BASE = BigInt(ALPHABET.length);

export function encodeBase62(num: bigint | number): string {
  let value = BigInt(num);
  if (value < 0n) {
    throw new Error("Base62 encoding requires a non-negative integer");
  }
  if (value === 0n) {
    return ALPHABET[0];
  }
  let encoded = "";
  while (value > 0n) {
    const remainder = Number(value % BASE);
    encoded = ALPHABET[remainder] + encoded;
    value /= BASE;
  }
  return encoded;
}

export function decodeBase62(str: string): bigint {
  let result = 0n;
  for (const ch of str) {
    const index = ALPHABET.indexOf(ch);
    if (index === -1) {
      throw new Error(`Invalid Base62 character: ${ch}`);
    }
    result = result * BASE + BigInt(index);
  }
  return result;
}
