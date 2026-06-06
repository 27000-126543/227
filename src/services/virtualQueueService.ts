import { v4 as uuidv4 } from 'uuid';
import VirtualQueue from '../models/VirtualQueue';
import Attraction from '../models/Attraction';
import Queue from '../models/Queue';
import Park from '../models/Park';
import { config } from '../config';
import logger from '../utils/logger';
import { emitToVisitor, emitQueueUpdate, emitToZone } from './socketService';

export const checkAndEnableVirtualQueue = async (attractionId: string): Promise<boolean> => {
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

    if (!currentQueue) {
      logger.debug(`No active queue found for attraction ${attractionId}`);
      return false;
    }

    const queueLength = currentQueue.currentLength;
    const estimatedWait = currentQueue.estimatedWaitTime;
    
    const shouldEnable = estimatedWait >= threshold || queueLength >= Math.round(attraction.throughput * 1.5);

    if (shouldEnable && !attraction.isVirtualQueueEnabled) {
      attraction.isVirtualQueueEnabled = true;
      await attraction.save();

      let virtualQueue = await VirtualQueue.findOne({ attractionId });
      
      if (!virtualQueue) {
        const timeWindows = generateTimeWindows(attraction);
        const totalCapacity = timeWindows.reduce((sum, w) => sum + w.capacity, 0);

        virtualQueue = new VirtualQueue({
          attractionId,
          isEnabled: true,
          totalCapacity,
          bookingWindowMinutes: 30,
          timeWindows
        });

        await virtualQueue.save();
        logger.info(`Created new virtual queue for attraction ${attraction.name} with ${timeWindows.length} time windows`);
      } else {
        virtualQueue.isEnabled = true;
        
        const now = new Date();
        const existingFutureWindows = virtualQueue.timeWindows.filter(
          (w) => w.endTime > now
        );

        if (existingFutureWindows.length < 5) {
          const newWindows = generateTimeWindows(attraction);
          virtualQueue.timeWindows = newWindows;
          virtualQueue.totalCapacity = newWindows.reduce((sum, w) => sum + w.capacity, 0);
        }

        await virtualQueue.save();
        logger.info(`Re-enabled virtual queue for attraction ${attraction.name}`);
      }

      emitQueueUpdate(attractionId, {
        type: 'virtual_queue_enabled',
        attractionId,
        attractionName: attraction.name,
        message: `${attraction.name} 已开启虚拟排队，您可以预约时段减少等待`,
        availableWindows: virtualQueue.timeWindows.filter((w) => !w.isFull && w.startTime > new Date()).length
      });

      emitToZone(attraction.zone, 'virtual_queue_announcement', {
        attractionId,
        attractionName: attraction.name,
        zone: attraction.zone,
        currentWaitTime: estimatedWait,
        message: `为减少您的等待时间，${attraction.name} 已开放虚拟排队预约`
      });

      return true;
    }

    if (!shouldEnable && attraction.isVirtualQueueEnabled) {
      if (estimatedWait < threshold * 0.6) {
        attraction.isVirtualQueueEnabled = false;
        await attraction.save();

        const virtualQueue = await VirtualQueue.findOne({ attractionId });
        if (virtualQueue) {
          virtualQueue.isEnabled = false;
          await virtualQueue.save();
        }

        emitQueueUpdate(attractionId, {
          type: 'virtual_queue_disabled',
          attractionId,
          attractionName: attraction.name,
          message: `${attraction.name} 虚拟排队已关闭，当前排队时间正常`
        });

        logger.info(`Virtual queue disabled for attraction ${attraction.name}`);
      }
    }

    return shouldEnable;
  } catch (error) {
    logger.error('Error checking virtual queue status:', error);
    throw error;
  }
};

const generateTimeWindows = (attraction: any): any[] => {
  const windows: any[] = [];
  const now = new Date();
  
  const operatingStartHour = 9;
  const operatingEndHour = 21;
  const windowDurationMinutes = 30;
  
  const startOfDay = new Date(now);
  startOfDay.setHours(operatingStartHour, 0, 0, 0);
  
  const endOfDay = new Date(now);
  endOfDay.setHours(operatingEndHour, 0, 0, 0);

  let currentWindowStart = new Date(Math.max(now.getTime(), startOfDay.getTime()));
  currentWindowStart = roundUpToNextWindow(currentWindowStart, windowDurationMinutes);

  const baseCapacity = Math.max(4, Math.round(attraction.throughput * 0.6));

  while (currentWindowStart < endOfDay) {
    const windowEnd = new Date(currentWindowStart);
    windowEnd.setMinutes(windowEnd.getMinutes() + windowDurationMinutes);

    const hour = currentWindowStart.getHours();
    let capacityMultiplier = 1;

    if (hour >= 11 && hour <= 14) {
      capacityMultiplier = 1.3;
    } else if (hour >= 16 && hour <= 18) {
      capacityMultiplier = 1.2;
    } else if (hour >= 9 && hour <= 10) {
      capacityMultiplier = 0.8;
    }

    const windowCapacity = Math.max(4, Math.round(baseCapacity * capacityMultiplier));

    windows.push({
      id: uuidv4(),
      startTime: new Date(currentWindowStart),
      endTime: windowEnd,
      capacity: windowCapacity,
      booked: 0,
      isFull: false
    });

    currentWindowStart = new Date(windowEnd);
  }

  return windows;
};

const roundUpToNextWindow = (date: Date, windowMinutes: number): Date => {
  const rounded = new Date(date);
  const minutes = rounded.getMinutes();
  const remainder = minutes % windowMinutes;
  
  if (remainder !== 0) {
    rounded.setMinutes(minutes + (windowMinutes - remainder), 0, 0);
  } else {
    rounded.setSeconds(0, 0);
  }
  
  return rounded;
};

export const bookVirtualQueue = async (
  visitorId: string,
  ticketNumber: string,
  attractionId: string,
  timeWindowId: string,
  partySize: number = 1
): Promise<any> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction) {
      throw new Error('Attraction not found');
    }

    const virtualQueue = await VirtualQueue.findOne({ attractionId, isEnabled: true });
    if (!virtualQueue) {
      throw new Error('虚拟排队暂未开放，请稍后再试或直接现场排队');
    }

    const timeWindow = virtualQueue.timeWindows.find((w) => w.id === timeWindowId);
    if (!timeWindow) {
      throw new Error('所选时段不存在');
    }

    const now = new Date();
    if (timeWindow.startTime <= now) {
      throw new Error('所选时段已过期，请选择其他时段');
    }

    const remainingCapacity = timeWindow.capacity - timeWindow.booked;
    if (remainingCapacity <= 0) {
      throw new Error('该时段已约满，请选择其他时段');
    }

    if (partySize > remainingCapacity) {
      throw new Error(`该时段仅剩 ${remainingCapacity} 个名额，请减少人数或选择其他时段`);
    }

    const activeBooking = virtualQueue.bookings.find(
      (b) => 
        b.visitorId.toString() === visitorId && 
        (b.status === 'booked' || b.status === 'checked_in')
    );

    if (activeBooking) {
      throw new Error('您已有该项目的有效预约，请先取消或使用后再预约');
    }

    const sameTimeBooking = virtualQueue.bookings.find(
      (b) =>
        b.visitorId.toString() === visitorId &&
        b.status === 'booked' &&
        timeWindow.startTime < b.endTime &&
        timeWindow.endTime > b.startTime
    );

    if (sameTimeBooking) {
      throw new Error('您在该时段已有其他预约');
    }

    const booking = {
      visitorId,
      ticketNumber,
      timeWindowId,
      startTime: new Date(timeWindow.startTime),
      endTime: new Date(timeWindow.endTime),
      partySize,
      status: 'booked' as const,
      bookedAt: new Date()
    };

    virtualQueue.bookings.push(booking as any);
    timeWindow.booked += partySize;
    timeWindow.isFull = timeWindow.booked >= timeWindow.capacity;

    await virtualQueue.save();

    const queuePosition = Math.round((timeWindow.booked / timeWindow.capacity) * 100);

    emitToVisitor(visitorId, 'virtual_queue_booking_confirmed', {
      attractionId,
      attractionName: attraction.name,
      timeWindowId,
      startTime: timeWindow.startTime,
      endTime: timeWindow.endTime,
      partySize,
      queuePosition,
      message: `您已成功预约 ${attraction.name}，请在 ${formatTime(timeWindow.startTime)} - ${formatTime(timeWindow.endTime)} 之间前往`
    });

    const remainingAfterBooking = timeWindow.capacity - timeWindow.booked;
    if (remainingAfterBooking <= Math.ceil(timeWindow.capacity * 0.2)) {
      emitQueueUpdate(attractionId, {
        type: 'time_window_filling',
        attractionId,
        timeWindowId,
        remaining: remainingAfterBooking,
        message: `${formatTime(timeWindow.startTime)} 时段即将约满`
      });
    }

    logger.info(
      `Virtual queue booking created: visitor=${visitorId}, ` +
      `attraction=${attraction.name}, timeWindow=${formatTime(timeWindow.startTime)}, partySize=${partySize}`
    );

    return {
      ...booking,
      attractionName: attraction.name,
      remainingCapacity: timeWindow.capacity - timeWindow.booked
    };
  } catch (error) {
    logger.error('Error booking virtual queue:', error);
    throw error;
  }
};

const formatTime = (date: Date): string => {
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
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
      throw new Error('未找到有效的预约记录');
    }

    const booking = virtualQueue.bookings[bookingIndex];
    const timeWindow = virtualQueue.timeWindows.find((w) => w.id === booking.timeWindowId);

    if (!timeWindow) {
      throw new Error('预约时段不存在');
    }

    const now = new Date();
    const timeUntilStart = booking.startTime.getTime() - now.getTime();
    const minutesUntilStart = timeUntilStart / (1000 * 60);

    if (minutesUntilStart < 10) {
      throw new Error('距离预约开始不足10分钟，无法取消');
    }

    booking.status = 'cancelled';
    booking.cancellationReason = reason || '用户主动取消';

    timeWindow.booked = Math.max(0, timeWindow.booked - booking.partySize);
    timeWindow.isFull = timeWindow.booked >= timeWindow.capacity;

    await virtualQueue.save();

    emitToVisitor(visitorId, 'virtual_queue_booking_cancelled', {
      attractionId,
      timeWindowId: booking.timeWindowId,
      cancelledAt: new Date(),
      message: '预约已成功取消'
    });

    if (timeWindow.booked < timeWindow.capacity) {
      emitQueueUpdate(attractionId, {
        type: 'time_window_available',
        attractionId,
        timeWindowId: timeWindow.id,
        available: timeWindow.capacity - timeWindow.booked,
        startTime: timeWindow.startTime
      });
    }

    logger.info(`Virtual queue booking cancelled: visitor=${visitorId}, attraction=${attractionId}`);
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
    const bookingCutoff = new Date(now.getTime() + 5 * 60000);

    return virtualQueue.timeWindows
      .filter((w) => w.startTime > bookingCutoff)
      .map((w) => ({
        id: w.id,
        startTime: w.startTime,
        endTime: w.endTime,
        capacity: w.capacity,
        booked: w.booked,
        available: Math.max(0, w.capacity - w.booked),
        isFull: w.isFull,
        percentage: Math.round((w.booked / w.capacity) * 100)
      }))
      .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
  } catch (error) {
    logger.error('Error getting available time windows:', error);
    throw error;
  }
};

export const checkInVirtualQueue = async (
  visitorId: string,
  attractionId: string
): Promise<{ boardingPosition: number; estimatedWait: number }> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction) {
      throw new Error('Attraction not found');
    }

    const virtualQueue = await VirtualQueue.findOne({ attractionId });
    if (!virtualQueue) {
      throw new Error('Virtual queue not found');
    }

    const booking = virtualQueue.bookings.find(
      (b) => b.visitorId.toString() === visitorId && b.status === 'booked'
    );

    if (!booking) {
      throw new Error('未找到有效的预约记录');
    }

    const now = new Date();
    const windowStart = new Date(booking.startTime);
    const windowEnd = new Date(booking.endTime);

    const earlyCheckInAllowed = new Date(windowStart.getTime() - 10 * 60000);
    const lateCheckInAllowed = new Date(windowEnd.getTime() + 5 * 60000);

    if (now < earlyCheckInAllowed) {
      throw new Error(`太早了！请在 ${formatTime(windowStart)} 前10分钟内再来签到`);
    }

    if (now > lateCheckInAllowed) {
      booking.status = 'no_show';
      await virtualQueue.save();
      throw new Error('已过签到时间，预约已失效');
    }

    booking.status = 'checked_in';
    booking.checkedInAt = now;

    const bookingCheckedInAt = booking.checkedInAt || now;
    const checkedInBefore = virtualQueue.bookings.filter(
      (b) => 
        b.status === 'checked_in' && 
        b.timeWindowId === booking.timeWindowId &&
        b.checkedInAt &&
        b.checkedInAt < bookingCheckedInAt
    ).length;

    const boardingPosition = checkedInBefore + 1;
    const estimatedWait = Math.round(boardingPosition * (attraction.duration / attraction.capacity) * 1.2);

    await virtualQueue.save();

    emitToVisitor(visitorId, 'virtual_queue_checked_in', {
      attractionId,
      attractionName: attraction.name,
      checkedInAt: now,
      boardingPosition,
      estimatedWait,
      message: `签到成功！您是第 ${boardingPosition} 位，预计等待 ${estimatedWait} 分钟`
    });

    logger.info(`Visitor ${visitorId} checked in to virtual queue for ${attraction.name}, position: ${boardingPosition}`);

    return { boardingPosition, estimatedWait };
  } catch (error) {
    logger.error('Error checking in to virtual queue:', error);
    throw error;
  }
};

export const refreshTimeWindowsIfNeeded = async (attractionId: string): Promise<void> => {
  try {
    const virtualQueue = await VirtualQueue.findOne({ attractionId, isEnabled: true });
    if (!virtualQueue) return;

    const now = new Date();
    const futureWindows = virtualQueue.timeWindows.filter((w) => w.endTime > now);

    if (futureWindows.length < 3) {
      const attraction = await Attraction.findById(attractionId);
      if (attraction) {
        const newWindows = generateTimeWindows(attraction);
        virtualQueue.timeWindows = newWindows;
        virtualQueue.totalCapacity = newWindows.reduce((sum, w) => sum + w.capacity, 0);
        await virtualQueue.save();
        logger.info(`Refreshed time windows for attraction ${attractionId}`);
      }
    }
  } catch (error) {
    logger.error('Error refreshing time windows:', error);
  }
};
