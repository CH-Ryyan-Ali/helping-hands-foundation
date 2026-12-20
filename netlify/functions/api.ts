import { handle } from 'hono/netlify';
import { apiApp } from '../../server/app.ts';
import { assertProductionAuthConfig } from '../../server/auth.ts';
import { assertProductionStorageConfig } from '../../server/repository.ts';

assertProductionAuthConfig();
assertProductionStorageConfig();

const netlifyHandler = handle(apiApp);

export default async function handler(req: Request, context: unknown) {
  try {
    assertProductionAuthConfig();
    assertProductionStorageConfig();
    return await netlifyHandler(req, context as Parameters<typeof netlifyHandler>[1]);
  } catch (err) {
    console.error('[netlify-api] Unhandled error:', err instanceof Error ? err.message : 'Unknown error');
    return new Response(
      JSON.stringify({ error: 'An unexpected error occurred. Please try again.' }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'DENY',
          'Cache-Control': 'no-store',
        },
      },
    );
  }
}
