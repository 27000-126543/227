import mongoose, { Schema, Document } from 'mongoose';
import { AlertSeverity } from '../types';

export interface IAlert extends Document {
  type: 'weather' | 'equipment' | 'safety' | 'queue' | 'system';
  severity: AlertSeverity;
  title: string;
  message: string;
  zone?: string;
  attractionId?: string;
  affectedVisitors: number;
  actions?: string[];
  alternatives?: string[];
  isActive: boolean;
  acknowledgedBy?: string[];
  acknowledgedAt?: Date;
  resolvedAt?: Date;
  createdBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AlertSchema: Schema = new Schema({
  type: {
    type: String,
    required: true,
    enum: ['weather', 'equipment', 'safety', 'queue', 'system']
  },
  severity: {
    type: String,
    required: true,
    enum: Object.values(AlertSeverity)
  },
  title: {
    type: String,
    required: true,
    trim: true
  },
  message: {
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
  affectedVisitors: {
    type: Number,
    default: 0
  },
  actions: [{
    type: String
  }],
  alternatives: [{
    type: String
  }],
  isActive: {
    type: Boolean,
    default: true
  },
  acknowledgedBy: [{
    type: Schema.Types.ObjectId,
    ref: 'Employee'
  }],
  acknowledgedAt: {
    type: Date
  },
  resolvedAt: {
    type: Date
  },
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'Employee'
  }
}, {
  timestamps: true
});

AlertSchema.index({ isActive: 1, severity: -1, createdAt: -1 });
AlertSchema.index({ zone: 1, isActive: 1 });
AlertSchema.index({ type: 1, isActive: 1 });

export default mongoose.model<IAlert>('Alert', AlertSchema);
