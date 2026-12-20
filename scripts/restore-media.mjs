#!/usr/bin/env node
/**
 * Staged Disaster-Recovery Restore Utility (DB + Media Binaries)
 * Usage:
 *   node scripts/restore-media.mjs --url http://localhost:3000 --passcode <admin> --dir ./hhf-backup --encrypt-key <passphrase> --mode verify|execute
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

function parseArgs() {
  const args = process.argv.slice(2);
  const out = {};
  for (let i = 0; i < args.length; i += 2) {
    if (args[i]?.startsWith('--')) {
      out[args[i].slice(2)] = args[i + 1];
    }
  }
  return out;
}

async function main() {
  const args = parseArgs();
  const baseUrl = (args.url || 'http://localhost:3000').replace(/\/+$/, '');
  const passcode = args.passcode || process.env.ADMIN_PASSCODE;
  const encryptKey = args['encrypt-key'] || '';
  const mode = args.mode || 'verify';
  const dir = path.resolve(args.dir || '');

  if (!dir || !fs.existsSync(path.join(dir, 'backup-db.json'))) {
    console.error('Error: --dir pointing to an archive containing backup-db.json is required.');
    process.exit(1);
  }
  const dbBackup = JSON.parse(fs.readFileSync(path.join(dir, 'backup-db.json'), 'utf8'));
  const manifestPath = path.join(dir, 'media-manifest.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : { assets: [] };

  // Step 1: Verify local archive integrity & SHA-256 of every archived media file
  for (const asset of manifest.assets || []) {
    const filePath = path.join(dir, asset.archiveFile);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing archived file: ${asset.archiveFile}`);
    }
    const buf = fs.readFileSync(filePath);
    const actualHash = crypto.createHash('sha256').update(buf).digest('hex');
    if (asset.sha256 && asset.sha256 !== actualHash) {
      throw new Error(`Corrupted archive file ${asset.archiveFile} (SHA-256 mismatch)`);
    }
  }

  if (mode === 'verify') {
    console.log(
      `Archive verified OK (${dbBackup.data?.volunteers?.length || 0} volunteers, ${
        manifest.assets?.length || 0
      } media binaries). Re-run with --mode execute to restore.`,
    );
    return;
  }

  if (!passcode) {
    console.error('Error: --passcode is required for --mode execute.');
    process.exit(1);
  }

  const loginRes = await fetch(`${baseUrl}/api/auth/admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ passcode }),
  });
  const loginData = await loginRes.json();
  if (!loginRes.ok || !loginData.access_token) {
    console.error('Admin authentication failed:', loginData.error || loginRes.status);
    process.exit(1);
  }
  const token = loginData.access_token;

  // Step 2: Re-upload media files into active target storage & build oldUrl -> newUrl map
  const mediaRemap = {};
  for (const asset of manifest.assets || []) {
    const buf = fs.readFileSync(path.join(dir, asset.archiveFile));
    const form = new FormData();
    form.append(
      'file',
      new Blob([buf], { type: asset.mimeType || 'image/jpeg' }),
      asset.originalName || 'asset.bin',
    );
    form.append('visibility', asset.visibility || 'public');
    const upRes = await fetch(`${baseUrl}/api/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: form,
    });
    const upJson = await upRes.json();
    if (!upRes.ok || !upJson.url) {
      throw new Error(`Failed uploading archived file ${asset.archiveFile}: ${upJson.error}`);
    }
    mediaRemap[asset.url] = upJson.url;
    mediaRemap[`/api/media/${asset.id}`] = upJson.url;
  }

  // Step 3: Execute transactional DB restore with mediaRemap and optional credential decryption
  const restoreRes = await fetch(`${baseUrl}/api/admin/restore`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      ...dbBackup,
      passphrase: encryptKey,
      mediaRemap,
    }),
  });
  const restoreJson = await restoreRes.json();
  if (!restoreRes.ok) {
    console.error('Restore failed:', restoreJson.error || restoreRes.status);
    process.exit(1);
  }

  console.log('Restore completed cleanly:', JSON.stringify(restoreJson, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
