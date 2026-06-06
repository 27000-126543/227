import mongoose, { Schema, Document } from 'mongoose';
import { ShiftType, EmployeeRole } from '../types';

export interface IShiftAssignment {
  employeeId: string;
  role: EmployeeRole;
  checkInTime?: Date;
  checkOutTime?: Date;
  status: 'scheduled' | 'checked_in' | 'checked_out' | 'absent' | 'swapped';
}

export interface IShift extends Document {
  date: Date;
  shiftType: ShiftType;
  startTime: string;
  endTime: string;
  zone?: string;
  attractionId?: string;
  requiredRoles: {
    role: EmployeeRole;
    count: number;
  }[];
  assignments: IShiftAssignment[];
  isApproved: boolean;
  approvedBy?: string;
  approvedAt?: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ShiftAssignmentSchema: Schema = new Schema({
  employeeId: {
    type: Schema.Types.ObjectId,
    ref: 'Employee',
    required: true
  },
  role: {
    type: String,
    required: true,
    enum: Object.values(EmployeeRole)
  },
  checkInTime: {
    type: Date
  },
  checkOutTime: {
    type: Date
  },
  status: {
    type: String,
    required: true,
    enum: ['scheduled', 'checked_in', 'checked_out', 'absent', 'swapped'],
    default: 'scheduled'
  }
});

const ShiftSchema: Schema = new Schema({
  date: {
    type: Date,
    required: true
  },
  shiftType: {
    type: String,
    required: true,
    enum: Object.values(ShiftType)
  },
  startTime: {
    type: String,
    required: true
  },
  endTime: {
    type: String,
    required: true
  },
  zone: {
    type: String
  },
  attractionId: {
    type: Schema.Types.ObjectId,
    ref: 'Attraction'
  },
  requiredRoles: [{
    role: {
      type: String,
      required: true,
      enum: Object.values(EmployeeRole)
    },
    count: {
      type: Number,
      required: true,
      min: 1
    }
  }],
  assignments: [ShiftAssignmentSchema],
  isApproved: {
    type: Boolean,
    default: false
  },
  approvedBy: {
    type: Schema.Types.ObjectId,
    ref: 'Employee'
  },
  approvedAt: {
    type: Date
  },
  notes: {
    type: String
  }
}, {
  timestamps: true
});

ShiftSchema.index({ date: 1, shiftType: 1 });
ShiftSchema.index({ zone: 1, date: 1 });
ShiftSchema.index({ isApproved: 1, date: 1 });

export default mongoose.model<IShift>('Shift', ShiftSchema);
