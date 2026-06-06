import { Request, Response, NextFunction } from 'express';
import {
  checkAndEnableVirtualQueue,
  bookVirtualQueue,
  cancelVirtualQueueBooking,
  getAvailableTimeWindows,
  checkInVirtualQueue
} from '../services/virtualQueueService';
import Queue from '../models/Queue';

export const joinQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { attractionId, visitorId, ticketNumber, isVIP } = req.body;

    let queue = await Queue.findOne({
      attractionId,
      type: 'normal',
      isActive: true
    });

    if (!queue) {
      queue = new Queue({
        attractionId,
        type: 'normal',
        entries: [],
        currentLength: 0,
        estimatedWaitTime: 0
      });
    }

    const position = queue.currentLength + 1;
    const estimatedWaitTime = position * 2;

    queue.entries.push({
      visitorId,
      ticketNumber,
      joinedAt: new Date(),
      estimatedWaitTime,
      position,
      isVIP: isVIP || false,
      status: 'waiting'
    });

    queue.currentLength += 1;
    queue.estimatedWaitTime = Math.round(queue.currentLength * 2);
    queue.lastUpdated = new Date();

    await queue.save();

    await checkAndEnableVirtualQueue(attractionId);

    res.status(200).json({
      success: true,
      data: {
        position,
        estimatedWaitTime,
        queueId: queue._id
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getQueueStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { attractionId } = req.params;

    const queue = await Queue.findOne({
      attractionId,
      type: 'normal',
      isActive: true
    });

    res.status(200).json({
      success: true,
      data: queue || {
        currentLength: 0,
        estimatedWaitTime: 0,
        entries: []
      }
    });
  } catch (error) {
    next(error);
  }
};

export const bookVirtualQueueSlot = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { visitorId, ticketNumber, attractionId, timeWindowId, partySize } = req.body;

    const booking = await bookVirtualQueue(
      visitorId,
      ticketNumber,
      attractionId,
      timeWindowId,
      partySize
    );

    res.status(200).json({
      success: true,
      data: booking
    });
  } catch (error) {
    next(error);
  }
};

export const cancelVirtualBooking = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { visitorId, attractionId } = req.params;
    const { reason } = req.body;

    await cancelVirtualQueueBooking(visitorId, attractionId, reason);

    res.status(200).json({
      success: true,
      message: 'Booking cancelled successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const getAvailableSlots = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { attractionId } = req.params;

    const timeWindows = await getAvailableTimeWindows(attractionId);

    res.status(200).json({
      success: true,
      data: timeWindows
    });
  } catch (error) {
    next(error);
  }
};

export const checkInVirtualQueueSlot = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { visitorId, attractionId } = req.body;

    await checkInVirtualQueue(visitorId, attractionId);

    res.status(200).json({
      success: true,
      message: 'Checked in successfully'
    });
  } catch (error) {
    next(error);
  }
};
