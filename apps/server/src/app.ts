import { readFile, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { Hono, type Context } from 'hono';
import type { Logger } from 'pino';
import { localForecastService } from './weather.js';
import type { ServerConfig } from './config.js';
import { addOwnerAuth, type Database } from './owner-auth.js';
import { addGardenSync } from './garden-sync.js';

const contentTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

interface CatalogAsset {
  content: Buffer;
  gzip: Buffer;
  etag: string;
  gzipEtag: string;
}

interface CatalogDocument {
  version: string;
  plants: Array<{ slug: string }>;
  relations: Array<{ plantId: string; otherPlantId: string | null }>;
}

export function createApp(config: ServerConfig, logger: Logger, database?: Database) {
  const app = new Hono();
  const webRoot = resolve(
    config.WEB_DIST_DIR ?? fileURLToPath(new URL('../../web/dist', import.meta.url)),
  );
  const catalogRoot = resolve(webRoot, 'catalog');
  const catalogFileCache = new Map<string, CatalogAsset>();
  let fullCatalogPromise: Promise<CatalogDocument> | undefined;

  const loadCatalogAsset = async (filename: string): Promise<CatalogAsset> => {
    if (!catalogFileCache.has(filename)) {
      const content = await readFile(resolve(catalogRoot, filename));
      const digest = createHash('sha256').update(content).digest('hex');
      catalogFileCache.set(filename, {
        content,
        gzip: gzipSync(content),
        etag: `"${digest}"`,
        gzipEtag: `"${digest}-gzip"`,
      });
    }
    return catalogFileCache.get(filename)!;
  };
  const respondWithCatalog = async (context: Context, filename: string) => {
    try {
      const asset = await loadCatalogAsset(filename);
      const compressed = context.req.header('accept-encoding')?.includes('gzip') ?? false;
      const etag = compressed ? asset.gzipEtag : asset.etag;
      context.header('Content-Type', 'application/json; charset=utf-8');
      context.header('ETag', etag);
      context.header('Vary', 'Accept-Encoding');
      context.header('Cache-Control', 'no-cache');
      if (context.req.header('if-none-match') === etag) return context.body(null, 304);
      if (compressed) context.header('Content-Encoding', 'gzip');
      return context.body(new Uint8Array(compressed ? asset.gzip : asset.content), 200);
    } catch {
      return context.json({ error: 'Catalog is not built yet.' }, 503);
    }
  };

  app.use('*', async (context, next) => {
    const startedAt = performance.now();
    await next();
    logger.info(
      {
        method: context.req.method,
        path: context.req.path,
        status: context.res.status,
        durationMs: Math.round(performance.now() - startedAt),
      },
      'request completed',
    );
  });

  app.get('/healthz', (context) => context.json({ status: 'ok' }));

  if (database) addGardenSync(app, database, addOwnerAuth(app, database, config));

  const forecast = localForecastService(config);
  app.post('/api/weather/forecast', async (context) => {
    context.header('Cache-Control', 'no-store');
    if (!config.WEATHER_ENABLED) return context.json({ error: 'Weather disabled' }, 403);
    if (context.req.header('content-type')?.split(';')[0] !== 'application/json')
      return context.json({ error: 'Expected JSON' }, 415);
    const data = await forecast(await context.req.json().catch(() => null));
    return data ? context.json(data) : context.json({ error: 'Forecast unavailable' }, 503);
  });

  app.get('/api/catalog/version', async (context) => {
    try {
      const index = JSON.parse((await loadCatalogAsset('search-index.json')).content.toString());
      return context.json({ version: index.version, plantCount: index.count });
    } catch {
      return context.json({ error: 'Catalog is not built yet.' }, 503);
    }
  });
  app.get('/api/catalog/full', (context) => respondWithCatalog(context, 'catalog.json'));
  app.get('/api/catalog/index', (context) => respondWithCatalog(context, 'search-index.json'));
  app.get('/api/catalog/plants/:slug', async (context) => {
    try {
      fullCatalogPromise ??= readFile(resolve(catalogRoot, 'catalog.json'), 'utf8').then(
        (text) => JSON.parse(text) as CatalogDocument,
      );
      const catalog = await fullCatalogPromise;
      const plant = catalog.plants.find((entry) => entry.slug === context.req.param('slug'));
      if (!plant) return context.json({ error: 'Plant not found.' }, 404);
      const relations = catalog.relations.filter(
        (relation) => relation.plantId === plant.slug || relation.otherPlantId === plant.slug,
      );
      const body = JSON.stringify({ version: catalog.version, plant, relations });
      const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
      context.header('ETag', etag);
      context.header('Cache-Control', 'no-cache');
      if (context.req.header('if-none-match') === etag) return context.body(null, 304);
      return context.json({ version: catalog.version, plant, relations });
    } catch {
      return context.json({ error: 'Catalog is not built yet.' }, 503);
    }
  });

  app.get('*', async (context) => {
    const pathname = new URL(context.req.url).pathname;
    let requestedPath = resolve(webRoot, `.${decodeURIComponent(pathname)}`);
    const relativePath = relative(webRoot, requestedPath);
    if (relativePath.startsWith(`..${sep}`) || relativePath === '..' || isAbsolute(relativePath)) {
      return context.notFound();
    }

    try {
      const fileStats = await stat(requestedPath);
      if (fileStats.isDirectory()) requestedPath = resolve(requestedPath, 'index.html');
      const body = await readFile(requestedPath);
      const extension = extname(requestedPath).toLowerCase();
      const filename = requestedPath.slice(requestedPath.lastIndexOf(sep) + 1);
      const hashedAsset = /[.-][a-z\d_-]{8,}\./i.test(filename);
      context.header('Content-Type', contentTypes[extension] ?? 'application/octet-stream');
      context.header(
        'Cache-Control',
        hashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
      return context.body(body);
    } catch {
      if (pathname === '/' || !extname(pathname)) {
        try {
          const body = await readFile(resolve(webRoot, 'index.html'));
          context.header('Content-Type', 'text/html; charset=utf-8');
          context.header('Cache-Control', 'no-cache');
          return context.body(body);
        } catch {
          return context.text('Web build is not available.', 503);
        }
      }
      return context.notFound();
    }
  });

  app.onError((error, context) => {
    logger.error({ err: error, path: context.req.path }, 'request failed');
    return context.json({ error: 'Internal server error' }, 500);
  });

  return app;
}
