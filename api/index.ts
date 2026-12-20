import { handle } from 'hono/vercel';
import { apiApp } from '../server/app.ts';
import { assertProductionAuthConfig } from '../server/auth.ts';
import { assertProductionStorageConfig } from '../server/repository.ts';

const vercelHandler = handle(apiApp);

const fetchHandler = async (req: Request): Promise<Response> => {
  try {
    assertProductionAuthConfig();
    assertProductionStorageConfig();
    return await vercelHandler(req);
  } catch (err) {
    console.error(
      '[vercel-api] Unhandled error:',
      err instanceof Error ? err.message : 'Unknown error',
    );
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
};

export default {
  fetch: fetchHandler,
};
