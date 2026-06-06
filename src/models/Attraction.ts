import mongoose, { Schema, Document } from 'mongoose';
import { ParkZone, AttractionType, RideStatus, TimeWindow } from '../types';

export interface IAttraction extends Document {
  name: string;
  zone: ParkZone;
  type: AttractionType;
  description: string;
  capacity: number;
  throughput: number;
  duration: number;
  status: RideStatus;
  currentWaitTime: number;
  averageWaitTime: number;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  heightRequirement?: number;
  isVirtualQueueEnabled: boolean;
  virtualQueueThreshold: number;
  timeWindows: TimeWindow[];
  assignedEmployees: string[];
  popularityScore: number;
  historicalWaitTimes: {
    date: Date;
    hour: number;
    waitTime: number;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

const AttractionSchema: Schema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  zone: {
    type: String,
    required: true,
    enum: Object.values(ParkZone)
  },
  type: {
    type: String,
    required: true,
    enum: Object.values(AttractionType)
  },
  description: {
    type: String,
    required: false
  },
  capacity: {
    type: Number,
    required: true,
    min: 1
  },
  throughput: {
    type: Number,
    required: true,
    min: 1
  },
  duration: {
    type: Number,
    required: true,
    min: 1
  },
  status: {
    type: String,
    required: true,
    enum: Object.values(RideStatus),
    default: RideStatus.OPERATIONAL
  },
  currentWaitTime: {
    type: Number,
    default: 0,
    min: 0
  },
  averageWaitTime: {
    type: Number,
    default: 0,
    min: 0
  },
  coordinates: {
    latitude: {
      type: Number,
      required: true
    },
    longitude: {
      type: Number,
      required: true
    }
  },
  heightRequirement: {
    type: Number,
    min: 0
  },
  isVirtualQueueEnabled: {
    type: Boolean,
    default: false
  },
  virtualQueueThreshold: {
    type: Number,
    default: 30,
    min: 0
  },
  timeWindows: [{
    startTime: {
      type: Date,
      required: true
    },
    endTime: {
      type: Date,
      required: true
    },
    capacity: {
      type: Number,
      required: true,
      min: 0
    },
    booked: {
      type: Number,
      default: 0,
      min: 0
    }
  }],
  assignedEmployees: [{
    type: Schema.Types.ObjectId,
    ref: 'Employee'
  }],
  popularityScore: {
    type: Number,
    default: 50,
    min: 0,
    max: 100
  },
  historicalWaitTimes: [{
    date: {
      type: Date,
      required: true
    },
    hour: {
      type: Number,
      required: true,
      min: 0,
      max: 23
    },
    waitTime: {
      type: Number,
      required: true,
      min: 0
    }
  }]
}, {
  timestamps: true
});

AttractionSchema.index({ zone: 1, status: 1 });
AttractionSchema.index({ currentWaitTime: -1 });
AttractionSchema.index({ popularityScore: -1 });
AttractionSchema.index({ type: 1, status: 1 });

export default mongoose.model<IAttraction>('Attraction', AttractionSchema);
