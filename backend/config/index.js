import { modelSettings } from '../../agent/providers/modelSettings.js';

export const config = {
  port: Number(process.env.PORT) || 7500,
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:4399',
  dataDir: process.env.DATA_DIR || new URL('../data/', import.meta.url).pathname,
  llm: modelSettings(),
  logLevel: process.env.LOG_LEVEL || 'info',
};

export default config;
