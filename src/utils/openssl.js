const { execFile } = require('child_process');
const crypto = require('crypto');

/**
 * Execute the OpenSSL binary safely without a shell.
 */
function runOpenSsl(args, input = undefined) {
  return new Promise((resolve, reject) => {
    const child = execFile('openssl', args, { maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        return reject(new Error(`OpenSSL error: ${stderr || err.message}`));
      }
      resolve(stdout.trim());
    });
    if (input !== undefined) {
      child.stdin.write(input);
      child.stdin.end();
    }
  });
}

/**
 * Parse OpenSSL dgst output: "(stdin)= <hex>" or "SHA2-256(stdin)= <hex>"
 */
function extractDigestHex(output) {
  const parts = output.split('=');
  return (parts[parts.length - 1] || '').trim().toLowerCase();
}

/**
 * Generate a 256-bit cryptographically strong private SHA key using OpenSSL.
 */
async function generatePrivateShaKey() {
  return runOpenSsl(['rand', '-hex', '32']);
}

/**
 * Compute SHA-256 digest of a message using OpenSSL CLI.
 */
async function sha256OpenSsl(message) {
  const output = await runOpenSsl(['dgst', '-sha256', '-r'], message);
  // Output format with -r: "<hex> *stdin"
  const hex = output.split(/\s+/)[0]?.trim().toLowerCase();
  if (!hex || hex.length !== 64) {
    return extractDigestHex(output);
  }
  return hex;
}

/**
 * Compute HMAC-SHA256 using OpenSSL CLI with the user's private SHA key.
 */
async function hmacSha256OpenSsl(key, message) {
  const output = await runOpenSsl(['dgst', '-sha256', '-hmac', key], message);
  return extractDigestHex(output);
}

/**
 * Generate a dynamic slot QR hash with OpenSSL HMAC-SHA256.
 */
async function generateSlotQrHash({ privateKey, slotId, date, time, timestamp, issuerEmail }) {
  const canonical = `${issuerEmail.toLowerCase()}|${slotId}|${date}|${time}|${timestamp}`;
  return hmacSha256OpenSsl(privateKey, canonical);
}

/**
 * Generate user scan proof hash: SHA-256(email:timestamp:sessionKey) using OpenSSL.
 * Matches frontend Web Crypto SHA-256 computation so scanner can verify client-side + server-side.
 */
async function generateUserScanHash({ email, timestamp, key }) {
  const payload = `${email.toLowerCase()}:${timestamp}:${key}`;
  return sha256OpenSsl(payload);
}

/**
 * Derive a short-lived scan key fingerprint from the user's OpenSSL private SHA key.
 * Returned to the authenticated owner upon login so the PWA can compute SHA-256(email:timestamp:scanKey).
 */
async function deriveScanKey(privateShaKey, email) {
  return hmacSha256OpenSsl(privateShaKey, `scan-key:${email.toLowerCase()}`);
}

/**
 * Timing-safe hex string comparison.
 */
function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Check OpenSSL version for health/diagnostics.
 */
async function getOpenSslVersion() {
  try {
    return await runOpenSsl(['version']);
  } catch {
    return 'unavailable';
  }
}

module.exports = {
  generatePrivateShaKey,
  sha256OpenSsl,
  hmacSha256OpenSsl,
  generateSlotQrHash,
  generateUserScanHash,
  deriveScanKey,
  safeEqualHex,
  getOpenSslVersion,
};

