import Shift from '../models/Shift';
import Employee from '../models/Employee';
import Park from '../models/Park';
import Attraction from '../models/Attraction';
import Report from '../models/Report';
import logger from '../utils/logger';
import { emitToStaff } from './socketService';
import { EmployeeRole, ShiftType, ParkZone } from '../types';

export const generateDailySchedule = async (date: Date): Promise<any[]> => {
  try {
    const dayOfWeek = date.getDay();
    const dayName = getDayName(dayOfWeek);
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    const parks = await Park.find({ isActive: true });
    const attractions = await Attraction.find({ status: 'operational' });
    const employees = await Employee.find({ status: 'active' });

    if (employees.length === 0) {
      logger.warn('No active employees found for scheduling');
      return [];
    }

    const predictedVisitors = await predictVisitorCount(date);
    const zoneStaffRequirements = calculateZoneStaffRequirements(
      predictedVisitors,
      attractions,
      parks
    );

    const shifts: any[] = [];
    const assignedEmployees = new Set<string>();

    for (const park of parks) {
      const parkAttractions = attractions.filter((a) => a.zone === park.zone);
      const zoneRequirement = zoneStaffRequirements[park.zone] || { morning: 2, afternoon: 3, evening: 2 };

      const morningShift = await createOptimizedShift(
        date,
        ShiftType.MORNING,
        park.zone,
        parkAttractions,
        employees,
        zoneRequirement.morning,
        dayName,
        assignedEmployees,
        isWeekend
      );
      if (morningShift) shifts.push(morningShift);

      const afternoonShift = await createOptimizedShift(
        date,
        ShiftType.AFTERNOON,
        park.zone,
        parkAttractions,
        employees,
        zoneRequirement.afternoon,
        dayName,
        assignedEmployees,
        isWeekend
      );
      if (afternoonShift) shifts.push(afternoonShift);

      const eveningShift = await createOptimizedShift(
        date,
        ShiftType.EVENING,
        park.zone,
        parkAttractions,
        employees,
        zoneRequirement.evening,
        dayName,
        assignedEmployees,
        isWeekend
      );
      if (eveningShift) shifts.push(eveningShift);
    }

    logger.info(
      `Generated ${shifts.length} shifts for ${date.toDateString()}, ` +
      `predicted visitors: ${predictedVisitors}, ` +
      `assigned employees: ${assignedEmployees.size}`
    );

    return shifts;
  } catch (error) {
    logger.error('Error generating daily schedule:', error);
    throw error;
  }
};

const createOptimizedShift = async (
  date: Date,
  shiftType: ShiftType,
  zone: string,
  attractions: any[],
  employees: any[],
  requiredCount: number,
  dayName: string,
  assignedEmployees: Set<string>,
  isWeekend: boolean
): Promise<any | null> => {
  try {
    const shiftTimes: Record<string, { start: string; end: string; hours: number }> = {
      [ShiftType.MORNING]: { start: '08:00', end: '16:00', hours: 8 },
      [ShiftType.AFTERNOON]: { start: '12:00', end: '20:00', hours: 8 },
      [ShiftType.EVENING]: { start: '16:00', end: '22:00', hours: 6 },
      [ShiftType.FULL]: { start: '09:00', end: '18:00', hours: 9 }
    };

    const shiftHours = shiftTimes[shiftType].hours;

    const availableEmployees = employees.filter((emp) => {
      if (assignedEmployees.has(emp._id.toString())) return false;

      const isAvailable = (emp.availability as any)?.[dayName] ?? true;
      if (!isAvailable) return false;

      const preferredShift = emp.workHoursPreferences?.preferredShift || 'any';
      const shiftPrefMatch = preferredShift === 'any' || preferredShift === shiftType;
      if (!shiftPrefMatch) return false;

      const maxHours = emp.workHoursPreferences?.maxHoursPerWeek || 40;
      if (maxHours < shiftHours) return false;

      return true;
    });

    if (availableEmployees.length === 0) {
      logger.debug(`No available employees for ${zone} ${shiftType}`);
      return null;
    }

    const requiredRoles = calculateOptimalRoleDistribution(
      requiredCount,
      attractions,
      zone,
      isWeekend
    );

    const scoredCandidates = availableEmployees.map((emp) => ({
      employee: emp,
      score: scoreEmployeeForShift(emp, shiftType, zone, attractions)
    }));

    scoredCandidates.sort((a, b) => b.score - a.score);

    const assignments: any[] = [];
    const roleFulfillment: Record<string, number> = {};

    for (const req of requiredRoles) {
      roleFulfillment[req.role] = 0;
    }

    for (const { employee } of scoredCandidates) {
      if (assignments.length >= requiredCount) break;

      const role = employee.role;
      const roleRequirement = requiredRoles.find((r) => r.role === role);
      
      if (roleRequirement && (roleFulfillment[role] || 0) < roleRequirement.count) {
        assignments.push({
          employeeId: employee._id,
          role: role,
          status: 'scheduled'
        });
        roleFulfillment[role] = (roleFulfillment[role] || 0) + 1;
        assignedEmployees.add(employee._id.toString());
      }
    }

    for (const { employee } of scoredCandidates) {
      if (assignments.length >= requiredCount) break;
      if (assignedEmployees.has(employee._id.toString())) continue;

      assignments.push({
        employeeId: employee._id,
        role: employee.role,
        status: 'scheduled'
      });
      assignedEmployees.add(employee._id.toString());
    }

    if (assignments.length === 0) {
      return null;
    }

    const shift = new Shift({
      date,
      shiftType,
      startTime: shiftTimes[shiftType].start,
      endTime: shiftTimes[shiftType].end,
      zone,
      requiredRoles,
      assignments,
      isApproved: false,
      notes: `Auto-generated schedule for ${zone} - ${shiftType}`
    });

    await shift.save();

    for (const assignment of assignments) {
      emitToStaff(assignment.employeeId.toString(), 'new_shift_assignment', {
        shiftId: shift._id,
        date,
        shiftType,
        zone,
        startTime: shift.startTime,
        endTime: shift.endTime,
        role: assignment.role,
        message: `您已被安排到 ${zone} 区域的${getShiftTypeName(shiftType)}班次`
      });
    }

    logger.info(
      `Created shift: ${zone} ${shiftType}, ` +
      `assigned ${assignments.length}/${requiredCount} employees`
    );

    return shift;
  } catch (error) {
    logger.error('Error creating optimized shift:', error);
    return null;
  }
};

const scoreEmployeeForShift = (
  employee: any,
  shiftType: ShiftType,
  zone: string,
  attractions: any[]
): number => {
  let score = 0;

  if (employee.currentLocation?.zone === zone) {
    score += 25;
  }

  const hasZoneExperience = employee.skills?.some((skill: string) => 
    skill.toLowerCase().includes(zone.toLowerCase()) ||
    skill.toLowerCase().includes('all')
  );
  if (hasZoneExperience) {
    score += 20;
  }

  const attractionsInZone = attractions.length;
  const hasRelevantSkill = employee.skills?.some((skill: string) =>
    attractions.some((attr) => 
      attr.type?.toLowerCase().includes(skill.toLowerCase()) ||
      skill.toLowerCase().includes(attr.type?.toLowerCase())
    )
  );
  if (hasRelevantSkill) {
    score += 25;
  }

  const preferredShift = employee.workHoursPreferences?.preferredShift || 'any';
  if (preferredShift === shiftType) {
    score += 20;
  } else if (preferredShift === 'any') {
    score += 10;
  }

  score += (employee.performanceScore || 80) * 0.1;

  if (employee.role === EmployeeRole.RIDE_OPERATOR && attractionsInZone > 0) {
    score += 15;
  } else if (employee.role === EmployeeRole.FOOD_SERVICE && zone === ParkZone.FOOD_COURT) {
    score += 15;
  }

  return score;
};

const calculateOptimalRoleDistribution = (
  totalStaff: number,
  attractions: any[],
  zone: string,
  isWeekend: boolean
): { role: EmployeeRole; count: number }[] => {
  const distribution: { role: EmployeeRole; count: number }[] = [];
  const weekendMultiplier = isWeekend ? 1.2 : 1;

  const rideOperators = Math.max(1, Math.ceil(attractions.length * 0.9 * weekendMultiplier));
  distribution.push({ role: EmployeeRole.RIDE_OPERATOR, count: rideOperators });

  if (zone === ParkZone.FOOD_COURT || attractions.some(a => a.type === 'food')) {
    const foodStaff = Math.max(1, Math.ceil(totalStaff * 0.25 * weekendMultiplier));
    distribution.push({ role: EmployeeRole.FOOD_SERVICE, count: foodStaff });
  }

  const securityStaff = Math.max(1, Math.ceil(totalStaff * 0.15));
  distribution.push({ role: EmployeeRole.SECURITY, count: securityStaff });

  const cleanerStaff = Math.max(1, Math.ceil(totalStaff * 0.1));
  distribution.push({ role: EmployeeRole.CLEANER, count: cleanerStaff });

  const guestServices = Math.max(1, Math.ceil(totalStaff * 0.1));
  distribution.push({ role: EmployeeRole.GUEST_SERVICES, count: guestServices });

  const totalAssigned = distribution.reduce((sum, d) => sum + d.count, 0);
  if (totalAssigned < totalStaff) {
    const extra = totalStaff - totalAssigned;
    const rideOp = distribution.find(d => d.role === EmployeeRole.RIDE_OPERATOR);
    if (rideOp) {
      rideOp.count += extra;
    }
  }

  return distribution;
};

const predictVisitorCount = async (date: Date): Promise<number> => {
  try {
    const dayOfWeek = date.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const month = date.getMonth();
    const dayOfMonth = date.getDate();

    let baseVisitors = isWeekend ? 12000 : 7000;

    const seasonalMultipliers: Record<number, number> = {
      0: 0.7,
      1: 0.75,
      2: 0.9,
      3: 1.0,
      4: 1.1,
      5: 1.4,
      6: 1.5,
      7: 1.5,
      8: 1.3,
      9: 1.0,
      10: 1.1,
      11: 1.2
    };
    baseVisitors *= seasonalMultipliers[month] || 1;

    const historicalReports = await Report.find({
      date: {
        $gte: new Date(date.getTime() - 30 * 24 * 60 * 60 * 1000),
        $lte: date
      },
      type: 'daily'
    }).sort({ date: -1 }).limit(7);

    if (historicalReports.length > 0) {
      const sameDayReports = historicalReports.filter(
        (r) => new Date(r.date).getDay() === dayOfWeek
      );
      
      if (sameDayReports.length > 0) {
        const avgHistorical = sameDayReports.reduce((sum, r) => sum + r.totalVisitors, 0) / sameDayReports.length;
        baseVisitors = Math.round(baseVisitors * 0.6 + avgHistorical * 0.4);
      } else {
        const avgAll = historicalReports.reduce((sum, r) => sum + r.totalVisitors, 0) / historicalReports.length;
        baseVisitors = Math.round(baseVisitors * 0.7 + avgAll * 0.3);
      }
    }

    if (isWeekend) {
      baseVisitors *= 1.3;
    }

    if (dayOfMonth >= 1 && dayOfMonth <= 7) {
      baseVisitors *= 1.1;
    }

    return Math.round(baseVisitors);
  } catch (error) {
    logger.error('Error predicting visitor count:', error);
    const dayOfWeek = date.getDay();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    return isWeekend ? 12000 : 7000;
  }
};

const calculateZoneStaffRequirements = (
  totalVisitors: number,
  attractions: any[],
  parks: any[]
): Record<string, { morning: number; afternoon: number; evening: number }> => {
  const requirements: Record<string, { morning: number; afternoon: number; evening: number }> = {};

  for (const park of parks) {
    const zoneAttractions = attractions.filter((a) => a.zone === park.zone);
    const zoneCapacity = park.capacity || 5000;
    const capacityRatio = zoneCapacity / Math.max(1, parks.reduce((sum, p) => sum + (p.capacity || 5000), 0));
    
    const zoneVisitors = Math.round(totalVisitors * capacityRatio);
    const baseStaff = Math.max(3, Math.ceil(zoneVisitors / 800));

    const peakMultipliers = {
      morning: 0.7,
      afternoon: 1.0,
      evening: 0.8
    };

    requirements[park.zone] = {
      morning: Math.max(2, Math.ceil(baseStaff * peakMultipliers.morning)),
      afternoon: Math.max(3, Math.ceil(baseStaff * peakMultipliers.afternoon)),
      evening: Math.max(2, Math.ceil(baseStaff * peakMultipliers.evening))
    };
  }

  return requirements;
};

const getDayName = (dayOfWeek: number): string => {
  const days = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday'
  ];
  return days[dayOfWeek];
};

const getShiftTypeName = (shiftType: ShiftType): string => {
  const names: Record<ShiftType, string> = {
    [ShiftType.MORNING]: '早班',
    [ShiftType.AFTERNOON]: '中班',
    [ShiftType.EVENING]: '晚班',
    [ShiftType.FULL]: '全天'
  };
  return names[shiftType] || shiftType;
};

export const requestShiftSwap = async (
  employeeId: string,
  shiftId: string,
  targetEmployeeId: string,
  reason?: string
): Promise<any> => {
  try {
    const shift = await Shift.findById(shiftId);
    if (!shift) {
      throw new Error('Shift not found');
    }

    const assignment = shift.assignments.find(
      (a) => a.employeeId.toString() === employeeId
    );

    if (!assignment) {
      throw new Error('You are not assigned to this shift');
    }

    if (assignment.status !== 'scheduled') {
      throw new Error('Cannot swap a shift that is not in scheduled status');
    }

    const targetEmployee = await Employee.findById(targetEmployeeId);
    if (!targetEmployee || targetEmployee.status !== 'active') {
      throw new Error('Target employee not available');
    }

    const dayOfWeek = new Date(shift.date).getDay();
    const dayName = getDayName(dayOfWeek);
    const targetAvailable = (targetEmployee.availability as any)?.[dayName] ?? true;
    
    if (!targetAvailable) {
      throw new Error('Target employee is not available on this day');
    }

    const targetHasConflict = await Shift.exists({
      date: shift.date,
      shiftType: shift.shiftType,
      'assignments.employeeId': targetEmployeeId,
      'assignments.status': { $in: ['scheduled', 'checked_in'] }
    });

    if (targetHasConflict) {
      throw new Error('Target employee already has a shift at this time');
    }

    assignment.status = 'swapped';
    shift.assignments.push({
      employeeId: targetEmployeeId,
      role: assignment.role,
      status: 'scheduled'
    });

    shift.notes = reason 
      ? `Shift swap requested: ${reason}` 
      : 'Shift swap requested by employee';
    shift.isApproved = false;

    await shift.save();

    const managers = await Employee.find({
      role: EmployeeRole.MANAGER,
      status: 'active'
    });

    for (const manager of managers) {
      emitToStaff(manager._id.toString(), 'shift_swap_pending', {
        shiftId,
        employeeId,
        targetEmployeeId,
        date: shift.date,
        shiftType: shift.shiftType,
        zone: shift.zone,
        reason,
        message: '员工申请调班，请审批'
      });
    }

    emitToStaff(targetEmployeeId, 'shift_swap_invitation', {
      shiftId,
      requestedBy: employeeId,
      date: shift.date,
      shiftType: shift.shiftType,
      zone: shift.zone,
      startTime: shift.startTime,
      endTime: shift.endTime,
      message: '有同事申请与您调班，请确认'
    });

    emitToStaff(employeeId, 'shift_swap_requested', {
      shiftId,
      targetEmployeeId,
      date: shift.date,
      shiftType: shift.shiftType,
      message: '调班申请已提交，等待审批'
    });

    logger.info(`Shift swap requested: ${employeeId} -> ${targetEmployeeId} for shift ${shiftId}`);

    return shift;
  } catch (error) {
    logger.error('Error requesting shift swap:', error);
    throw error;
  }
};

export const approveShiftSwap = async (
  managerId: string,
  shiftId: string,
  approved: boolean,
  rejectionReason?: string
): Promise<void> => {
  try {
    const shift = await Shift.findById(shiftId);
    if (!shift) {
      throw new Error('Shift not found');
    }

    shift.isApproved = approved;
    shift.approvedBy = managerId;
    shift.approvedAt = new Date();

    if (!approved && rejectionReason) {
      shift.notes = `${shift.notes || ''} | Rejected: ${rejectionReason}`;
    }

    await shift.save();

    for (const assignment of shift.assignments) {
      emitToStaff(assignment.employeeId.toString(), 'shift_swap_approved', {
        shiftId,
        approved,
        date: shift.date,
        shiftType: shift.shiftType,
        zone: shift.zone,
        rejectionReason: approved ? undefined : rejectionReason,
        message: approved
          ? '调班申请已批准'
          : `调班申请被拒绝：${rejectionReason || '请选择其他时间'}`
      });
    }

    logger.info(`Shift swap ${approved ? 'approved' : 'rejected'} for shift ${shiftId} by ${managerId}`);
  } catch (error) {
    logger.error('Error approving shift swap:', error);
    throw error;
  }
};

export const getEmployeeSchedule = async (
  employeeId: string,
  startDate: Date,
  endDate: Date
): Promise<any[]> => {
  try {
    const shifts = await Shift.find({
      date: {
        $gte: startDate,
        $lte: endDate
      },
      'assignments.employeeId': employeeId
    }).sort({ date: 1, startTime: 1 });

    return shifts.map((shift) => {
      const assignment = shift.assignments.find(
        (a) => a.employeeId.toString() === employeeId
      );
      return {
        shiftId: shift._id,
        date: shift.date,
        shiftType: shift.shiftType,
        startTime: shift.startTime,
        endTime: shift.endTime,
        zone: shift.zone,
        role: assignment?.role,
        status: assignment?.status,
        isApproved: shift.isApproved,
        checkInTime: assignment?.checkInTime,
        checkOutTime: assignment?.checkOutTime
      };
    });
  } catch (error) {
    logger.error('Error getting employee schedule:', error);
    throw error;
  }
};

export const getStaffingStats = async (date: Date): Promise<any> => {
  try {
    const shifts = await Shift.find({ date });
    
    const stats = {
      totalShifts: shifts.length,
      totalAssigned: 0,
      byZone: {} as Record<string, number>,
      byRole: {} as Record<string, number>,
      byShiftType: {} as Record<string, number>
    };

    for (const shift of shifts) {
      const shiftCount = shift.assignments.length;
      stats.totalAssigned += shiftCount;

      const zoneKey = shift.zone || 'unknown';
      stats.byZone[zoneKey] = (stats.byZone[zoneKey] || 0) + shiftCount;
      stats.byShiftType[shift.shiftType] = (stats.byShiftType[shift.shiftType] || 0) + shiftCount;

      for (const assignment of shift.assignments) {
        stats.byRole[assignment.role] = (stats.byRole[assignment.role] || 0) + 1;
      }
    }

    return stats;
  } catch (error) {
    logger.error('Error getting staffing stats:', error);
    throw error;
  }
};
