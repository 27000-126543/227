import { startServer } from './app';
import logger from './utils/logger';

startServer().catch((error) => {
  logger.error('Failed to start application:', error);
  process.exit(1);
});
