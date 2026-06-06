import mongoose, { Schema, Document } from 'mongoose';
import { EmployeeRole } from '../types';

export interface IWorkOrder extends Document {
  type: 'staff_reallocation' | 'maintenance' | 'emergency' | 'cleaning' | 'guest_services';
  priority: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  description: string;
  sourceZone?: string;
  sourceAttractionId?: string;
  targetZone?: string;
  targetAttractionId?: string;
  requiredRole?: EmployeeRole;
  requiredCount: number;
  assignedEmployees: string[];
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
  createdBy: string;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  notes?: string;
  queueWaitTime?: number;
  updatedAt: Date;
}

const WorkOrderSchema: Schema = new Schema({
  type: {
    type: String,
    required: true,
    enum: ['staff_reallocation', 'maintenance', 'emergency', 'cleaning', 'guest_services']
  },
  priority: {
    type: String,
    required: true,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  },
  title: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    required: true
  },
  sourceZone: {
    type: String
  },
  sourceAttractionId: {
    type: Schema.Types.ObjectId,
    ref: 'Attraction'
  },
  targetZone: {
    type: String
  },
  targetAttractionId: {
    type: Schema.Types.ObjectId,
    ref: 'Attraction'
  },
  requiredRole: {
    type: String,
    enum: Object.values(EmployeeRole)
  },
  requiredCount: {
    type: Number,
    required: true,
    min: 1,
    default: 1
  },
  assignedEmployees: [{
    type: Schema.Types.ObjectId,
    ref: 'Employee'
  }],
  status: {
    type: String,
    required: true,
    enum: ['pending', 'in_progress', 'completed', 'cancelled'],
    default: 'pending'
  },
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'Employee',
    required: true
  },
  startedAt: {
    type: Date
  },
  completedAt: {
    type: Date
  },
  notes: {
    type: String
  },
  queueWaitTime: {
    type: Number
  }
}, {
  timestamps: true
});

WorkOrderSchema.index({ status: 1, priority: -1 });
WorkOrderSchema.index({ type: 1, status: 1 });
WorkOrderSchema.index({ targetZone: 1, status: 1 });

export default mongoose.model<IWorkOrder>('WorkOrder', WorkOrderSchema);
