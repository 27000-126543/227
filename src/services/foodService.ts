import Queue from '../models/Queue';
import Attraction from '../models/Attraction';
import WorkOrder from '../models/WorkOrder';
import Employee from '../models/Employee';
import Visitor from '../models/Visitor';
import { config } from '../config';
import logger from '../utils/logger';
import { emitToStaff, emitToZone, emitToVisitor } from './socketService';
import { EmployeeRole, ParkZone } from '../types';

export const checkFoodQueueAndDispatch = async (attractionId: string): Promise<{
  thresholdReached: boolean;
  workOrderCreated: boolean;
  dispatchedCount: number;
}> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction || attraction.type !== 'food') {
      return { thresholdReached: false, workOrderCreated: false, dispatchedCount: 0 };
    }

    const queue = await Queue.findOne({
      attractionId,
      type: 'normal',
      isActive: true
    });

    if (!queue) {
      return { thresholdReached: false, workOrderCreated: false, dispatchedCount: 0 };
    }

    const threshold = config.queue.foodQueueThreshold;
    const waitTime = queue.estimatedWaitTime;
    const queueLength = queue.currentLength;

    if (waitTime < threshold && queueLength < 10) {
      return { thresholdReached: false, workOrderCreated: false, dispatchedCount: 0 };
    }

    logger.info(
      `Food queue threshold reached at ${attraction.name}: ` +
      `waitTime=${waitTime}min, threshold=${threshold}min, queueLength=${queueLength}`
    );

    const severityLevel = calculateSeverityLevel(waitTime, threshold);

    const availableStaff = await Employee.find({
      role: EmployeeRole.FOOD_SERVICE,
      status: 'active',
      'currentLocation.zone': attraction.zone
    });

    const nearbyIdleStaff = availableStaff.filter(
      (s) => !s.currentAssignment || s.currentLocation?.attractionId?.toString() !== attractionId
    );

    const requiredStaffCount = calculateRequiredStaff(waitTime, threshold, severityLevel);

    const selectedStaff = nearbyIdleStaff.slice(0, requiredStaffCount);

    let workOrderCreated = false;

    if (selectedStaff.length > 0) {
      const workOrder = new WorkOrder({
        type: 'staff_reallocation',
        priority: severityLevel === 'critical' ? 'critical' : severityLevel === 'high' ? 'high' : 'medium',
        title: `餐饮点排队过长 - ${attraction.name}`,
        description: generateWorkOrderDescription(attraction.name, waitTime, queueLength, severityLevel),
        sourceZone: attraction.zone,
        targetZone: attraction.zone,
        targetAttractionId: attractionId,
        requiredRole: EmployeeRole.FOOD_SERVICE,
        requiredCount: requiredStaffCount,
        assignedEmployees: selectedStaff.map((s) => s._id),
        status: 'pending',
        createdBy: 'system',
        queueWaitTime: waitTime
      });

      await workOrder.save();
      workOrderCreated = true;

      for (const staff of selectedStaff) {
        emitToStaff(staff._id.toString(), 'new_work_order', {
          workOrderId: workOrder._id,
          title: workOrder.title,
          description: workOrder.description,
          priority: workOrder.priority,
          targetAttraction: attraction.name,
          targetZone: attraction.zone,
          message: `${attraction.name} 排队时间过长，请立即前往支援`,
          estimatedDuration: Math.round(waitTime * 0.5)
        });
      }

      emitToZone(attraction.zone, 'staff_dispatched', {
        type: 'food_queue',
        attractionId,
        attractionName: attraction.name,
        zone: attraction.zone,
        waitTime,
        queueLength,
        threshold,
        dispatchedCount: selectedStaff.length,
        severity: severityLevel,
        message: `已调度 ${selectedStaff.length} 名员工前往 ${attraction.name} 支援`
      });

      logger.info(
        `Work order created for food queue at ${attraction.name}: ` +
        `dispatched ${selectedStaff.length} staff, severity: ${severityLevel}`
      );
    } else {
      logger.warn(`No available food service staff found for zone ${attraction.zone}`);
      
      emitToZone(ParkZone.FOOD_COURT, 'staff_shortage_alert', {
        attractionId,
        attractionName: attraction.name,
        zone: attraction.zone,
        waitTime,
        message: `${attraction.name} 排队过长但无空闲员工，请经理协调`
      });
    }

    if (severityLevel === 'critical' || severityLevel === 'high') {
      await notifyManager(attractionId, waitTime, severityLevel);
    }

    if (severityLevel === 'high' || severityLevel === 'critical') {
      await notifyWaitingVisitors(attractionId, waitTime, selectedStaff.length);
    }

    return {
      thresholdReached: true,
      workOrderCreated,
      dispatchedCount: selectedStaff.length
    };
  } catch (error) {
    logger.error('Error checking food queue:', error);
    throw error;
  }
};

const calculateSeverityLevel = (
  waitTime: number,
  threshold: number
): 'normal' | 'warning' | 'high' | 'critical' => {
  if (waitTime >= threshold * 2) {
    return 'critical';
  } else if (waitTime >= threshold * 1.5) {
    return 'high';
  } else if (waitTime >= threshold) {
    return 'warning';
  }
  return 'normal';
};

const calculateRequiredStaff = (
  waitTime: number,
  threshold: number,
  severity: string
): number => {
  const baseStaff = Math.ceil(waitTime / (threshold * 0.8));
  
  const severityMultiplier = {
    normal: 1,
    warning: 1,
    high: 1.5,
    critical: 2
  };

  const required = Math.ceil(baseStaff * (severityMultiplier as any)[severity]);
  return Math.max(1, Math.min(4, required));
};

const generateWorkOrderDescription = (
  attractionName: string,
  waitTime: number,
  queueLength: number,
  severity: string
): string => {
  let description = `${attractionName} 当前排队时间 ${waitTime} 分钟，排队人数约 ${queueLength} 人。`;
  
  if (severity === 'critical') {
    description += ' 排队情况严重，请立即增加全部可用服务窗口，加快出餐速度。';
  } else if (severity === 'high') {
    description += ' 排队时间较长，请增加1-2个服务窗口，优化点餐流程。';
  } else {
    description += ' 排队时间已超过阈值，请关注并准备增加人手。';
  }
  
  return description;
};

export const notifyManager = async (
  attractionId: string,
  waitTime: number,
  severity?: string
): Promise<void> => {
  try {
    const managers = await Employee.find({
      role: EmployeeRole.MANAGER,
      status: 'active'
    });

    const attraction = await Attraction.findById(attractionId);
    const actualSeverity = severity || calculateSeverityLevel(waitTime, config.queue.foodQueueThreshold);

    for (const manager of managers) {
      emitToStaff(manager._id.toString(), 'queue_alert', {
        type: 'food_queue',
        attractionId,
        attractionName: attraction?.name,
        waitTime,
        threshold: config.queue.foodQueueThreshold,
        severity: actualSeverity,
        priority: actualSeverity === 'critical' ? 'critical' : 'high',
        message: generateManagerAlertMessage(attraction?.name || '', waitTime, actualSeverity),
        actionItems: generateManagerActionItems(actualSeverity)
      });
    }

    logger.info(
      `Managers notified about food queue at ${attraction?.name}: ` +
      `waitTime=${waitTime}min, severity=${actualSeverity}`
    );
  } catch (error) {
    logger.error('Error notifying managers:', error);
  }
};

const generateManagerAlertMessage = (
  attractionName: string,
  waitTime: number,
  severity: string
): string => {
  if (severity === 'critical') {
    return `【紧急】${attractionName} 排队时间已达 ${waitTime} 分钟，严重超过阈值 ${config.queue.foodQueueThreshold} 分钟，请立即前往处理！`;
  } else if (severity === 'high') {
    return `【重要】${attractionName} 排队时间已达 ${waitTime} 分钟，超过阈值，请尽快协调人手。`;
  }
  return `${attractionName} 排队时间 ${waitTime} 分钟，已达阈值，请关注。`;
};

const generateManagerActionItems = (severity: string): string[] => {
  const items = ['查看实时排队情况'];
  
  if (severity === 'critical') {
    items.push('立即协调所有可用餐饮员工支援');
    items.push('考虑开放临时服务点');
    items.push('现场安抚游客情绪');
    items.push('评估是否需要分流游客到其他餐饮点');
  } else if (severity === 'high') {
    items.push('协调2-3名空闲餐饮员工前往支援');
    items.push('检查是否可以优化点餐和出餐流程');
    items.push('准备推荐游客前往附近其他餐饮点');
  } else {
    items.push('关注排队趋势，准备随时增派人手');
  }
  
  return items;
};

const notifyWaitingVisitors = async (
  attractionId: string,
  waitTime: number,
  dispatchedStaff: number
): Promise<void> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction) return;

    const queue = await Queue.findOne({
      attractionId,
      type: 'normal',
      isActive: true
    });

    if (!queue) return;

    for (const entry of queue.entries) {
      if (entry.status === 'waiting') {
        emitToVisitor(entry.visitorId.toString(), 'food_queue_update', {
          attractionId,
          attractionName: attraction.name,
          currentWaitTime: waitTime,
          position: entry.position,
          dispatchedStaff,
          message: dispatchedStaff > 0
            ? `我们已增派 ${dispatchedStaff} 名员工，预计等待时间将很快缩短`
            : '感谢您的耐心等待，我们正在努力加快服务速度',
          alternatives: await getNearbyFoodAlternatives(attraction.zone, attractionId)
        });
      }
    }

    logger.info(`Notified ${queue.entries.length} visitors about food queue status at ${attraction.name}`);
  } catch (error) {
    logger.error('Error notifying waiting visitors:', error);
  }
};

const getNearbyFoodAlternatives = async (zone: string, excludeId: string): Promise<any[]> => {
  try {
    const alternatives = await Attraction.find({
      zone,
      type: 'food',
      status: 'operational',
      _id: { $ne: excludeId }
    })
      .populate({
        path: 'virtualQueue',
        match: { isEnabled: true }
      })
      .limit(3);

    return alternatives.map((a) => ({
      id: a._id,
      name: a.name,
      waitTime: a.currentWaitTime,
      hasVirtualQueue: a.isVirtualQueueEnabled
    }));
  } catch {
    return [];
  }
};

export const getFoodQueueStatus = async (zone?: string): Promise<any[]> => {
  try {
    const query: any = { type: 'food', status: 'operational' };
    if (zone) {
      query.zone = zone;
    }

    const foodAttractions = await Attraction.find(query);

    const statuses = [];

    for (const attraction of foodAttractions) {
      const queue = await Queue.findOne({
        attractionId: attraction._id,
        type: 'normal',
        isActive: true
      });

      const threshold = config.queue.foodQueueThreshold;
      const waitTime = queue?.estimatedWaitTime || 0;
      const status = calculateSeverityLevel(waitTime, threshold);

      statuses.push({
        attractionId: attraction._id,
        name: attraction.name,
        zone: attraction.zone,
        currentWaitTime: waitTime,
        queueLength: queue?.currentLength || 0,
        threshold,
        status,
        isOverThreshold: waitTime >= threshold
      });
    }

    return statuses;
  } catch (error) {
    logger.error('Error getting food queue status:', error);
    throw error;
  }
};

export const bulkCheckFoodQueues = async (zone?: string): Promise<{
  totalChecked: number;
  overThreshold: number;
  workOrdersCreated: number;
}> => {
  try {
    const query: any = { type: 'food', status: 'operational' };
    if (zone) {
      query.zone = zone;
    }

    const foodAttractions = await Attraction.find(query);
    
    let overThreshold = 0;
    let workOrdersCreated = 0;

    for (const attraction of foodAttractions) {
      const result = await checkFoodQueueAndDispatch(attraction._id.toString());
      if (result.thresholdReached) {
        overThreshold++;
      }
      if (result.workOrderCreated) {
        workOrdersCreated++;
      }
    }

    logger.info(
      `Bulk food queue check completed: ` +
      `checked=${foodAttractions.length}, ` +
      `overThreshold=${overThreshold}, ` +
      `workOrdersCreated=${workOrdersCreated}`
    );

    return {
      totalChecked: foodAttractions.length,
      overThreshold,
      workOrdersCreated
    };
  } catch (error) {
    logger.error('Error in bulk food queue check:', error);
    throw error;
  }
};
