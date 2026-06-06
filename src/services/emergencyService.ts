import Alert from '../models/Alert';
import Attraction from '../models/Attraction';
import Employee from '../models/Employee';
import Weather from '../models/Weather';
import Visitor from '../models/Visitor';
import WorkOrder from '../models/WorkOrder';
import Park from '../models/Park';
import logger from '../utils/logger';
import {
  emitToAll,
  emitToZone,
  emitToStaff,
  emitToVisitor
} from './socketService';
import { WeatherCondition, AlertSeverity, RideStatus, EmployeeRole, ParkZone, AttractionType } from '../types';

export const handleWeatherAlert = async (weatherData: {
  condition: WeatherCondition;
  temperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  forecastSource: string;
}): Promise<{ alert: any; adjustedCount: number; reallocatedStaff: number }> => {
  try {
    const now = new Date();
    const hour = now.getHours();

    const impactLevel = calculateImpactLevel(weatherData);

    const weather = new Weather({
      date: now,
      hour,
      ...weatherData,
      impactLevel,
      recommendations: generateWeatherRecommendations(weatherData, impactLevel),
      affectedZones: getAffectedZones(weatherData, impactLevel)
    });

    await weather.save();

    let adjustedCount = 0;
    let reallocatedStaff = 0;

    if (impactLevel !== 'normal') {
      adjustedCount = await adjustParkCapacityForWeather(weatherData, impactLevel, weather.affectedZones);
      
      reallocatedStaff = await reallocateStaffForWeather(weather.affectedZones, impactLevel);

      const alternativeAttractions = await getAlternativeAttractionsForWeather(weatherData, impactLevel);

      const alert = new Alert({
        type: 'weather',
        severity: impactLevel === 'severe' ? AlertSeverity.CRITICAL : AlertSeverity.WARNING,
        title: getWeatherAlertTitle(weatherData.condition, impactLevel),
        message: getWeatherAlertMessage(weatherData, impactLevel),
        zone: weather.affectedZones.length > 0 ? weather.affectedZones[0] : undefined,
        affectedVisitors: await estimateAffectedVisitors(weather.affectedZones),
        actions: weather.recommendations,
        alternatives: alternativeAttractions.map(a => a.name),
        isActive: true
      });

      await alert.save();

      emitToAll('weather_alert', {
        alertId: alert._id,
        type: 'weather',
        condition: weatherData.condition,
        severity: alert.severity,
        title: alert.title,
        message: alert.message,
        actions: alert.actions,
        alternatives: alert.alternatives,
        affectedZones: weather.affectedZones,
        timestamp: now
      });

      weather.affectedZones.forEach((zone) => {
        emitToZone(zone, 'zone_weather_alert', {
          alertId: alert._id,
          zone,
          condition: weatherData.condition,
          severity: alert.severity,
          title: alert.title,
          message: alert.message,
          actions: alert.actions,
          alternatives: alternativeAttractions
            .filter(a => a.zone === zone)
            .map(a => ({ id: a._id, name: a.name, type: a.type }))
        });
      });

      await notifyAffectedVisitors(weather.affectedZones, alert, alternativeAttractions);

      if (impactLevel === 'severe') {
        await createEmergencyWorkOrders(weather.affectedZones, weatherData);
      }

      logger.info(
        `Weather alert processed: ${weatherData.condition}, ` +
        `impact: ${impactLevel}, ` +
        `adjusted attractions: ${adjustedCount}, ` +
        `reallocated staff: ${reallocatedStaff}`
      );

      return { alert, adjustedCount, reallocatedStaff };
    }

    logger.info(`Weather data recorded: ${weatherData.condition}, impact: ${impactLevel}`);
    return { alert: null, adjustedCount: 0, reallocatedStaff: 0 };
  } catch (error) {
    logger.error('Error handling weather alert:', error);
    throw error;
  }
};

export const handleEquipmentFailure = async (
  attractionId: string,
  description: string,
  severity: 'warning' | 'critical' = 'warning',
  reportedBy?: string
): Promise<{ alert: any; reallocatedStaff: number; alternatives: any[] }> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction) {
      throw new Error('Attraction not found');
    }

    const previousStatus = attraction.status;
    const newStatus = severity === 'critical' ? RideStatus.EMERGENCY : RideStatus.MAINTENANCE;
    
    attraction.status = newStatus;
    attraction.isVirtualQueueEnabled = false;
    await attraction.save();

    const reallocatedStaff = await reallocateStaffFromAttraction(attraction, severity);
    
    const alternativeAttractions = await getAlternativeAttractions(attraction);

    const affectedVisitorsCount = await estimateAffectedVisitorsForAttraction(attraction);

    const alert = new Alert({
      type: 'equipment',
      severity: severity === 'critical' ? AlertSeverity.CRITICAL : AlertSeverity.WARNING,
      title: `${attraction.name} ${severity === 'critical' ? '紧急停运' : '临时维护'}`,
      message: description,
      zone: attraction.zone,
      attractionId,
      affectedVisitors: affectedVisitorsCount,
      actions: generateEquipmentFailureActions(attraction, severity),
      alternatives: alternativeAttractions.map(a => a.name),
      isActive: true,
      createdBy: reportedBy
    });

    await alert.save();

    emitToZone(attraction.zone, 'equipment_alert', {
      alertId: alert._id,
      type: 'equipment',
      attractionId,
      attractionName: attraction.name,
      zone: attraction.zone,
      severity: alert.severity,
      title: alert.title,
      message: alert.message,
      previousStatus,
      newStatus,
      actions: alert.actions,
      alternatives: alternativeAttractions.map(a => ({
        id: a._id,
        name: a.name,
        type: a.type,
        zone: a.zone,
        currentWaitTime: a.currentWaitTime
      }))
    });

    emitToAll('park_status_update', {
      type: 'attraction_closed',
      attractionId,
      attractionName: attraction.name,
      zone: attraction.zone,
      severity,
      message: `${attraction.name} 已${severity === 'critical' ? '紧急停运' : '临时维护'}`
    });

    const maintenanceStaff = await Employee.find({
      role: EmployeeRole.MAINTENANCE,
      status: 'active'
    });

    maintenanceStaff.forEach((staff) => {
      emitToStaff(staff._id.toString(), 'equipment_failure_assignment', {
        alertId: alert._id,
        attractionId,
        attractionName: attraction.name,
        zone: attraction.zone,
        description,
        severity,
        priority: severity === 'critical' ? 'critical' : 'high',
        message: `${attraction.name} 发生${severity === 'critical' ? '严重' : ''}故障，请立即前往处理`
      });
    });

    await createMaintenanceWorkOrder(attraction, description, severity, reportedBy);

    await redirectVisitorsFromAttraction(attraction, alternativeAttractions);

    logger.info(
      `Equipment failure handled: ${attraction.name}, ` +
      `severity: ${severity}, ` +
      `reallocated staff: ${reallocatedStaff}, ` +
      `affected visitors: ${affectedVisitorsCount}`
    );

    return { alert, reallocatedStaff, alternatives: alternativeAttractions };
  } catch (error) {
    logger.error('Error handling equipment failure:', error);
    throw error;
  }
};

const calculateImpactLevel = (weather: any): 'normal' | 'warning' | 'severe' => {
  if (
    weather.condition === WeatherCondition.STORMY ||
    weather.windSpeed > 50 ||
    weather.precipitation > 50
  ) {
    return 'severe';
  }

  if (
    weather.condition === WeatherCondition.RAINY ||
    weather.temperature > 35 ||
    weather.windSpeed > 30 ||
    weather.precipitation > 10
  ) {
    return 'warning';
  }

  return 'normal';
};

const generateWeatherRecommendations = (weather: any, impactLevel: string): string[] => {
  const recommendations: string[] = [];

  if (weather.condition === WeatherCondition.RAINY || weather.condition === WeatherCondition.STORMY) {
    recommendations.push('请携带雨具，注意路滑');
    recommendations.push('户外游乐项目可能临时关闭');
    recommendations.push('建议优先前往室内场馆游玩');
    
    if (impactLevel === 'severe') {
      recommendations.push('请尽快前往就近的室内避难场所');
      recommendations.push('听从现场工作人员指挥');
    }
  }

  if (weather.temperature > 35) {
    recommendations.push('高温天气请注意防暑降温');
    recommendations.push('建议增加饮水，避免长时间暴晒');
    recommendations.push('可前往室内空调场馆或水上项目避暑');
    
    if (weather.temperature > 38) {
      recommendations.push('户外项目可能因高温暂停运营');
    }
  }

  if (weather.windSpeed > 30) {
    recommendations.push('高空项目可能受风力影响暂停运营');
    recommendations.push('请远离高空设施和临时搭建物');
    recommendations.push('注意看护好老人和儿童');
  }

  if (impactLevel === 'severe') {
    recommendations.push('建议考虑调整行程或提前离园');
    recommendations.push('园区将通过广播和APP持续发布最新消息');
  }

  return recommendations;
};

const getAffectedZones = (weather: any, impactLevel: string): string[] => {
  const allZones = Object.values(ParkZone);

  if (impactLevel === 'severe') {
    return allZones;
  }

  if (weather.condition === WeatherCondition.RAINY || weather.condition === WeatherCondition.STORMY) {
    return [ParkZone.ADVENTURE, ParkZone.WATER];
  }

  if (weather.temperature > 35) {
    return [ParkZone.ADVENTURE];
  }

  if (weather.windSpeed > 30) {
    return [ParkZone.ADVENTURE, ParkZone.FANTASY];
  }

  return [];
};

const getWeatherAlertTitle = (condition: WeatherCondition, impactLevel: string): string => {
  const severityText = impactLevel === 'severe' ? '【紧急】' : '【预警】';
  
  const titles: Record<WeatherCondition, string> = {
    [WeatherCondition.SUNNY]: impactLevel === 'severe' ? '高温酷暑警报' : '高温提示',
    [WeatherCondition.CLOUDY]: '多云天气',
    [WeatherCondition.RAINY]: '降雨天气预警',
    [WeatherCondition.STORMY]: '暴风雨紧急警报',
    [WeatherCondition.EXTREME_HEAT]: '极端高温警报'
  };

  return severityText + (titles[condition] || '天气通知');
};

const getWeatherAlertMessage = (weather: any, impactLevel: string): string => {
  let message = `当前天气：${weather.condition}，温度 ${weather.temperature}°C`;
  
  if (weather.windSpeed > 20) {
    message += `，风力 ${weather.windSpeed} km/h`;
  }
  if (weather.precipitation > 0) {
    message += `，降水量 ${weather.precipitation} mm`;
  }
  if (weather.humidity > 70) {
    message += `，湿度 ${weather.humidity}%`;
  }

  if (impactLevel === 'severe') {
    message += '。请您注意安全，听从现场指挥！';
  } else if (impactLevel === 'warning') {
    message += '，请做好相应防护措施。';
  }

  return message;
};

const adjustParkCapacityForWeather = async (
  weather: any,
  impactLevel: string,
  affectedZones: string[]
): Promise<number> => {
  try {
    if (affectedZones.length === 0) return 0;

    const capacityMultiplier = impactLevel === 'severe' ? 0.3 : impactLevel === 'warning' ? 0.6 : 0.8;

    const attractionsToAdjust = await Attraction.find({
      zone: { $in: affectedZones },
      status: RideStatus.OPERATIONAL
    });

    let adjustedCount = 0;

    for (const attraction of attractionsToAdjust) {
      const shouldClose = 
        impactLevel === 'severe' ||
        (weather.windSpeed > 40 && (
          attraction.type === AttractionType.ROLLER_COASTER ||
          attraction.type === AttractionType.THRILL_RIDE
        )) ||
        (weather.condition === WeatherCondition.RAINY && attraction.type === AttractionType.WATER_RIDE);

      if (shouldClose) {
        attraction.status = RideStatus.CLOSED;
        attraction.isVirtualQueueEnabled = false;
      } else {
        attraction.capacity = Math.max(1, Math.round(attraction.capacity * capacityMultiplier));
      }

      await attraction.save();
      adjustedCount++;
    }

    await Park.updateMany(
      { zone: { $in: affectedZones } },
      [{ $set: { congestionLevel: { $multiply: ['$congestionLevel', capacityMultiplier] } } }]
    );

    logger.info(`Adjusted capacity for ${adjustedCount} attractions in zones: ${affectedZones.join(', ')}`);
    return adjustedCount;
  } catch (error) {
    logger.error('Error adjusting park capacity:', error);
    return 0;
  }
};

const reallocateStaffForWeather = async (
  affectedZones: string[],
  impactLevel: string
): Promise<number> => {
  try {
    if (affectedZones.length === 0) return 0;

    const indoorZones = [ParkZone.FANTASY, ParkZone.FUTURE, ParkZone.FOOD_COURT];
    const safeZones = impactLevel === 'severe' ? indoorZones : [...indoorZones, ParkZone.KIDS];

    const staffInAffectedZones = await Employee.find({
      'currentLocation.zone': { $in: affectedZones },
      status: 'active',
      role: { $in: [
        EmployeeRole.RIDE_OPERATOR,
        EmployeeRole.FOOD_SERVICE,
        EmployeeRole.GUEST_SERVICES,
        EmployeeRole.SECURITY
      ]}
    });

    for (const staff of staffInAffectedZones) {
      const targetZone = safeZones[Math.floor(Math.random() * safeZones.length)];
      
      emitToStaff(staff._id.toString(), 'staff_emergency_reallocation', {
        type: 'weather',
        impactLevel,
        message: impactLevel === 'severe'
          ? '紧急通知：因天气原因，请立即停止当前工作，前往室内区域报到'
          : '通知：因天气原因，请前往以下区域支援',
        fromZone: staff.currentLocation?.zone,
        toZone: targetZone,
        priority: impactLevel === 'severe' ? 'critical' : 'high',
        timestamp: new Date()
      });
    }

    const securityStaff = await Employee.find({
      role: EmployeeRole.SECURITY,
      status: 'active'
    });

    securityStaff.forEach((staff) => {
      emitToStaff(staff._id.toString(), 'security_alert', {
        type: 'weather',
        impactLevel,
        message: '请加强园区巡逻，确保游客安全',
        affectedZones
      });
    });

    logger.info(`Reallocated ${staffInAffectedZones.length} staff due to weather conditions`);
    return staffInAffectedZones.length;
  } catch (error) {
    logger.error('Error reallocating staff for weather:', error);
    return 0;
  }
};

const reallocateStaffFromAttraction = async (
  attraction: any,
  severity: string
): Promise<number> => {
  try {
    const assignedEmployees = attraction.assignedEmployees || [];

    const nearbyAttractions = await Attraction.find({
      zone: attraction.zone,
      status: RideStatus.OPERATIONAL,
      _id: { $ne: attraction._id }
    }).limit(5);

    for (let i = 0; i < assignedEmployees.length; i++) {
      const employeeId = assignedEmployees[i];
      const targetAttraction = nearbyAttractions[i % nearbyAttractions.length];

      if (targetAttraction) {
        emitToStaff(employeeId.toString(), 'attraction_reassignment', {
          type: 'equipment_failure',
          fromAttractionId: attraction._id,
          fromAttractionName: attraction.name,
          toAttractionId: targetAttraction._id,
          toAttractionName: targetAttraction.name,
          zone: attraction.zone,
          severity,
          message: `${attraction.name} 已${severity === 'critical' ? '紧急停运' : '临时维护'}，请前往 ${targetAttraction.name} 支援`,
          priority: severity === 'critical' ? 'high' : 'medium'
        });
      } else {
        emitToStaff(employeeId.toString(), 'attraction_closed', {
          attractionId: attraction._id,
          attractionName: attraction.name,
          message: '项目暂时关闭，请联系主管获取新的工作安排',
          severity
        });
      }
    }

    logger.info(`Reallocated ${assignedEmployees.length} staff from ${attraction.name}`);
    return assignedEmployees.length;
  } catch (error) {
    logger.error('Error reallocating staff from attraction:', error);
    return 0;
  }
};

const estimateAffectedVisitors = async (zones: string[]): Promise<number> => {
  try {
    if (zones.length === 0) return 0;
    
    const count = await Visitor.countDocuments({
      isInPark: true,
      currentZone: { $in: zones }
    });
    return count;
  } catch {
    return 0;
  }
};

const estimateAffectedVisitorsForAttraction = async (attraction: any): Promise<number> => {
  try {
    const visitors = await Visitor.countDocuments({
      isInPark: true,
      currentZone: attraction.zone
    });
    
    const nearbyVisitors = Math.round(visitors * 0.3);
    return nearbyVisitors;
  } catch {
    return 0;
  }
};

const getAlternativeAttractions = async (attraction: any): Promise<any[]> => {
  try {
    const sameZoneAlternatives = await Attraction.find({
      zone: attraction.zone,
      type: attraction.type,
      status: RideStatus.OPERATIONAL,
      _id: { $ne: attraction._id }
    }).limit(3);

    if (sameZoneAlternatives.length >= 2) {
      return sameZoneAlternatives;
    }

    const otherZoneAlternatives = await Attraction.find({
      type: attraction.type,
      status: RideStatus.OPERATIONAL,
      _id: { $ne: attraction._id }
    }).limit(3);

    const combined = [...sameZoneAlternatives, ...otherZoneAlternatives];
    const unique = Array.from(new Map(combined.map(a => [a._id.toString(), a])).values());
    
    return unique.slice(0, 4);
  } catch {
    return [];
  }
};

const getAlternativeAttractionsForWeather = async (weather: any, impactLevel: string): Promise<any[]> => {
  try {
    let query: any = { status: RideStatus.OPERATIONAL };

    if (weather.condition === WeatherCondition.RAINY || weather.condition === WeatherCondition.STORMY) {
      query.type = { $in: [AttractionType.SHOW, AttractionType.FAMILY_RIDE] };
    } else if (weather.temperature > 35) {
      query.type = { $in: [AttractionType.WATER_RIDE, AttractionType.SHOW] };
    }

    const alternatives = await Attraction.find(query)
      .sort({ popularityScore: -1, currentWaitTime: 1 })
      .limit(6);

    return alternatives;
  } catch {
    return [];
  }
};

const generateEquipmentFailureActions = (attraction: any, severity: string): string[] => {
  const actions = [
    `${attraction.name} 已${severity === 'critical' ? '紧急停运' : '临时维护'}`,
    '维护人员已紧急前往处理',
    '请选择推荐的替代项目游玩'
  ];

  if (severity === 'critical') {
    actions.push('预计修复时间较长，建议优先体验其他项目');
    actions.push('给您带来不便，我们深表歉意');
  } else {
    actions.push('预计维护时间约30-60分钟');
    actions.push('请关注APP获取最新状态');
  }

  return actions;
};

const notifyAffectedVisitors = async (zones: string[], alert: any, alternativeAttractions: any[]): Promise<void> => {
  try {
    if (zones.length === 0) return;

    const visitors = await Visitor.find({
      isInPark: true,
      currentZone: { $in: zones }
    });

    for (const visitor of visitors) {
      const relevantAlternatives = alternativeAttractions
        .filter(a => !visitor.visitedAttractions.includes(a._id.toString()))
        .slice(0, 3)
        .map(a => ({ id: a._id, name: a.name }));

      emitToVisitor(visitor._id.toString(), 'safety_notification', {
        alertId: alert._id,
        type: 'weather',
        severity: alert.severity,
        title: alert.title,
        message: alert.message,
        actions: alert.actions,
        recommendedAlternatives: relevantAlternatives,
        timestamp: new Date()
      });
    }

    logger.info(`Notified ${visitors.length} visitors about weather alert`);
  } catch (error) {
    logger.error('Error notifying visitors:', error);
  }
};

const redirectVisitorsFromAttraction = async (attraction: any, alternatives: any[]): Promise<void> => {
  try {
    const nearbyVisitors = await Visitor.find({
      isInPark: true,
      currentZone: attraction.zone
    }).limit(50);

    for (const visitor of nearbyVisitors) {
      const relevantAlternatives = alternatives
        .filter(a => !visitor.visitedAttractions.includes(a._id.toString()))
        .slice(0, 3);

      emitToVisitor(visitor._id.toString(), 'attraction_status_update', {
        type: 'equipment',
        attractionId: attraction._id,
        attractionName: attraction.name,
        status: 'closed',
        message: `${attraction.name} 暂时无法游玩，为您推荐以下替代项目`,
        alternatives: relevantAlternatives.map(a => ({
          id: a._id,
          name: a.name,
          waitTime: a.currentWaitTime
        }))
      });
    }

    logger.info(`Redirected ${nearbyVisitors.length} visitors from ${attraction.name}`);
  } catch (error) {
    logger.error('Error redirecting visitors:', error);
  }
};

const createEmergencyWorkOrders = async (affectedZones: string[], weatherData: any): Promise<void> => {
  try {
    const workOrders = [];

    for (const zone of affectedZones) {
      const securityOrder = new WorkOrder({
        type: 'emergency',
        priority: 'critical',
        title: `天气应急 - ${zone} 区域安全巡逻`,
        description: `天气状况：${weatherData.condition}，风速：${weatherData.windSpeed} km/h，请加强该区域的安全巡逻和游客引导`,
        targetZone: zone,
        requiredRole: EmployeeRole.SECURITY,
        requiredCount: 2,
        status: 'pending',
        createdBy: 'system'
      });
      workOrders.push(securityOrder.save());

      const guestServiceOrder = new WorkOrder({
        type: 'guest_services',
        priority: 'high',
        title: `天气应急 - ${zone} 游客服务`,
        description: `请前往${zone}区域协助游客，提供咨询和安抚服务`,
        targetZone: zone,
        requiredRole: EmployeeRole.GUEST_SERVICES,
        requiredCount: 2,
        status: 'pending',
        createdBy: 'system'
      });
      workOrders.push(guestServiceOrder.save());
    }

    await Promise.all(workOrders);
    logger.info(`Created ${workOrders.length} emergency work orders`);
  } catch (error) {
    logger.error('Error creating emergency work orders:', error);
  }
};

const createMaintenanceWorkOrder = async (
  attraction: any,
  description: string,
  severity: string,
  reportedBy?: string
): Promise<void> => {
  try {
    const workOrder = new WorkOrder({
      type: 'maintenance',
      priority: severity === 'critical' ? 'critical' : 'high',
      title: `${attraction.name} - ${severity === 'critical' ? '紧急' : ''}设备维修`,
      description: description,
      targetZone: attraction.zone,
      targetAttractionId: attraction._id,
      requiredRole: EmployeeRole.MAINTENANCE,
      requiredCount: severity === 'critical' ? 3 : 2,
      status: 'pending',
      createdBy: reportedBy || 'system'
    });

    await workOrder.save();
    logger.info(`Created maintenance work order for ${attraction.name}`);
  } catch (error) {
    logger.error('Error creating maintenance work order:', error);
  }
};

export const resolveEquipmentIssue = async (
  alertId: string,
  resolvedBy: string,
  resolutionNotes?: string
): Promise<void> => {
  try {
    const alert = await Alert.findById(alertId);
    if (!alert) {
      throw new Error('Alert not found');
    }

    alert.isActive = false;
    alert.resolvedAt = new Date();
    (alert as any).acknowledgedBy = resolvedBy;
    (alert as any).resolutionNotes = resolutionNotes;

    await alert.save();

    if (alert.attractionId) {
      const attraction = await Attraction.findById(alert.attractionId);
      if (attraction && attraction.status !== RideStatus.OPERATIONAL) {
        attraction.status = RideStatus.OPERATIONAL;
        await attraction.save();

        emitToZone(attraction.zone, 'attraction_reopened', {
          attractionId: attraction._id,
          attractionName: attraction.name,
          zone: attraction.zone,
          message: `${attraction.name} 已恢复运营`
        });

        logger.info(`Attraction ${attraction.name} reopened after maintenance`);
      }
    }

    logger.info(`Equipment issue resolved: ${alertId} by ${resolvedBy}`);
  } catch (error) {
    logger.error('Error resolving equipment issue:', error);
    throw error;
  }
};
