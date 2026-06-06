import { Request, Response, NextFunction } from 'express';
import {
  getEntryTimeRecommendations,
  generateOptimizedRoute,
  getAttractionRecommendations
} from '../services/recommendationService';
import { ParkZone } from '../types';

export const getEntryRecommendations = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { date, preferredZones } = req.query;

    const targetDate = date ? new Date(date as string) : new Date();
    const zones = preferredZones
      ? (preferredZones as string).split(',').map((z) => z as ParkZone)
      : undefined;

    const recommendations = await getEntryTimeRecommendations(targetDate, zones);

    res.status(200).json({
      success: true,
      data: recommendations
    });
  } catch (error) {
    next(error);
  }
};

export const getOptimizedRoute = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { visitorId } = req.params;
    const { latitude, longitude } = req.query;

    const startLocation = latitude && longitude
      ? {
          latitude: parseFloat(latitude as string),
          longitude: parseFloat(longitude as string)
        }
      : undefined;

    const route = await generateOptimizedRoute(visitorId, startLocation);

    res.status(200).json({
      success: true,
      data: route
    });
  } catch (error) {
    next(error);
  }
};

export const getRecommendedAttractions = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { visitorId } = req.params;
    const { limit = 5 } = req.query;

    const recommendations = await getAttractionRecommendations(
      visitorId,
      parseInt(limit as string)
    );

    res.status(200).json({
      success: true,
      data: recommendations
    });
  } catch (error) {
    next(error);
  }
};
