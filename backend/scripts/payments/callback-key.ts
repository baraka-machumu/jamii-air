// Makes Kidili's callback key pair (tracker P0.3; security doc SP-09, SP-10): RSA 3072. The gateway
// wraps each callback's AES key with the public key; only the API, with the private key, opens it.
//
//   npm run payments:callback-key -- <directory> <kid>
//
// Writes <directory>/jamii_callback_<kid>_private.pem (mode 0400 — run it on the host, as the user
// the API reads secrets as) and <directory>/jamii_callback_<kid>_public.pem, and prints what to give
// the gateway team: the public key and the kid. The private key never leaves the host and never goes
// into git, an image or a chat. Then set JAMII_CALLBACK_KID and JAMII_CALLBACK_PRIVATE_KEY_FILE; when
// rotating, move the old pair to JAMII_CALLBACK_PREVIOUS_KID / _PREVIOUS_PRIVATE_KEY_FILE until the
// gateway has switched to the new key.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [dir, kid] = process.argv.slice(2);
if (!dir || !kid || !/^[A-Za-z0-9._-]{3,64}$/.test(kid)) {
  console.error('Usage: npm run payments:callback-key -- <directory> <kid>   (kid: 3–64 letters, digits, . _ -)');
  process.exit(1);
}

const out = resolve(dir);
mkdirSync(out, { recursive: true });
const privatePath = join(out, `jamii_callback_${kid}_private.pem`);
const publicPath = join(out, `jamii_callback_${kid}_public.pem`);
if (existsSync(privatePath) || existsSync(publicPath)) {
  console.error(`${privatePath} or its public key already exists: choose a new kid (keys are never overwritten).`);
  process.exit(1);
}

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 3072,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
writeFileSync(privatePath, privateKey, { mode: 0o400 });
chmodSync(privatePath, 0o400); // where the file system honours it (Linux hosts)
writeFileSync(publicPath, publicKey, { mode: 0o444 });

const fingerprint = createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
console.log(`Private key (keep on this host only): ${privatePath}`);
console.log(`Public key: ${publicPath}`);
console.log(`\nGive the gateway team the public key below, the kid "${kid}" and its fingerprint ${fingerprint}:\n`);
console.log(publicKey);
console.log('Then set on the host:');
console.log(`  JAMII_CALLBACK_KID=${kid}`);
console.log(`  JAMII_CALLBACK_PRIVATE_KEY_FILE=${privatePath}`);
