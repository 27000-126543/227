import { Request, Response, NextFunction } from 'express';
import {
  generateDailyReport,
  exportReportToExcel,
  getReports
} from '../services/reportService';

export const createDailyReport = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { date } = req.body;

    const targetDate = date ? new Date(date) : new Date();
    const report = await generateDailyReport(targetDate);

    res.status(200).json({
      success: true,
      data: report,
      message: 'Daily report generated successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const exportReportExcel = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { reportId } = req.params;

    const buffer = await exportReportToExcel(reportId);
    const fileName = `report_${reportId}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);

    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const getReportList = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { startDate, endDate, type = 'daily' } = req.query;

    const start = startDate ? new Date(startDate as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate as string) : new Date();

    const reports = await getReports(start, end, type as string);

    res.status(200).json({
      success: true,
      data: reports
    });
  } catch (error) {
    next(error);
  }
};
