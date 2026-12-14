import { resolve } from 'node:path';
import { startServer } from './index.js';

process.env.PORT = '3001';
process.env.DATA_DIR ??= resolve('../../data/dev');
process.env.MIGRATIONS_DIR = resolve('migrations');
process.env.WEB_DIST_DIR = resolve('../web/public');
export const developmentServer = startServer('127.0.0.1');
