import Park from '../models/Park';
import Attraction from '../models/Attraction';
import Visitor from '../models/Visitor';
import Queue from '../models/Queue';
import Weather from '../models/Weather';
import { IRecommendation, IOptimizedRoute, IRouteStep, ParkZone, AttractionType } from '../types';
import logger from '../utils/logger';
import { calculateDistance, estimateWalkingTime } from '../utils/distance';

export const getEntryTimeRecommendations = async (
  date: Date,
  preferredZones?: ParkZone[]
): Promise<IRecommendation[]> => {
  try {
    const parks = await Park.find({ isActive: true });
    if (parks.length === 0) {
      logger.warn('No active parks found, using default recommendations');
      return generateDefaultRecommendations(date);
    }

    const dayOfWeek = date.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    
    const weatherData = await Weather.findOne({
      date: {
        $gte: new Date(date.setHours(0, 0, 0, 0)),
        $lte: new Date(date.setHours(23, 59, 59, 999))
      }
    }).sort({ createdAt: -1 });

    const operatingHours = [9, 10, 11, 12, 13, 14, 15, 16, 17];
    const recommendations: IRecommendation[] = [];

    for (const hour of operatingHours) {
      let totalWeightedCongestion = 0;
      let totalCapacity = 0;
      let availableParks = 0;

      for (const park of parks) {
        if (preferredZones && preferredZones.length > 0 && !preferredZones.includes(park.zone)) {
          continue;
        }

        let historicalCongestion = 0;
        
        const matchingHistoricalData = park.historicalData.find((d) => {
          const dataDate = new Date(d.date);
          return dataDate.getDay() === dayOfWeek && dataDate.getMonth() === date.getMonth();
        });

        if (matchingHistoricalData && matchingHistoricalData.occupancy[hour] !== undefined) {
          historicalCongestion = matchingHistoricalData.occupancy[hour];
        } else {
          historicalCongestion = predictHourlyCongestion(hour, isWeekend, park.zone);
        }

        const realTimeFactor = park.currentOccupancy / Math.max(1, park.capacity);
        const capacityFactor = park.capacity / 1000;
        
        const adjustedCongestion = (historicalCongestion * 0.7 + park.congestionLevel * 0.2 + realTimeFactor * 100 * 0.1);
        const weightedCongestion = adjustedCongestion * capacityFactor;

        totalWeightedCongestion += weightedCongestion;
        totalCapacity += park.capacity;
        availableParks++;
      }

      if (availableParks === 0) continue;

      const avgCongestion = totalCapacity > 0 ? (totalWeightedCongestion / totalCapacity) * 100 : 50;
      
      let weatherFactor = 0;
      if (weatherData) {
        if (weatherData.condition === 'rainy' || weatherData.condition === 'stormy') {
          weatherFactor = 15;
        } else if (weatherData.temperature > 35) {
          weatherFactor = 10;
        }
      }

      const finalCongestion = Math.min(100, Math.max(0, avgCongestion + weatherFactor));
      const estimatedWait = Math.round(finalCongestion * 0.6);
      const confidence = Math.round(100 - finalCongestion);

      const suggestedDate = new Date(date);
      suggestedDate.setHours(hour, 0, 0, 0);

      const reason = generateEntryReason(confidence, hour, isWeekend, weatherData);

      recommendations.push({
        suggestedTime: suggestedDate,
        confidence: Math.max(0, Math.min(100, confidence)),
        estimatedWaitTime: Math.max(0, estimatedWait),
        reason
      });
    }

    return recommendations.sort((a, b) => b.confidence - a.confidence);
  } catch (error) {
    logger.error('Error generating entry time recommendations:', error);
    return generateDefaultRecommendations(date);
  }
};

const predictHourlyCongestion = (hour: number, isWeekend: boolean, zone: ParkZone): number => {
  const basePattern = {
    9: isWeekend ? 40 : 25,
    10: isWeekend ? 60 : 40,
    11: isWeekend ? 75 : 55,
    12: isWeekend ? 85 : 65,
    13: isWeekend ? 80 : 60,
    14: isWeekend ? 70 : 50,
    15: isWeekend ? 65 : 45,
    16: isWeekend ? 55 : 35,
    17: isWeekend ? 40 : 25
  };

  let zoneMultiplier = 1;
  if (zone === ParkZone.ADVENTURE || zone === ParkZone.WATER) {
    zoneMultiplier = 1.2;
  } else if (zone === ParkZone.KIDS) {
    zoneMultiplier = 0.8;
  } else if (zone === ParkZone.FOOD_COURT) {
    zoneMultiplier = hour >= 11 && hour <= 14 ? 1.3 : 0.9;
  }

  return Math.min(100, (basePattern as any)[hour] * zoneMultiplier);
};

const generateEntryReason = (
  confidence: number,
  hour: number,
  isWeekend: boolean,
  weatherData?: any
): string => {
  const reasons: string[] = [];

  if (confidence >= 85) {
    reasons.push('此时入园客流量极少');
  } else if (confidence >= 70) {
    reasons.push('此时入园人数较少，体验较佳');
  } else if (confidence >= 55) {
    reasons.push('客流量适中，可正常游玩');
  } else if (confidence >= 40) {
    reasons.push('已进入高峰期，建议优先体验热门项目');
  } else {
    reasons.push('高峰时段，建议使用快速通道或错峰游玩');
  }

  if (hour >= 9 && hour <= 10) {
    reasons.push('早入园可避开人流高峰');
  } else if (hour >= 16 && hour <= 17) {
    reasons.push('傍晚时段排队时间普遍较短');
  }

  if (isWeekend && confidence >= 70) {
    reasons.push('周末难得的低峰时段');
  }

  if (weatherData && weatherData.condition === 'sunny' && confidence >= 70) {
    reasons.push('天气晴好，适合户外项目');
  }

  return reasons.join('，');
};

const generateDefaultRecommendations = (date: Date): IRecommendation[] => {
  const hours = [9, 10, 16, 15, 11, 14, 13, 12, 17];
  const confidences = [85, 75, 70, 60, 55, 50, 40, 35, 45];
  
  return hours.map((hour, index) => {
    const suggestedDate = new Date(date);
    suggestedDate.setHours(hour, 0, 0, 0);
    
    return {
      suggestedTime: suggestedDate,
      confidence: confidences[index],
      estimatedWaitTime: Math.round((100 - confidences[index]) * 0.5),
      reason: generateEntryReason(confidences[index], hour, false)
    };
  });
};

export const generateOptimizedRoute = async (
  visitorId: string,
  startLocation?: { latitude: number; longitude: number }
): Promise<IOptimizedRoute> => {
  try {
    const visitor = await Visitor.findById(visitorId);
    if (!visitor) {
      throw new Error('Visitor not found');
    }

    const attractions = await Attraction.find({
      status: 'operational'
    });

    if (attractions.length === 0) {
      return {
        steps: [],
        totalEstimatedTime: 0,
        totalWalkingDistance: 0,
        estimatedSatisfaction: 0
      };
    }

    const visitorPrefs = visitor.preferences;
    const visited = new Set(visitor.visitedAttractions.map((id) => id.toString()));
    const unvisitedAttractions = attractions.filter((a) => !visited.has(a._id.toString()));

    let currentPos = startLocation;
    if (!currentPos && visitor.currentLocation) {
      currentPos = visitor.currentLocation;
    }
    if (!currentPos) {
      const firstAttraction = unvisitedAttractions[0];
      currentPos = {
        latitude: firstAttraction.coordinates.latitude,
        longitude: firstAttraction.coordinates.longitude
      };
    }

    const maxWaitTime = visitorPrefs.maxWaitTime || 60;
    const thrillLevel = visitorPrefs.thrillLevel || 50;

    const scoredAttractions = unvisitedAttractions.map((attraction) => {
      const distance = calculateDistance(currentPos!, {
        latitude: attraction.coordinates.latitude,
        longitude: attraction.coordinates.longitude
      });

      let score = 0;
      const typeMatch = visitorPrefs.favoriteTypes.includes(attraction.type);
      if (typeMatch) {
        score += 35;
      }

      score += attraction.popularityScore * 0.25;

      if (attraction.type === AttractionType.ROLLER_COASTER || attraction.type === AttractionType.THRILL_RIDE) {
        score += (thrillLevel / 100) * 15;
      }

      if (attraction.currentWaitTime <= maxWaitTime) {
        score += 20;
      } else {
        score -= Math.min(30, (attraction.currentWaitTime - maxWaitTime) * 0.5);
      }

      score -= Math.min(25, (distance / 500) * 10);

      if (attraction.isVirtualQueueEnabled) {
        score += 10;
      }

      return {
        attraction,
        score: Math.max(0, score),
        distance
      };
    });

    scoredAttractions.sort((a, b) => b.score - a.score);

    const candidateAttractions = scoredAttractions.slice(0, Math.min(12, scoredAttractions.length));
    
    const optimizedRoute = nearestNeighborTSP(candidateAttractions, currentPos!);

    const steps: IRouteStep[] = [];
    let totalTime = 0;
    let totalDistance = 0;
    let currentLocation = currentPos!;

    const maxSteps = Math.min(8, optimizedRoute.length);
    
    for (let i = 0; i < maxSteps; i++) {
      const { attraction, distance } = optimizedRoute[i];
      const walkingTime = estimateWalkingTime(distance);
      const arrivalTime = new Date(Date.now() + totalTime * 60000);

      const predictedWait = predictWaitTimeAtTime(attraction, arrivalTime);

      steps.push({
        attractionId: attraction._id.toString(),
        attractionName: attraction.name,
        estimatedArrivalTime: arrivalTime,
        estimatedWaitTime: predictedWait,
        walkingTime,
        zone: attraction.zone
      });

      totalTime += walkingTime + predictedWait + attraction.duration;
      totalDistance += distance;
      currentLocation = attraction.coordinates;
    }

    const totalWaitTime = steps.reduce((sum, step) => sum + step.estimatedWaitTime, 0);
    const avgWaitTime = steps.length > 0 ? totalWaitTime / steps.length : 0;
    const preferenceMatchScore = steps.filter((step) => {
      const attr = unvisitedAttractions.find((a) => a._id.toString() === step.attractionId);
      return attr && visitorPrefs.favoriteTypes.includes(attr.type);
    }).length / Math.max(1, steps.length) * 100;

    const estimatedSatisfaction = Math.round(
      Math.min(100, Math.max(0,
        (100 - avgWaitTime * 0.8) * 0.5 +
        preferenceMatchScore * 0.3 +
        (100 - Math.min(totalDistance / 100, 30)) * 0.2
      ))
    );

    return {
      steps,
      totalEstimatedTime: Math.round(totalTime),
      totalWalkingDistance: Math.round(totalDistance),
      estimatedSatisfaction
    };
  } catch (error) {
    logger.error('Error generating optimized route:', error);
    throw error;
  }
};

const nearestNeighborTSP = (
  attractions: { attraction: any; score: number; distance: number }[],
  start: { latitude: number; longitude: number }
): { attraction: any; distance: number }[] => {
  if (attractions.length === 0) return [];

  const remaining = [...attractions];
  const route: { attraction: any; distance: number }[] = [];
  let currentPos = { ...start };

  while (remaining.length > 0) {
    let nearestIndex = 0;
    let nearestDistance = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const distance = calculateDistance(currentPos, {
        latitude: remaining[i].attraction.coordinates.latitude,
        longitude: remaining[i].attraction.coordinates.longitude
      });

      const adjustedDistance = distance * (1 - remaining[i].score / 200);

      if (adjustedDistance < nearestDistance) {
        nearestDistance = adjustedDistance;
        nearestIndex = i;
      }
    }

    const selected = remaining.splice(nearestIndex, 1)[0];
    const actualDistance = calculateDistance(currentPos, {
      latitude: selected.attraction.coordinates.latitude,
      longitude: selected.attraction.coordinates.longitude
    });

    route.push({
      attraction: selected.attraction,
      distance: actualDistance
    });

    currentPos = {
      latitude: selected.attraction.coordinates.latitude,
      longitude: selected.attraction.coordinates.longitude
    };
  }

  return route;
};

const predictWaitTimeAtTime = (attraction: any, arrivalTime: Date): number => {
  const hour = arrivalTime.getHours();
  
  let timeFactor = 1;
  if (hour >= 11 && hour <= 14) {
    timeFactor = 1.3;
  } else if (hour >= 16 && hour <= 18) {
    timeFactor = 0.8;
  } else if (hour >= 9 && hour <= 10) {
    timeFactor = 0.7;
  }

  const historicalWait = attraction.averageWaitTime || attraction.currentWaitTime;
  const predictedWait = Math.round(historicalWait * timeFactor * 0.6 + attraction.currentWaitTime * 0.4);

  return Math.max(0, predictedWait);
};

export const getAttractionRecommendations = async (
  visitorId: string,
  limit: number = 5
): Promise<any[]> => {
  try {
    const visitor = await Visitor.findById(visitorId);
    if (!visitor) {
      throw new Error('Visitor not found');
    }

    const attractions = await Attraction.find({
      status: 'operational'
    });

    const visited = new Set(visitor.visitedAttractions.map((id) => id.toString()));
    const visitorLocation = visitor.currentLocation;

    const recommendations = attractions.map((attraction) => {
      let score = 0;

      if (!visited.has(attraction._id.toString())) {
        score += 25;
      }

      if (visitor.preferences.favoriteTypes.includes(attraction.type)) {
        score += 30;
      }

      score += attraction.popularityScore * 0.3;

      const waitPenalty = Math.min(attraction.currentWaitTime, 90);
      score -= waitPenalty * 0.4;

      if (visitorLocation) {
        const distance = calculateDistance(visitorLocation, {
          latitude: attraction.coordinates.latitude,
          longitude: attraction.coordinates.longitude
        });
        score -= Math.min(15, distance / 200);
      }

      if (attraction.isVirtualQueueEnabled) {
        score += 15;
      }

      if (visitor.currentZone === attraction.zone) {
        score += 10;
      }

      return {
        attraction,
        score: Math.max(0, score),
        matchReason: generateMatchReason(attraction, visitor, visited)
      };
    });

    recommendations.sort((a, b) => b.score - a.score);

    return recommendations.slice(0, limit).map((r) => ({
      ...r.attraction.toObject(),
      matchScore: Math.round(r.score),
      matchReason: r.matchReason
    }));
  } catch (error) {
    logger.error('Error getting attraction recommendations:', error);
    throw error;
  }
};

const generateMatchReason = (attraction: any, visitor: any, visited: Set<string>): string => {
  const reasons = [];

  if (visitor.preferences.favoriteTypes.includes(attraction.type)) {
    reasons.push('符合您的偏好类型');
  }

  if (!visited.has(attraction._id.toString())) {
    reasons.push('您还未体验');
  }

  if (attraction.popularityScore >= 85) {
    reasons.push('园区热门项目');
  }

  if (attraction.currentWaitTime <= 10) {
    reasons.push('几乎无需排队');
  } else if (attraction.currentWaitTime <= 20) {
    reasons.push('排队时间较短');
  }

  if (attraction.isVirtualQueueEnabled) {
    reasons.push('支持虚拟排队');
  }

  if (visitor.currentZone === attraction.zone) {
    reasons.push('就在您当前所在园区');
  }

  return reasons.length > 0 ? reasons.join('，') : '推荐尝试';
};
