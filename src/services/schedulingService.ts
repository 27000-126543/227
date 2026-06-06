import Shift from '../models/Shift';
import Employee from '../models/Employee';
import Park from '../models/Park';
import Attraction from '../models/Attraction';
import logger from '../utils/logger';
import { emitToStaff } from './socketService';
import { EmployeeRole, ShiftType } from '../types';
import { v4 as uuidv4 } from 'uuid';

export const generateDailySchedule = async (date: Date): Promise<any[]> => {
  try {
    const dayOfWeek = date.getDay();
    const dayName = getDayName(dayOfWeek);

    const parks = await Park.find({ isActive: true });
    const attractions = await Attraction.find({ status: 'operational' });
    const employees = await Employee.find({ status: 'active' });

    const predictedVisitors = predictVisitorCount(date);
    const requiredStaff = calculateRequiredStaff(predictedVisitors, attractions.length);

    const shifts: any[] = [];

    for (const park of parks) {
      const parkAttractions = attractions.filter((a) => a.zone === park.zone);

      const morningShift = await createShiftForZone(
        date,
        ShiftType.MORNING,
        park.zone,
        parkAttractions,
        employees,
        requiredStaff.morning,
        dayName
      );
      if (morningShift) shifts.push(morningShift);

      const afternoonShift = await createShiftForZone(
        date,
        ShiftType.AFTERNOON,
        park.zone,
        parkAttractions,
        employees,
        requiredStaff.afternoon,
        dayName
      );
      if (afternoonShift) shifts.push(afternoonShift);

      const eveningShift = await createShiftForZone(
        date,
        ShiftType.EVENING,
        park.zone,
        parkAttractions,
        employees,
        requiredStaff.evening,
        dayName
      );
      if (eveningShift) shifts.push(eveningShift);
    }

    logger.info(`Generated ${shifts.length} shifts for ${date.toDateString()}`);
    return shifts;
  } catch (error) {
    logger.error('Error generating daily schedule:', error);
    throw error;
  }
};

const createShiftForZone = async (
  date: Date,
  shiftType: ShiftType,
  zone: string,
  attractions: any[],
  employees: any[],
  requiredCount: number,
  dayName: string
): Promise<any | null> => {
  const shiftTimes = {
    [ShiftType.MORNING]: { start: '08:00', end: '16:00' },
    [ShiftType.AFTERNOON]: { start: '12:00', end: '20:00' },
    [ShiftType.EVENING]: { start: '16:00', end: '22:00' }
  };

  const availableEmployees = employees.filter((emp) => {
    const isAvailable = (emp.availability as any)[dayName];
    const prefersShift =
      emp.workHoursPreferences.preferredShift === 'any' ||
      emp.workHoursPreferences.preferredShift === shiftType;
    return isAvailable && prefersShift;
  });

  if (availableEmployees.length === 0) {
    return null;
  }

  const requiredRoles = [
    { role: EmployeeRole.RIDE_OPERATOR, count: Math.ceil(attractions.length * 0.8) },
    { role: EmployeeRole.FOOD_SERVICE, count: Math.ceil(requiredCount * 0.2) },
    { role: EmployeeRole.SECURITY, count: Math.ceil(requiredCount * 0.1) },
    { role: EmployeeRole.CLEANER, count: Math.ceil(requiredCount * 0.1) },
    { role: EmployeeRole.GUEST_SERVICES, count: Math.ceil(requiredCount * 0.1) }
  ];

  const assignments = [];

  for (const req of requiredRoles) {
    const roleEmployees = availableEmployees.filter((e) => e.role === req.role);
    const selected = roleEmployees.slice(0, req.count);

    for (const emp of selected) {
      assignments.push({
        employeeId: emp._id,
        role: emp.role,
        status: 'scheduled'
      });
    }
  }

  const shift = new Shift({
    date,
    shiftType,
    startTime: shiftTimes[shiftType].start,
    endTime: shiftTimes[shiftType].end,
    zone,
    requiredRoles,
    assignments,
    isApproved: false
  });

  await shift.save();

  assignments.forEach((assignment) => {
    emitToStaff(assignment.employeeId.toString(), 'new_shift_assignment', {
      shiftId: shift._id,
      date,
      shiftType,
      zone,
      startTime: shift.startTime,
      endTime: shift.endTime
    });
  });

  return shift;
};

const predictVisitorCount = (date: Date): number => {
  const dayOfWeek = date.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const month = date.getMonth();

  let base = isWeekend ? 15000 : 8000;

  if (month >= 5 && month <= 7) {
    base *= 1.5;
  }

  if (month === 0 || month === 1) {
    base *= 0.7;
  }

  return Math.round(base);
};

const calculateRequiredStaff = (visitorCount: number, attractionCount: number) => {
  const baseRatio = visitorCount / 100;

  return {
    morning: Math.ceil(baseRatio * 0.8 + attractionCount * 0.5),
    afternoon: Math.ceil(baseRatio * 1.2 + attractionCount * 0.8),
    evening: Math.ceil(baseRatio * 1.0 + attractionCount * 0.6)
  };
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

    const targetEmployee = await Employee.findById(targetEmployeeId);
    if (!targetEmployee || targetEmployee.status !== 'active') {
      throw new Error('Target employee not available');
    }

    assignment.status = 'swapped';
    shift.assignments.push({
      employeeId: targetEmployeeId,
      role: assignment.role,
      status: 'scheduled'
    });

    shift.notes = reason ? `Swap requested: ${reason}` : 'Swap requested';
    shift.isApproved = false;

    await shift.save();

    const managers = await Employee.find({
      role: EmployeeRole.MANAGER,
      status: 'active'
    });

    managers.forEach((manager) => {
      emitToStaff(manager._id.toString(), 'shift_swap_pending', {
        shiftId,
        employeeId,
        targetEmployeeId,
        reason
      });
    });

    emitToStaff(targetEmployeeId, 'shift_swap_invitation', {
      shiftId,
      requestedBy: employeeId,
      date: shift.date,
      shiftType: shift.shiftType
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
  approved: boolean
): Promise<void> => {
  try {
    const shift = await Shift.findById(shiftId);
    if (!shift) {
      throw new Error('Shift not found');
    }

    shift.isApproved = approved;
    shift.approvedBy = managerId;
    shift.approvedAt = new Date();

    await shift.save();

    shift.assignments.forEach((assignment) => {
      emitToStaff(assignment.employeeId.toString(), 'shift_swap_approved', {
        shiftId,
        approved,
        date: shift.date,
        shiftType: shift.shiftType
      });
    });

    logger.info(`Shift swap ${approved ? 'approved' : 'rejected'} for shift ${shiftId}`);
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
        status: assignment?.status,
        isApproved: shift.isApproved
      };
    });
  } catch (error) {
    logger.error('Error getting employee schedule:', error);
    throw error;
  }
};
