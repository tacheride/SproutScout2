import { createServerBackup } from './backup.js';
import { loadConfig } from './config.js';

try {
  console.log(await createServerBackup(loadConfig()));
} catch (error) {
  console.error('Server backup failed.', error);
  process.exitCode = 1;
}
