import pino from 'pino';
import type { ServerConfig } from './config.js';

export function createLogger(config: ServerConfig) {
  return pino({ level: config.LOG_LEVEL, base: { service: 'sproutscout-server' } });
}
