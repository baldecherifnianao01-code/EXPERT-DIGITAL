/**
 * Utilitaires de hachage salé côté client via Web Crypto API (SHA-256).
 * Aucun mot de passe en clair n'est jamais enregistré dans la base locale.
 */

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSaltHex(length = 16): string {
  const arr = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i += 1) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(arr);
}

export async function hashPasscode(passcode: string, existingSalt?: string): Promise<{
  hash: string;
  salt: string;
}> {
  const salt = existingSalt || generateSaltHex(16);
  const input = `${salt}:${passcode}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return {
    hash: bytesToHex(new Uint8Array(digest)),
    salt,
  };
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPasscode(
  candidate: string,
  storedHash: string,
  storedSalt: string,
): Promise<boolean> {
  if (!storedHash || !storedSalt) return false;
  const { hash } = await hashPasscode(candidate, storedSalt);
  return timingSafeEqualHex(hash, storedHash);
}
