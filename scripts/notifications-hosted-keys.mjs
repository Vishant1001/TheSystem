#!/usr/bin/env node
/**
 * HOSTED go-live (Phase 2.5, N8; docs/notifications-go-live.md): generates the
 * production Web Push secrets into ONE file that lives OUTSIDE the repo.
 *
 *   npm run notifications:hosted-keys -- "C:\Users\<you>\keys"
 *
 * Writes <folder>\the-system-push-secrets.env with VAPID_KEYS (the private
 * key is in it), VAPID_SUBJECT (edit it: your contact) and DISPATCH_SECRET,
 * for `npx supabase secrets set --env-file`. Prints only the PUBLIC key, which
 * goes into Vercel as VITE_VAPID_PUBLIC_KEY.
 *
 * It contacts nothing, never prints a secret, refuses a folder inside the
 * repo, and never overwrites an existing file (new keys would silently
 * invalidate every browser's subscription).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { applicationServerKey, functionEnvFile, generatePushSecrets } from './push-secrets.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const FILE_NAME = 'the-system-push-secrets.env';

function fail(message) {
  console.error(`\nnotifications:hosted-keys: ${message}\n`);
  process.exit(1);
}

const folder = process.argv[2];
if (folder === undefined || !isAbsolute(folder)) {
  fail('give the absolute path of a folder outside the repo, e.g. "C:\\Users\\<you>\\keys".');
}
if (!relative(ROOT, resolve(folder)).startsWith('..')) {
  fail('that folder is inside the repo. Secrets live outside it (Phase 2.5 hard rule).');
}
const file = resolve(folder, FILE_NAME);
if (existsSync(file)) {
  fail(
    `${file} already exists. Keep using it: new keys would invalidate every subscribed browser. ` +
      'To rotate on purpose, move the old file away first.',
  );
}

mkdirSync(folder, { recursive: true });
const secrets = generatePushSecrets();
writeFileSync(
  file,
  functionEnvFile(
    '# THE SYSTEM - hosted Web Push secrets. Never commit, never share. Back it up.',
    secrets,
    'mailto:CHANGE-ME@example.com',
  ),
  { encoding: 'utf8', flag: 'wx' },
);

console.log(`\nWrote ${file}`);
console.log('  Edit VAPID_SUBJECT in it: mailto: + an address the push services may contact.');
console.log('  DISPATCH_SECRET in it is also the Vault secret notifications_dispatch_secret.');
console.log('\nPublic key for Vercel (VITE_VAPID_PUBLIC_KEY, safe to publish):\n');
console.log(`  ${applicationServerKey(secrets.vapidKeys)}\n`);
