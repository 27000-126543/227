import mongoose, { Schema, Document } from 'mongoose';
import { QueueType } from '../types';

export interface IQueueEntry {
  visitorId: string;
  ticketNumber: string;
  joinedAt: Date;
  estimatedWaitTime: number;
  position: number;
  isVIP: boolean;
  status: 'waiting' | 'called' | 'cancelled' | 'completed';
  calledAt?: Date;
}

export interface IQueue extends Document {
  attractionId: string;
  type: QueueType;
  entries: IQueueEntry[];
  currentLength: number;
  estimatedWaitTime: number;
  isActive: boolean;
  lastUpdated: Date;
  createdAt: Date;
  updatedAt: Date;
}

const QueueEntrySchema: Schema = new Schema({
  visitorId: {
    type: Schema.Types.ObjectId,
    ref: 'Visitor',
    required: true
  },
  ticketNumber: {
    type: String,
    required: true
  },
  joinedAt: {
    type: Date,
    required: true,
    default: Date.now
  },
  estimatedWaitTime: {
    type: Number,
    required: true,
    min: 0
  },
  position: {
    type: Number,
    required: true,
    min: 1
  },
  isVIP: {
    type: Boolean,
    default: false
  },
  status: {
    type: String,
    required: true,
    enum: ['waiting', 'called', 'cancelled', 'completed'],
    default: 'waiting'
  },
  calledAt: {
    type: Date
  }
});

const QueueSchema: Schema = new Schema({
  attractionId: {
    type: Schema.Types.ObjectId,
    ref: 'Attraction',
    required: true
  },
  type: {
    type: String,
    required: true,
    enum: Object.values(QueueType),
    default: QueueType.NORMAL
  },
  entries: [QueueEntrySchema],
  currentLength: {
    type: Number,
    default: 0,
    min: 0
  },
  estimatedWaitTime: {
    type: Number,
    default: 0,
    min: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  lastUpdated: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

QueueSchema.index({ attractionId: 1, type: 1, isActive: 1 });
QueueSchema.index({ currentLength: -1 });

export default mongoose.model<IQueue>('Queue', QueueSchema);
