import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { config } from '../config';
import logger from '../utils/logger';

let mongoServer: MongoMemoryServer | null = null;

export const connectDatabase = async (): Promise<void> => {
  try {
    let mongoUri = config.mongodb.uri;
    let useMemoryDb = false;

    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 3000 });
      logger.info('MongoDB connected successfully (local instance)');
      return;
    } catch (error) {
      logger.warn('Local MongoDB not available, starting in-memory MongoDB...');
      useMemoryDb = true;
    }

    if (useMemoryDb) {
      mongoServer = await MongoMemoryServer.create({
        instance: {
          port: 27017,
          dbName: 'amusement-park'
        }
      });
      mongoUri = mongoServer.getUri();
      logger.info(`In-memory MongoDB started at: ${mongoUri}`);
      
      await mongoose.connect(mongoUri);
      logger.info('MongoDB connected successfully (in-memory)');
    }
  } catch (error) {
    logger.error('MongoDB connection error:', error);
    throw error;
  }
};

export const disconnectDatabase = async (): Promise<void> => {
  try {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
      mongoServer = null;
      logger.info('In-memory MongoDB stopped');
    }
    logger.info('MongoDB disconnected successfully');
  } catch (error) {
    logger.error('MongoDB disconnection error:', error);
  }
};

mongoose.connection.on('disconnected', () => {
  logger.warn('MongoDB disconnected');
});

mongoose.connection.on('reconnected', () => {
  logger.info('MongoDB reconnected');
});

mongoose.connection.on('error', (error) => {
  logger.error('MongoDB error:', error);
});
