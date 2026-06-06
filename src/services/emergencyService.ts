import Alert from '../models/Alert';
import Attraction from '../models/Attraction';
import Employee from '../models/Employee';
import Weather from '../models/Weather';
import Visitor from '../models/Visitor';
import logger from '../utils/logger';
import {
  emitToAll,
  emitToZone,
  emitToStaff,
  emitToVisitor
} from './socketService';
import { WeatherCondition, AlertSeverity, RideStatus, EmployeeRole } from '../types';

export const handleWeatherAlert = async (weatherData: {
  condition: WeatherCondition;
  temperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  forecastSource: string;
}): Promise<void> => {
  try {
    const now = new Date();
    const hour = now.getHours();

    const weather = new Weather({
      date: now,
      hour,
      ...weatherData,
      impactLevel: calculateImpactLevel(weatherData),
      recommendations: generateWeatherRecommendations(weatherData),
      affectedZones: getAffectedZones(weatherData)
    });

    await weather.save();

    if (weather.impactLevel !== 'normal') {
      await adjustParkCapacityForWeather(weatherData);
      await reallocateStaffForWeather(weatherData);

      const alert = new Alert({
        type: 'weather',
        severity: weather.impactLevel === 'severe' ? AlertSeverity.CRITICAL : AlertSeverity.WARNING,
        title: getWeatherAlertTitle(weatherData.condition),
        message: getWeatherAlertMessage(weatherData),
        affectedZones: weather.affectedZones,
        actions: weather.recommendations,
        alternatives: generateAlternativeAttractions(weatherData),
        isActive: true
      });

      await alert.save();

      emitToAll('weather_alert', {
        alertId: alert._id,
        condition: weatherData.condition,
        severity: alert.severity,
        message: alert.message,
        actions: alert.actions
      });

      weather.affectedZones.forEach((zone) => {
        emitToZone(zone, 'zone_weather_alert', {
          zone,
          condition: weatherData.condition,
          message: alert.message
        });
      });

      await notifyAffectedVisitors(weather.affectedZones, alert);
    }

    logger.info(`Weather data recorded: ${weatherData.condition}, impact: ${weather.impactLevel}`);
  } catch (error) {
    logger.error('Error handling weather alert:', error);
    throw error;
  }
};

export const handleEquipmentFailure = async (
  attractionId: string,
  description: string,
  severity: 'warning' | 'critical' = 'warning'
): Promise<void> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction) {
      throw new Error('Attraction not found');
    }

    attraction.status = severity === 'critical' ? RideStatus.EMERGENCY : RideStatus.MAINTENANCE;
    await attraction.save();

    await reallocateStaffFromAttraction(attractionId);

    const alert = new Alert({
      type: 'equipment',
      severity: severity === 'critical' ? AlertSeverity.CRITICAL : AlertSeverity.WARNING,
      title: `${attraction.name} 设备故障`,
      message: description,
      zone: attraction.zone,
      attractionId,
      affectedVisitors: await estimateAffectedVisitors(attraction.zone),
      actions: [
        '设备已临时关闭',
        '维护人员已派遣',
        '请选择其他游乐项目'
      ],
      alternatives: await getAlternativeAttractions(attraction),
      isActive: true
    });

    await alert.save();

    emitToZone(attraction.zone, 'equipment_alert', {
      alertId: alert._id,
      attractionId,
      attractionName: attraction.name,
      severity: alert.severity,
      message: alert.message,
      alternatives: alert.alternatives
    });

    const maintenanceStaff = await Employee.find({
      role: EmployeeRole.MAINTENANCE,
      status: 'active'
    });

    maintenanceStaff.forEach((staff) => {
      emitToStaff(staff._id.toString(), 'equipment_failure', {
        attractionId,
        attractionName: attraction.name,
        description,
        severity
      });
    });

    logger.info(`Equipment failure reported for ${attraction.name}`);
  } catch (error) {
    logger.error('Error handling equipment failure:', error);
    throw error;
  }
};

const calculateImpactLevel = (weather: any): 'normal' | 'warning' | 'severe' => {
  if (weather.condition === WeatherCondition.STORMY || weather.windSpeed > 50) {
    return 'severe';
  }
  if (weather.condition === WeatherCondition.RAINY || weather.temperature > 35 || weather.windSpeed > 30) {
    return 'warning';
  }
  return 'normal';
};

const generateWeatherRecommendations = (weather: any): string[] => {
  const recommendations: string[] = [];

  if (weather.condition === WeatherCondition.RAINY || weather.condition === WeatherCondition.STORMY) {
    recommendations.push('请携带雨具');
    recommendations.push('户外项目可能临时关闭');
    recommendations.push('建议前往室内场馆');
  }

  if (weather.temperature > 35) {
    recommendations.push('高温天气请注意防暑降温');
    recommendations.push('建议增加饮水');
    recommendations.push('可前往室内项目避暑');
  }

  if (weather.windSpeed > 30) {
    recommendations.push('高空项目可能受风力影响');
    recommendations.push('请注意安全');
  }

  return recommendations;
};

const getAffectedZones = (weather: any): string[] => {
  if (weather.condition === WeatherCondition.STORMY || weather.windSpeed > 50) {
    return [
      'adventure',
      'water',
      'fantasy',
      'future',
      'kids',
      'food_court'
    ];
  }
  if (weather.condition === WeatherCondition.RAINY) {
    return ['adventure', 'water'];
  }
  if (weather.temperature > 35) {
    return ['adventure'];
  }
  return [];
};

const getWeatherAlertTitle = (condition: WeatherCondition): string => {
  const titles: Record<WeatherCondition, string> = {
    [WeatherCondition.SUNNY]: '晴朗天气',
    [WeatherCondition.CLOUDY]: '多云天气',
    [WeatherCondition.RAINY]: '降雨天气预警',
    [WeatherCondition.STORMY]: '暴风雨天气警报',
    [WeatherCondition.EXTREME_HEAT]: '高温天气预警'
  };
  return titles[condition] || '天气通知';
};

const getWeatherAlertMessage = (weather: any): string => {
  let message = `当前天气：${weather.condition}，温度 ${weather.temperature}°C`;
  if (weather.windSpeed > 30) {
    message += `，风力 ${weather.windSpeed} km/h`;
  }
  if (weather.precipitation > 0) {
    message += `，降水量 ${weather.precipitation} mm`;
  }
  return message;
};

const generateAlternativeAttractions = (weather: any): string[] => {
  const alternatives: string[] = [];

  if (weather.condition === WeatherCondition.RAINY || weather.condition === WeatherCondition.STORMY) {
    alternatives.push('4D影院');
    alternatives.push('室内过山车');
    alternatives.push('科技体验馆');
  }

  if (weather.temperature > 35) {
    alternatives.push('水上乐园');
    alternatives.push('冰雕展览');
    alternatives.push('室内空调场馆');
  }

  return alternatives;
};

const adjustParkCapacityForWeather = async (weather: any): Promise<void> => {
  try {
    const affectedZones = getAffectedZones(weather);
    const capacityMultiplier = weather.impactLevel === 'severe' ? 0.3 : 0.6;

    await Attraction.updateMany(
      { zone: { $in: affectedZones }, status: RideStatus.OPERATIONAL },
      [{ $set: { capacity: { $multiply: ['$capacity', capacityMultiplier] } } }]
    );

    logger.info(`Adjusted capacity for zones: ${affectedZones.join(', ')}`);
  } catch (error) {
    logger.error('Error adjusting park capacity:', error);
  }
};

const reallocateStaffForWeather = async (weather: any): Promise<void> => {
  try {
    const affectedZones = getAffectedZones(weather);
    const indoorZones = ['fantasy', 'future', 'food_court'];

    const availableStaff = await Employee.find({
      'currentLocation.zone': { $in: affectedZones },
      status: 'active'
    });

    availableStaff.forEach((staff) => {
      emitToStaff(staff._id.toString(), 'staff_reallocation', {
        message: '由于天气原因，请前往室内区域支援',
        targetZones: indoorZones
      });
    });

    logger.info(`Reallocated ${availableStaff.length} staff due to weather`);
  } catch (error) {
    logger.error('Error reallocating staff:', error);
  }
};

const reallocateStaffFromAttraction = async (attractionId: string): Promise<void> => {
  try {
    const attraction = await Attraction.findById(attractionId);
    if (!attraction) return;

    const assignedEmployees = attraction.assignedEmployees;

    assignedEmployees.forEach((employeeId) => {
      emitToStaff(employeeId.toString(), 'attraction_closed', {
        attractionId,
        attractionName: attraction.name,
        message: '项目暂时关闭，请等待重新分配任务'
      });
    });

    logger.info(`Staff notified about attraction closure: ${attraction.name}`);
  } catch (error) {
    logger.error('Error reallocating staff from attraction:', error);
  }
};

const estimateAffectedVisitors = async (zone: string): Promise<number> => {
  try {
    const count = await Visitor.countDocuments({
      isInPark: true,
      currentZone: zone
    });
    return count;
  } catch {
    return 0;
  }
};

const getAlternativeAttractions = async (attraction: any): Promise<string[]> => {
  try {
    const alternatives = await Attraction.find({
      zone: attraction.zone,
      type: attraction.type,
      status: RideStatus.OPERATIONAL,
      _id: { $ne: attraction._id }
    }).limit(3);

    return alternatives.map((a) => a.name);
  } catch {
    return [];
  }
};

const notifyAffectedVisitors = async (zones: string[], alert: any): Promise<void> => {
  try {
    const visitors = await Visitor.find({
      isInPark: true,
      currentZone: { $in: zones }
    });

    visitors.forEach((visitor) => {
      emitToVisitor(visitor._id.toString(), 'safety_notification', {
        alertId: alert._id,
        severity: alert.severity,
        title: alert.title,
        message: alert.message,
        actions: alert.actions
      });
    });

    logger.info(`Notified ${visitors.length} visitors about weather alert`);
  } catch (error) {
    logger.error('Error notifying visitors:', error);
  }
};
