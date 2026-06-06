import { Request, Response, NextFunction } from 'express';
import {
  handleWeatherAlert,
  handleEquipmentFailure
} from '../services/emergencyService';
import { checkFoodQueueAndDispatch, notifyManager } from '../services/foodService';
import Alert from '../models/Alert';

export const reportWeather = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const weatherData = req.body;

    await handleWeatherAlert(weatherData);

    res.status(200).json({
      success: true,
      message: 'Weather data processed successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const reportEquipmentIssue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { attractionId, description, severity } = req.body;

    await handleEquipmentFailure(attractionId, description, severity);

    res.status(200).json({
      success: true,
      message: 'Equipment failure reported successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const checkFoodQueue = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { attractionId } = req.params;

    await checkFoodQueueAndDispatch(attractionId);

    res.status(200).json({
      success: true,
      message: 'Food queue checked successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const getActiveAlerts = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { zone } = req.query;

    const query: any = { isActive: true };
    if (zone) {
      query.zone = zone;
    }

    const alerts = await Alert.find(query).sort({ createdAt: -1 }).limit(20);

    res.status(200).json({
      success: true,
      data: alerts
    });
  } catch (error) {
    next(error);
  }
};

export const resolveAlert = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { alertId } = req.params;
    const { resolvedBy } = req.body;

    const alert = await Alert.findByIdAndUpdate(
      alertId,
      {
        isActive: false,
        resolvedAt: new Date(),
        $push: { acknowledgedBy: resolvedBy }
      },
      { new: true }
    );

    if (!alert) {
      res.status(404).json({
        success: false,
        message: 'Alert not found'
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: alert,
      message: 'Alert resolved successfully'
    });
  } catch (error) {
    next(error);
  }
};
