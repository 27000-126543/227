import { v4 as uuidv4 } from 'uuid';
import VirtualQueue from '../models/VirtualQueue';
import Attraction from '../models/Attraction';
import Queue from '../models/Queue';
import { config } from '../config';
import logger from '../utils/logger';
import { emitToVisitor, emitQueueUpdate } from './socketService';

export const checkAndEnableVirtualQueue = async (attractionId: string): Promise<void> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction) {
      throw new Error('Attraction not found');
    }

    const threshold = attraction.virtualQueueThreshold || config.queue.virtualQueueThreshold;
    const currentQueue = await Queue.findOne({
      attractionId,
      type: 'normal',
      isActive: true
    });

    if (currentQueue && currentQueue.estimatedWaitTime >= threshold && !attraction.isVirtualQueueEnabled) {
      attraction.isVirtualQueueEnabled = true;
      await attraction.save();

      let virtualQueue = await VirtualQueue.findOne({ attractionId });
      if (!virtualQueue) {
        virtualQueue = new VirtualQueue({
          attractionId,
          isEnabled: true,
          totalCapacity: Math.round(attraction.throughput * 8),
          bookingWindowMinutes: 30,
          timeWindows: generateTimeWindows(attraction)
        });
        await virtualQueue.save();
      } else {
        virtualQueue.isEnabled = true;
        virtualQueue.timeWindows = generateTimeWindows(attraction);
        await virtualQueue.save();
      }

      logger.info(`Virtual queue enabled for attraction ${attraction.name}`);

      emitQueueUpdate(attractionId, {
        type: 'virtual_queue_enabled',
        attractionId,
        attractionName: attraction.name
      });
    }
  } catch (error) {
    logger.error('Error checking virtual queue status:', error);
    throw error;
  }
};

const generateTimeWindows = (attraction: any): any[] => {
  const windows = [];
  const now = new Date();
  const startHour = 9;
  const endHour = 21;
  const windowDuration = 30;

  for (let hour = startHour; hour < endHour; hour++) {
    for (let minute = 0; minute < 60; minute += windowDuration) {
      const startTime = new Date(now);
      startTime.setHours(hour, minute, 0, 0);

      if (startTime > now) {
        const endTime = new Date(startTime);
        endTime.setMinutes(endTime.getMinutes() + windowDuration);

        windows.push({
          id: uuidv4(),
          startTime,
          endTime,
          capacity: Math.round(attraction.throughput * 0.5),
          booked: 0,
          isFull: false
        });
      }
    }
  }

  return windows;
};

export const bookVirtualQueue = async (
  visitorId: string,
  ticketNumber: string,
  attractionId: string,
  timeWindowId: string,
  partySize: number = 1
): Promise<any> => {
  try {
    const virtualQueue = await VirtualQueue.findOne({ attractionId, isEnabled: true });
    if (!virtualQueue) {
      throw new Error('Virtual queue not available for this attraction');
    }

    const timeWindow = virtualQueue.timeWindows.find((w) => w.id === timeWindowId);
    if (!timeWindow) {
      throw new Error('Time window not found');
    }

    if (timeWindow.isFull || timeWindow.booked + partySize > timeWindow.capacity) {
      throw new Error('Selected time window is full');
    }

    const existingBooking = virtualQueue.bookings.find(
      (b) => b.visitorId.toString() === visitorId && b.status === 'booked'
    );
    if (existingBooking) {
      throw new Error('You already have an active booking for this attraction');
    }

    const booking = {
      visitorId,
      ticketNumber,
      timeWindowId,
      startTime: timeWindow.startTime,
      endTime: timeWindow.endTime,
      partySize,
      status: 'booked',
      bookedAt: new Date()
    };

    virtualQueue.bookings.push(booking as any);
    timeWindow.booked += partySize;

    if (timeWindow.booked >= timeWindow.capacity) {
      timeWindow.isFull = true;
    }

    await virtualQueue.save();

    emitToVisitor(visitorId, 'virtual_queue_booking_confirmed', {
      attractionId,
      timeWindowId,
      startTime: timeWindow.startTime,
      endTime: timeWindow.endTime,
      partySize
    });

    logger.info(`Virtual queue booking created for visitor ${visitorId} at attraction ${attractionId}`);

    return booking;
  } catch (error) {
    logger.error('Error booking virtual queue:', error);
    throw error;
  }
};

export const cancelVirtualQueueBooking = async (
  visitorId: string,
  attractionId: string,
  reason?: string
): Promise<void> => {
  try {
    const virtualQueue = await VirtualQueue.findOne({ attractionId });
    if (!virtualQueue) {
      throw new Error('Virtual queue not found');
    }

    const bookingIndex = virtualQueue.bookings.findIndex(
      (b) => b.visitorId.toString() === visitorId && b.status === 'booked'
    );

    if (bookingIndex === -1) {
      throw new Error('Active booking not found');
    }

    const booking = virtualQueue.bookings[bookingIndex];
    booking.status = 'cancelled';
    booking.cancellationReason = reason;

    const timeWindow = virtualQueue.timeWindows.find((w) => w.id === booking.timeWindowId);
    if (timeWindow) {
      timeWindow.booked = Math.max(0, timeWindow.booked - booking.partySize);
      timeWindow.isFull = timeWindow.booked >= timeWindow.capacity;
    }

    await virtualQueue.save();

    emitToVisitor(visitorId, 'virtual_queue_booking_cancelled', {
      attractionId,
      timeWindowId: booking.timeWindowId
    });

    logger.info(`Virtual queue booking cancelled for visitor ${visitorId}`);
  } catch (error) {
    logger.error('Error cancelling virtual queue booking:', error);
    throw error;
  }
};

export const getAvailableTimeWindows = async (attractionId: string): Promise<any[]> => {
  try {
    const virtualQueue = await VirtualQueue.findOne({ attractionId, isEnabled: true });
    if (!virtualQueue) {
      return [];
    }

    const now = new Date();
    return virtualQueue.timeWindows
      .filter((w) => w.startTime > now && !w.isFull)
      .map((w) => ({
        id: w.id,
        startTime: w.startTime,
        endTime: w.endTime,
        capacity: w.capacity,
        available: w.capacity - w.booked
      }));
  } catch (error) {
    logger.error('Error getting available time windows:', error);
    throw error;
  }
};

export const checkInVirtualQueue = async (
  visitorId: string,
  attractionId: string
): Promise<void> => {
  try {
    const virtualQueue = await VirtualQueue.findOne({ attractionId });
    if (!virtualQueue) {
      throw new Error('Virtual queue not found');
    }

    const booking = virtualQueue.bookings.find(
      (b) => b.visitorId.toString() === visitorId && b.status === 'booked'
    );

    if (!booking) {
      throw new Error('Booking not found');
    }

    const now = new Date();
    const windowStart = new Date(booking.startTime);
    const windowEnd = new Date(booking.endTime);

    if (now < windowStart || now > windowEnd) {
      throw new Error('Not within check-in window');
    }

    booking.status = 'checked_in';
    booking.checkedInAt = now;

    await virtualQueue.save();

    emitToVisitor(visitorId, 'virtual_queue_checked_in', {
      attractionId,
      checkedInAt: now
    });

    logger.info(`Visitor ${visitorId} checked in to virtual queue for attraction ${attractionId}`);
  } catch (error) {
    logger.error('Error checking in to virtual queue:', error);
    throw error;
  }
};
