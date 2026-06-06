import { Request, Response, NextFunction } from 'express';
import {
  generateDailySchedule,
  requestShiftSwap,
  approveShiftSwap,
  getEmployeeSchedule
} from '../services/schedulingService';

export const createDailySchedule = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { date } = req.body;

    const targetDate = date ? new Date(date) : new Date();
    const shifts = await generateDailySchedule(targetDate);

    res.status(200).json({
      success: true,
      data: shifts,
      message: `Generated ${shifts.length} shifts for ${targetDate.toDateString()}`
    });
  } catch (error) {
    next(error);
  }
};

export const createShiftSwapRequest = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { employeeId, shiftId, targetEmployeeId, reason } = req.body;

    const shift = await requestShiftSwap(employeeId, shiftId, targetEmployeeId, reason);

    res.status(200).json({
      success: true,
      data: shift,
      message: 'Shift swap request submitted successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const reviewShiftSwap = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { managerId, shiftId, approved } = req.body;

    await approveShiftSwap(managerId, shiftId, approved);

    res.status(200).json({
      success: true,
      message: `Shift swap ${approved ? 'approved' : 'rejected'} successfully`
    });
  } catch (error) {
    next(error);
  }
};

export const getScheduleForEmployee = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { employeeId } = req.params;
    const { startDate, endDate } = req.query;

    const start = startDate ? new Date(startDate as string) : new Date();
    const end = endDate
      ? new Date(endDate as string)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const schedule = await getEmployeeSchedule(employeeId, start, end);

    res.status(200).json({
      success: true,
      data: schedule
    });
  } catch (error) {
    next(error);
  }
};
