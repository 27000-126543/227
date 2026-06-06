import Report from '../models/Report';
import Visitor from '../models/Visitor';
import Attraction from '../models/Attraction';
import Queue from '../models/Queue';
import VirtualQueue from '../models/VirtualQueue';
import Shift from '../models/Shift';
import logger from '../utils/logger';
import ExcelJS from 'exceljs';

export const generateDailyReport = async (date: Date): Promise<any> => {
  try {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const totalVisitors = await Visitor.countDocuments({
      entryTime: {
        $gte: startOfDay,
        $lte: endOfDay
      }
    });

    const attractions = await Attraction.find({});
    const attractionStats = [];
    let totalWaitTime = 0;
    let waitTimeCount = 0;
    let maxWaitTime = 0;

    for (const attraction of attractions) {
      const queues = await Queue.find({
        attractionId: attraction._id,
        createdAt: {
          $gte: startOfDay,
          $lte: endOfDay
        }
      });

      const waitTimes = queues.map((q) => q.estimatedWaitTime);
      const avgWait = waitTimes.length > 0
        ? waitTimes.reduce((sum, w) => sum + w, 0) / waitTimes.length
        : 0;

      const maxWait = waitTimes.length > 0 ? Math.max(...waitTimes) : 0;
      const minWait = waitTimes.length > 0 ? Math.min(...waitTimes) : 0;

      totalWaitTime += avgWait * waitTimes.length;
      waitTimeCount += waitTimes.length;
      maxWaitTime = Math.max(maxWaitTime, maxWait);

      const virtualQueue = await VirtualQueue.findOne({ attractionId: attraction._id });
      const throughput = virtualQueue
        ? virtualQueue.bookings.filter((b) => b.status === 'completed' || b.status === 'checked_in').length
        : Math.round(attraction.throughput * 8);

      attractionStats.push({
        attractionId: attraction._id,
        attractionName: attraction.name,
        zone: attraction.zone,
        totalVisitors: throughput,
        throughput,
        averageWaitTime: Math.round(avgWait),
        maxWaitTime: maxWait,
        minWaitTime: minWait,
        operationalHours: 12,
        downtime: 0
      });
    }

    const avgSatisfaction = await calculateAverageSatisfaction(startOfDay, endOfDay);

    const zoneStats = calculateZoneStats(attractionStats);

    const peakHours = await calculatePeakHours(startOfDay, endOfDay);

    const virtualQueueStats = await calculateVirtualQueueStats(startOfDay, endOfDay);

    const staffStats = await calculateStaffStats(date);

    const report = new Report({
      date: startOfDay,
      type: 'daily',
      totalVisitors,
      averageWaitTime: waitTimeCount > 0 ? Math.round(totalWaitTime / waitTimeCount) : 0,
      maxWaitTime,
      averageSatisfaction: avgSatisfaction,
      attractionStats,
      zoneStats,
      peakHours,
      virtualQueueStats,
      staffStats
    });

    await report.save();

    logger.info(`Daily report generated for ${date.toDateString()}`);

    return report;
  } catch (error) {
    logger.error('Error generating daily report:', error);
    throw error;
  }
};

const calculateAverageSatisfaction = async (
  startDate: Date,
  endDate: Date
): Promise<number> => {
  try {
    const visitors = await Visitor.find({
      satisfactionScore: { $exists: true },
      updatedAt: {
        $gte: startDate,
        $lte: endDate
      }
    });

    if (visitors.length === 0) {
      return 0;
    }

    const total = visitors.reduce((sum, v) => sum + (v.satisfactionScore || 0), 0);
    return Math.round((total / visitors.length) * 10) / 10;
  } catch {
    return 0;
  }
};

const calculateZoneStats = (attractionStats: any[]): any[] => {
  const zoneMap = new Map();

  for (const stat of attractionStats) {
    if (!zoneMap.has(stat.zone)) {
      zoneMap.set(stat.zone, {
        zone: stat.zone,
        totalVisitors: 0,
        averageWaitTime: 0,
        attractionsCount: 0,
        waitTimeSum: 0
      });
    }

    const zoneData = zoneMap.get(stat.zone);
    zoneData.totalVisitors += stat.totalVisitors;
    zoneData.waitTimeSum += stat.averageWaitTime;
    zoneData.attractionsCount += 1;
  }

  return Array.from(zoneMap.values()).map((zd: any) => ({
    ...zd,
    averageWaitTime: zd.attractionsCount > 0
      ? Math.round(zd.waitTimeSum / zd.attractionsCount)
      : 0
  }));
};

const calculatePeakHours = async (
  startDate: Date,
  endDate: Date
): Promise<any[]> => {
  try {
    const visitors = await Visitor.find({
      entryTime: {
        $gte: startDate,
        $lte: endDate
      }
    });

    const hourCounts = new Map<number, number>();

    for (const visitor of visitors) {
      if (visitor.entryTime) {
        const hour = visitor.entryTime.getHours();
        hourCounts.set(hour, (hourCounts.get(hour) || 0) + 1);
      }
    }

    return Array.from(hourCounts.entries())
      .map(([hour, visitorCount]) => ({ hour, visitorCount }))
      .sort((a, b) => b.visitorCount - a.visitorCount)
      .slice(0, 5);
  } catch {
    return [];
  }
};

const calculateVirtualQueueStats = async (
  startDate: Date,
  endDate: Date
): Promise<any> => {
  try {
    const virtualQueues = await VirtualQueue.find({
      'bookings.bookedAt': {
        $gte: startDate,
        $lte: endDate
      }
    });

    let totalBookings = 0;
    let completedBookings = 0;
    let totalWaitSaved = 0;

    for (const vq of virtualQueues) {
      const bookings = vq.bookings.filter(
        (b) => b.bookedAt >= startDate && b.bookedAt <= endDate
      );

      totalBookings += bookings.length;
      completedBookings += bookings.filter(
        (b) => b.status === 'completed' || b.status === 'checked_in'
      ).length;
      totalWaitSaved += bookings.length * 20;
    }

    return {
      totalBookings,
      showUpRate: totalBookings > 0
        ? Math.round((completedBookings / totalBookings) * 100)
        : 0,
      averageWaitingSaving: totalBookings > 0
        ? Math.round(totalWaitSaved / totalBookings)
        : 0
    };
  } catch {
    return {
      totalBookings: 0,
      showUpRate: 0,
      averageWaitingSaving: 0
    };
  }
};

const calculateStaffStats = async (date: Date): Promise<any> => {
  try {
    const shifts = await Shift.find({ date });

    let scheduledHours = 0;
    let actualHours = 0;
    let overtimeHours = 0;

    for (const shift of shifts) {
      const shiftDuration = calculateShiftDuration(shift.startTime, shift.endTime);

      for (const assignment of shift.assignments) {
        scheduledHours += shiftDuration;

        if (assignment.checkInTime && assignment.checkOutTime) {
          const actualDuration =
            (assignment.checkOutTime.getTime() - assignment.checkInTime.getTime()) /
            (1000 * 60 * 60);
          actualHours += actualDuration;
          overtimeHours += Math.max(0, actualDuration - shiftDuration);
        }
      }
    }

    return {
      scheduledHours: Math.round(scheduledHours),
      actualHours: Math.round(actualHours),
      overtimeHours: Math.round(overtimeHours * 10) / 10
    };
  } catch {
    return {
      scheduledHours: 0,
      actualHours: 0,
      overtimeHours: 0
    };
  }
};

const calculateShiftDuration = (startTime: string, endTime: string): number => {
  const [startHour, startMin] = startTime.split(':').map(Number);
  const [endHour, endMin] = endTime.split(':').map(Number);

  return (endHour - startHour) + (endMin - startMin) / 60;
};

export const exportReportToExcel = async (
  reportId: string
): Promise<Buffer> => {
  try {
    const report = await Report.findById(reportId);
    if (!report) {
      throw new Error('Report not found');
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Amusement Park System';
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet('运营概览');
    summarySheet.columns = [
      { header: '指标', key: 'metric', width: 30 },
      { header: '数值', key: 'value', width: 20 }
    ];

    summarySheet.addRows([
      { metric: '报告日期', value: report.date.toLocaleDateString() },
      { metric: '游客总数', value: report.totalVisitors },
      { metric: '平均排队时间(分钟)', value: report.averageWaitTime },
      { metric: '最长排队时间(分钟)', value: report.maxWaitTime },
      { metric: '平均满意度', value: report.averageSatisfaction },
      { metric: '虚拟排队预订数', value: report.virtualQueueStats.totalBookings },
      { metric: '虚拟排队到场率(%)', value: report.virtualQueueStats.showUpRate },
      { metric: '平均节省排队时间(分钟)', value: report.virtualQueueStats.averageWaitingSaving }
    ]);

    const attractionSheet = workbook.addWorksheet('项目统计');
    attractionSheet.columns = [
      { header: '园区', key: 'zone', width: 15 },
      { header: '项目名称', key: 'name', width: 25 },
      { header: '游客数', key: 'visitors', width: 12 },
      { header: '平均排队(分)', key: 'avgWait', width: 12 },
      { header: '最长排队(分)', key: 'maxWait', width: 12 },
      { header: '最短排队(分)', key: 'minWait', width: 12 },
      { header: '运营时长(小时)', key: 'operational', width: 15 }
    ];

    report.attractionStats.forEach((stat: any) => {
      attractionSheet.addRow({
        zone: stat.zone,
        name: stat.attractionName,
        visitors: stat.totalVisitors,
        avgWait: stat.averageWaitTime,
        maxWait: stat.maxWaitTime,
        minWait: stat.minWaitTime,
        operational: stat.operationalHours
      });
    });

    const zoneSheet = workbook.addWorksheet('园区统计');
    zoneSheet.columns = [
      { header: '园区', key: 'zone', width: 20 },
      { header: '游客总数', key: 'visitors', width: 15 },
      { header: '平均排队(分)', key: 'avgWait', width: 15 },
      { header: '项目数量', key: 'attractions', width: 12 }
    ];

    report.zoneStats.forEach((stat: any) => {
      zoneSheet.addRow({
        zone: stat.zone,
        visitors: stat.totalVisitors,
        avgWait: stat.averageWaitTime,
        attractions: stat.attractionsCount
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as unknown as Buffer;
  } catch (error) {
    logger.error('Error exporting report to Excel:', error);
    throw error;
  }
};

export const getReports = async (
  startDate: Date,
  endDate: Date,
  type: string = 'daily'
): Promise<any[]> => {
  try {
    const reports = await Report.find({
      date: {
        $gte: startDate,
        $lte: endDate
      },
      type
    }).sort({ date: -1 });

    return reports;
  } catch (error) {
    logger.error('Error getting reports:', error);
    throw error;
  }
};
