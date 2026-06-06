import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/amusement-park'
  },
  
  redis: {
    uri: process.env.REDIS_URI || 'redis://localhost:6379'
  },
  
  jwt: {
    secret: process.env.JWT_SECRET || 'your-jwt-secret-key',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  },
  
  socket: {
    port: parseInt(process.env.SOCKET_IO_PORT || '3001', 10)
  },
  
  queue: {
    virtualQueueThreshold: parseInt(process.env.VIRTUAL_QUEUE_THRESHOLD || '30', 10),
    foodQueueThreshold: parseInt(process.env.FOOD_QUEUE_THRESHOLD || '15', 10)
  },
  
  cron: {
    reportTime: process.env.CRON_REPORT_TIME || '0 0 0 * * *'
  }
};
