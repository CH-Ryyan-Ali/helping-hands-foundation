#!/usr/bin/env tsx
/**
 * Safe Neon PostgreSQL initialization & verification utility.
 * Reads DATABASE_URL from backend .env / process.env without logging credentials.
 *
 * Usage:
 *   npm run db:init
 *   npm run db:init -- --migrate-local
 */
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { getRepository } from '../server/repository.ts';

dotenv.config({ quiet: true });

function maskHost(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return u.hostname || 'unknown-host';
  } catch {
    return 'invalid-url-format';
  }
}

async function main() {
  const migrateLocal = process.argv.includes('--migrate-local');
  const dbUrl = process.env.DATABASE_URL?.trim() || '';

  if (!dbUrl || !/^postgres(ql)?:\/\//i.test(dbUrl)) {
    console.error(
      'DATABASE_URL is not set (or does not start with postgres:// / postgresql://). Add it to your local .env file and re-run.',
    );
    process.exit(1);
  }

  const host = maskHost(dbUrl);
  const repo = getRepository();
  await repo.init();

  if (migrateLocal) {
    const localDbPath = path.resolve(process.cwd(), 'data', 'db.json');
    if (!fs.existsSync(localDbPath)) {
      console.error('No local data/db.json found to migrate.');
      process.exit(1);
    }
    const raw = JSON.parse(fs.readFileSync(localDbPath, 'utf8'));
    const snapshotId = await repo.savePreRestoreSnapshot('pre-local-migration');
    const result = await repo.restoreFromBackup(
      {
        settings: raw.settings,
        focusAreas: Array.isArray(raw.focusAreas) ? raw.focusAreas : [],
        projects: Array.isArray(raw.projects) ? raw.projects : [],
        team: Array.isArray(raw.team) ? raw.team : [],
        partners: Array.isArray(raw.partners) ? raw.partners : [],
        volunteers: Array.isArray(raw.volunteers) ? raw.volunteers : [],
        nextVolunteerNumber:
          typeof raw.nextVolunteerNumber === 'number' ? raw.nextVolunteerNumber : 1,
        inquiries: Array.isArray(raw.inquiries) ? raw.inquiries : [],
        activityLogs: Array.isArray(raw.activityLogs) ? raw.activityLogs : [],
        mediaAssets: Array.isArray(raw.mediaAssets) ? raw.mediaAssets : [],
        users: Array.isArray(raw.users) ? raw.users : undefined,
        adminPasscodeOverrideHash: raw.adminPasscodeOverrideHash ?? null,
        tokenValidAfter: typeof raw.tokenValidAfter === 'number' ? raw.tokenValidAfter : 0,
      },
      {
        actorEmail: 'cli@helpinghands.org.pk',
        action: 'Migrated local JSON database into PostgreSQL',
        category: 'backup',
        target: host,
        details: `Snapshot: ${snapshotId}`,
      },
    );
    console.log(
      `Local data migrated cleanly (volunteers: ${result.counts.volunteers}, inquiries: ${result.counts.inquiries}, projects: ${result.counts.projects}).`,
    );
  }

  const state = await repo.exportFullState();
  console.log(
    JSON.stringify(
      {
        ok: true,
        host,
        storage: repo.kind,
        counts: {
          focusAreas: state.focusAreas.length,
          projects: state.projects.length,
          team: state.team.length,
          partners: state.partners.length,
          volunteers: state.volunteers.length,
          inquiries: state.inquiries.length,
          users: state.users.length,
        },
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : 'Database initialization failed.';
  console.error('Neon check failed:', msg.replace(/postgres(ql)?:\/\/\S+/gi, '[REDACTED_URL]'));
  process.exit(1);
});
