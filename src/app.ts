import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { createServer } from 'http';
import cron from 'node-cron';

import { config } from './config';
import { errorHandler, notFound } from './middleware/errorHandler';
import logger from './utils/logger';
import { connectDatabase } from './db/connection';
import { seedDatabase } from './db/seed';
import { initSocket } from './services/socketService';
import { generateDailyReport } from './services/reportService';
import { generateDailySchedule } from './services/schedulingService';
import routes from './routes';

const app = express();
const httpServer = createServer(app);

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  morgan('combined', {
    stream: {
      write: (message) => logger.info(message.trim())
    }
  })
);

app.use('/api/v1', routes);

app.use(notFound);
app.use(errorHandler);

initSocket(httpServer);

const setupCronJobs = (): void => {
  cron.schedule('0 0 0 * * *', async () => {
    try {
      logger.info('Starting daily report generation...');
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      await generateDailyReport(yesterday);
      logger.info('Daily report generated successfully');
    } catch (error) {
      logger.error('Error in daily report cron job:', error);
    }
  });

  cron.schedule('0 0 20 * * *', async () => {
    try {
      logger.info('Starting schedule generation for tomorrow...');
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      await generateDailySchedule(tomorrow);
      logger.info('Tomorrow schedule generated successfully');
    } catch (error) {
      logger.error('Error in schedule generation cron job:', error);
    }
  });

  logger.info('Cron jobs initialized');
};

const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();
    await seedDatabase();

    setupCronJobs();

    httpServer.listen(config.port, () => {
      logger.info(`Server running on port ${config.port}`);
      logger.info(`Environment: ${config.nodeEnv}`);
      logger.info(`Health check: http://localhost:${config.port}/api/v1/health`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully...');
  process.exit(0);
});

process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully...');
  process.exit(0);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

export { app, httpServer, startServer };
