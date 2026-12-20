import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

/**
 * AES-256-GCM with a random 96-bit nonce per message.
 * Layout: version (1) | nonce (12) | tag (16) | ciphertext.
 * `context` is bound as additional authenticated data, so a value encrypted for one
 * purpose or one user cannot be swapped into another row.
 */
export function seal(key: Buffer, plaintext: string, context: string): Buffer {
	const nonce = randomBytes(NONCE_BYTES);
	const cipher = createCipheriv('aes-256-gcm', key, nonce);
	cipher.setAAD(Buffer.from(context, 'utf8'));
	const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
	return Buffer.concat([Buffer.from([VERSION]), nonce, cipher.getAuthTag(), body]);
}

export function open(key: Buffer, sealed: Uint8Array, context: string): string {
	const buf = Buffer.from(sealed);
	if (buf.length < 1 + NONCE_BYTES + TAG_BYTES || buf[0] !== VERSION) {
		throw new Error('Sealed value is malformed');
	}
	const nonce = buf.subarray(1, 1 + NONCE_BYTES);
	const tag = buf.subarray(1 + NONCE_BYTES, 1 + NONCE_BYTES + TAG_BYTES);
	const body = buf.subarray(1 + NONCE_BYTES + TAG_BYTES);
	const decipher = createDecipheriv('aes-256-gcm', key, nonce);
	decipher.setAAD(Buffer.from(context, 'utf8'));
	decipher.setAuthTag(tag);
	return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
}

/** URL-safe random token with `bytes` bytes of entropy. */
export function randomToken(bytes = 32): string {
	return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
	return createHash('sha256').update(value).digest('base64url');
}

/** Keyed hash for values stored as lookup keys (session ids), so a database leak does not reveal them. */
export function keyedHash(key: Buffer, value: string): string {
	return createHmac('sha256', key).update(value).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

/** PKCE S256 challenge for a verifier (RFC 7636). */
export function pkceChallenge(verifier: string): string {
	return sha256(verifier);
}
