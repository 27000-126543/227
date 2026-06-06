import Park from '../models/Park';
import Attraction from '../models/Attraction';
import Visitor from '../models/Visitor';
import { IRecommendation, IOptimizedRoute, IRouteStep, ParkZone, AttractionType } from '../types';
import logger from '../utils/logger';
import { calculateDistance, estimateWalkingTime } from '../utils/distance';

export const getEntryTimeRecommendations = async (
  date: Date,
  preferredZones?: ParkZone[]
): Promise<IRecommendation[]> => {
  try {
    const parks = await Park.find({ isActive: true });
    const recommendations: IRecommendation[] = [];

    const hours = [9, 10, 11, 12, 13, 14, 15, 16];
    const dayOfWeek = date.getDay();

    for (const hour of hours) {
      let totalCongestion = 0;
      let totalWeight = 0;

      for (const park of parks) {
        if (preferredZones && preferredZones.length > 0 && !preferredZones.includes(park.zone)) {
          const historicalData = park.historicalData.find(
            (d) => d.date.getDay() === dayOfWeek
          );

          if (historicalData && historicalData.occupancy[hour]) {
            totalCongestion += historicalData.occupancy[hour];
            totalWeight += park.congestionLevel;
          } else {
            totalCongestion += park.congestionLevel;
          }
        }
      }

      const avgCongestion = totalWeight > 0 ? totalCongestion / totalWeight : 50;
      const estimatedWait = Math.round(avgCongestion * 0.8);
      const confidence = Math.round(100 - avgCongestion);

      const suggestedDate = new Date(date);
      suggestedDate.setHours(hour, 0, 0, 0);

      let reason = '';
      if (confidence >= 80) {
        reason = '预计客流量较少，推荐此时入园体验最佳';
      } else if (confidence >= 60) {
        reason = '客流量适中，可正常游玩';
      } else {
        reason = '高峰期，但仍可入园，建议使用快速通道';
      }

      recommendations.push({
        suggestedTime: suggestedDate,
        confidence,
        estimatedWaitTime: estimatedWait,
        reason
      });
    }

    return recommendations.sort((a, b) => b.confidence - a.confidence);
  } catch (error) {
    logger.error('Error generating entry time recommendations:', error);
    throw error;
  }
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
      status: 'operational',
      isVirtualQueueEnabled: false
    }).populate('park');

    const visitorPrefs = visitor.preferences;
    const visited = visitor.visitedAttractions.map((id) => id.toString());

    const unvisitedAttractions = attractions.filter(
      (a) => !visited.includes(a._id.toString())
    );

    let currentLocation = startLocation;
    if (!currentLocation && visitor.currentLocation) {
      currentLocation = visitor.currentLocation;
    }
    if (!currentLocation) {
      currentLocation = { latitude: 31.2304, longitude: 121.4737 };
    }

    const scoredAttractions = unvisitedAttractions.map((attraction) => {
      let score = 0;

      if (visitorPrefs.favoriteTypes.includes(attraction.type)) {
        score += 30;
      }

      score += attraction.popularityScore * 0.3;

      const waitTimePenalty = Math.min(attraction.currentWaitTime, 60);
      score -= waitTimePenalty * 0.5;

      const distance = calculateDistance(currentLocation!, {
        latitude: attraction.coordinates.latitude,
        longitude: attraction.coordinates.longitude
      });
      const distancePenalty = Math.min(distance / 100, 20);
      score -= distancePenalty;

      return { attraction, score, distance };
    });

    scoredAttractions.sort((a, b) => b.score - a.score);

    const steps: IRouteStep[] = [];
    let totalTime = 0;
    let totalDistance = 0;
    let currentPos = currentLocation!;

    for (let i = 0; i < Math.min(8, scoredAttractions.length); i++) {
      const { attraction, distance } = scoredAttractions[i];
      const walkingTime = estimateWalkingTime(distance);
      const arrivalTime = new Date(Date.now() + totalTime * 60000);

      steps.push({
        attractionId: attraction._id.toString(),
        attractionName: attraction.name,
        estimatedArrivalTime: arrivalTime,
        estimatedWaitTime: attraction.currentWaitTime,
        walkingTime,
        zone: attraction.zone
      });

      totalTime += walkingTime + attraction.currentWaitTime + attraction.duration;
      totalDistance += distance;
      currentPos = attraction.coordinates;
    }

    const estimatedSatisfaction = Math.min(
      100,
      steps.reduce((sum, step) => sum + Math.max(0, 100 - step.estimatedWaitTime), 0) /
        Math.max(1, steps.length)
    );

    return {
      steps,
      totalEstimatedTime: totalTime,
      totalWalkingDistance: Math.round(totalDistance),
      estimatedSatisfaction: Math.round(estimatedSatisfaction)
    };
  } catch (error) {
    logger.error('Error generating optimized route:', error);
    throw error;
  }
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

    const visited = visitor.visitedAttractions.map((id) => id.toString());
    const unvisited = attractions.filter((a) => !visited.includes(a._id.toString()));

    const recommendations = unvisited.map((attraction) => {
      let score = 0;

      if (visitor.preferences.favoriteTypes.includes(attraction.type)) {
        score += 40;
      }

      score += attraction.popularityScore * 0.4;

      score -= attraction.currentWaitTime * 0.3;

      return {
        attraction,
        score,
        matchReason: getMatchReason(attraction, visitor.preferences.favoriteTypes)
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

const getMatchReason = (attraction: any, favoriteTypes: string[]): string => {
  const reasons = [];

  if (favoriteTypes.includes(attraction.type)) {
    reasons.push('符合您的偏好类型');
  }

  if (attraction.popularityScore >= 80) {
    reasons.push('热门项目');
  }

  if (attraction.currentWaitTime <= 15) {
    reasons.push('排队时间短');
  }

  return reasons.length > 0 ? reasons.join('，') : '推荐尝试';
};
