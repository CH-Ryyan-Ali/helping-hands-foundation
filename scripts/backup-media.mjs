#!/usr/bin/env node
/**
 * Full Backup Archiver (Database + Encrypted Credentials + Media Binaries)
 * Usage:
 *   node scripts/backup-media.mjs --url http://localhost:3000 --passcode <admin> --encrypt-key <passphrase> --out ./hhf-archive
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
  const outDir = path.resolve(args.out || `./hhf-backup-${new Date().toISOString().slice(0, 10)}`);

  if (!passcode) {
    console.error('Error: --passcode (or ADMIN_PASSCODE env var) is required.');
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
  const authHeaders = {
    Authorization: `Bearer ${loginData.access_token}`,
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };

  const backupRes = await fetch(`${baseUrl}/api/admin/backup`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      includeCredentials: Boolean(encryptKey),
      passphrase: encryptKey,
    }),
  });
  const backupJson = await backupRes.json();
  if (!backupRes.ok) {
    console.error('Backup export failed:', backupJson.error || backupRes.status);
    process.exit(1);
  }

  const manifestRes = await fetch(`${baseUrl}/api/admin/backup/media-manifest`, {
    headers: authHeaders,
  });
  const manifest = await manifestRes.json();
  if (!manifestRes.ok) {
    console.error('Media manifest export failed:', manifest.error || manifestRes.status);
    process.exit(1);
  }

  const filesDir = path.join(outDir, 'files');
  fs.mkdirSync(filesDir, { recursive: true });

  const downloadedAssets = [];
  for (const asset of manifest.assets || []) {
    const fileRes = await fetch(asset.downloadUrl, {
      headers: asset.provider === 'local' ? authHeaders : undefined,
    });
    if (!fileRes.ok) {
      throw new Error(`Failed downloading media ${asset.id} (${asset.originalName}): ${fileRes.status}`);
    }
    const buf = Buffer.from(await fileRes.arrayBuffer());
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    if (asset.sha256 && asset.sha256 !== sha256) {
      throw new Error(`SHA-256 mismatch for media asset ${asset.id}`);
    }
    const ext = path.extname(asset.originalName || '') || '.bin';
    const localName = `${asset.id}${ext}`;
    fs.writeFileSync(path.join(filesDir, localName), buf);
    downloadedAssets.push({
      id: asset.id,
      fileId: asset.fileId,
      url: asset.url,
      visibility: asset.visibility,
      mimeType: asset.mimeType,
      originalName: asset.originalName,
      byteSize: buf.length,
      sha256,
      archiveFile: `files/${localName}`,
    });
  }

  fs.writeFileSync(path.join(outDir, 'backup-db.json'), JSON.stringify(backupJson, null, 2));
  fs.writeFileSync(
    path.join(outDir, 'media-manifest.json'),
    JSON.stringify({ ...manifest, assets: downloadedAssets }, null, 2),
  );

  console.log(
    `Backup complete -> ${outDir} (version ${backupJson.version}, ${downloadedAssets.length} media binary files archived)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
