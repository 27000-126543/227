import mongoose, { Schema, Document } from 'mongoose';
import { EmployeeRole } from '../types';

export interface IEmployee extends Document {
  name: string;
  employeeId: string;
  role: EmployeeRole;
  skills: string[];
  email: string;
  phone: string;
  status: 'active' | 'inactive' | 'on_leave';
  currentLocation?: {
    zone?: string;
    attractionId?: string;
  };
  currentAssignment?: string;
  availability: {
    monday: boolean;
    tuesday: boolean;
    wednesday: boolean;
    thursday: boolean;
    friday: boolean;
    saturday: boolean;
    sunday: boolean;
  };
  workHoursPreferences: {
    preferredShift: 'morning' | 'afternoon' | 'evening' | 'any';
    maxHoursPerWeek: number;
  };
  performanceScore: number;
  createdAt: Date;
  updatedAt: Date;
}

const EmployeeSchema: Schema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  employeeId: {
    type: String,
    required: true,
    unique: true
  },
  role: {
    type: String,
    required: true,
    enum: Object.values(EmployeeRole)
  },
  skills: [{
    type: String
  }],
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  phone: {
    type: String,
    required: true,
    trim: true
  },
  status: {
    type: String,
    required: true,
    enum: ['active', 'inactive', 'on_leave'],
    default: 'active'
  },
  currentLocation: {
    zone: {
      type: String
    },
    attractionId: {
      type: Schema.Types.ObjectId,
      ref: 'Attraction'
    }
  },
  currentAssignment: {
    type: Schema.Types.ObjectId,
    ref: 'Shift'
  },
  availability: {
    monday: { type: Boolean, default: true },
    tuesday: { type: Boolean, default: true },
    wednesday: { type: Boolean, default: true },
    thursday: { type: Boolean, default: true },
    friday: { type: Boolean, default: true },
    saturday: { type: Boolean, default: true },
    sunday: { type: Boolean, default: true }
  },
  workHoursPreferences: {
    preferredShift: {
      type: String,
      enum: ['morning', 'afternoon', 'evening', 'any'],
      default: 'any'
    },
    maxHoursPerWeek: {
      type: Number,
      default: 40,
      min: 0
    }
  },
  performanceScore: {
    type: Number,
    default: 80,
    min: 0,
    max: 100
  }
}, {
  timestamps: true
});

EmployeeSchema.index({ employeeId: 1 });
EmployeeSchema.index({ role: 1, status: 1 });
EmployeeSchema.index({ status: 1, 'currentLocation.zone': 1 });

export default mongoose.model<IEmployee>('Employee', EmployeeSchema);
