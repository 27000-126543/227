import { Server as HTTPServer } from 'http';
import { Server, Socket } from 'socket.io';
import logger from '../utils/logger';

let io: Server;

export const initSocket = (httpServer: HTTPServer): Server => {
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket: Socket) => {
    logger.info(`Client connected: ${socket.id}`);

    socket.on('join_visitor', (visitorId: string) => {
      socket.join(`visitor:${visitorId}`);
      logger.info(`Visitor ${visitorId} joined`);
    });

    socket.on('join_staff', (staffId: string) => {
      socket.join(`staff:${staffId}`);
      logger.info(`Staff ${staffId} joined`);
    });

    socket.on('join_zone', (zone: string) => {
      socket.join(`zone:${zone}`);
      logger.info(`Client ${socket.id} joined zone ${zone}`);
    });

    socket.on('disconnect', () => {
      logger.info(`Client disconnected: ${socket.id}`);
    });
  });

  return io;
};

export const getIO = (): Server => {
  if (!io) {
    throw new Error('Socket.io not initialized');
  }
  return io;
};

export const emitToVisitor = (visitorId: string, event: string, data: unknown): void => {
  getIO().to(`visitor:${visitorId}`).emit(event, data);
  logger.debug(`Emitted ${event} to visitor ${visitorId}`);
};

export const emitToStaff = (staffId: string, event: string, data: unknown): void => {
  getIO().to(`staff:${staffId}`).emit(event, data);
  logger.debug(`Emitted ${event} to staff ${staffId}`);
};

export const emitToZone = (zone: string, event: string, data: unknown): void => {
  getIO().to(`zone:${zone}`).emit(event, data);
  logger.debug(`Emitted ${event} to zone ${zone}`);
};

export const emitToAll = (event: string, data: unknown): void => {
  getIO().emit(event, data);
  logger.debug(`Emitted ${event} to all clients`);
};

export const emitQueueUpdate = (attractionId: string, data: unknown): void => {
  getIO().to(`attraction:${attractionId}`).emit('queue_update', data);
};

export const emitAlert = (alert: unknown): void => {
  getIO().emit('alert', alert);
};
