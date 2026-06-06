import Queue from '../models/Queue';
import Attraction from '../models/Attraction';
import WorkOrder from '../models/WorkOrder';
import Employee from '../models/Employee';
import { config } from '../config';
import logger from '../utils/logger';
import { emitToStaff, emitToZone } from './socketService';
import { EmployeeRole } from '../types';

export const checkFoodQueueAndDispatch = async (attractionId: string): Promise<void> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction || attraction.type !== 'food') {
      return;
    }

    const queue = await Queue.findOne({
      attractionId,
      type: 'normal',
      isActive: true
    });

    if (!queue) {
      return;
    }

    const threshold = config.queue.foodQueueThreshold;

    if (queue.estimatedWaitTime >= threshold) {
      logger.info(`Food queue at ${attraction.name} exceeds threshold: ${queue.estimatedWaitTime}min`);

      const availableStaff = await Employee.find({
        role: EmployeeRole.FOOD_SERVICE,
        status: 'active',
        'currentLocation.zone': attraction.zone
      });

      const nearbyIdleStaff = availableStaff.filter(
        (s) => !s.currentAssignment || s.currentLocation?.attractionId !== attractionId
      );

      const workOrder = new WorkOrder({
        type: 'staff_reallocation',
        priority: queue.estimatedWaitTime >= threshold * 1.5 ? 'high' : 'medium',
        title: `餐饮点排队过长 - ${attraction.name}`,
        description: `${attraction.name} 当前排队时间 ${queue.estimatedWaitTime} 分钟，需要增加服务窗口`,
        sourceZone: attraction.zone,
        targetZone: attraction.zone,
        targetAttractionId: attractionId,
        requiredRole: EmployeeRole.FOOD_SERVICE,
        requiredCount: Math.min(3, Math.ceil(queue.estimatedWaitTime / 10)),
        assignedEmployees: nearbyIdleStaff.slice(0, 2).map((s) => s._id),
        status: 'pending',
        createdBy: 'system',
        queueWaitTime: queue.estimatedWaitTime
      });

      await workOrder.save();

      nearbyIdleStaff.forEach((staff) => {
        emitToStaff(staff._id.toString(), 'new_work_order', {
          workOrderId: workOrder._id,
          title: workOrder.title,
          priority: workOrder.priority
        });
      });

      emitToZone(attraction.zone, 'staff_dispatched', {
        attractionId,
        attractionName: attraction.name,
        waitTime: queue.estimatedWaitTime,
        dispatchedCount: workOrder.assignedEmployees.length
      });

      logger.info(`Work order created for food queue at ${attraction.name}`);
    }
  } catch (error) {
    logger.error('Error checking food queue:', error);
    throw error;
  }
};

export const notifyManager = async (
  attractionId: string, waitTime: number): Promise<void> => {
  try {
    const managers = await Employee.find({
      role: EmployeeRole.MANAGER,
      status: 'active'
    });

    const attraction = await Attraction.findById(attractionId);

    managers.forEach((manager) => {
      emitToStaff(manager._id.toString(), 'queue_alert', {
        type: 'food_queue',
        attractionId,
        attractionName: attraction?.name,
        waitTime,
        message: `${attraction?.name} 排队时间已达 ${waitTime} 分钟，请关注`
      });
    });

    logger.info(`Managers notified about queue at attraction ${attractionId}`);
  } catch (error) {
    logger.error('Error notifying managers:', error);
  }
};
