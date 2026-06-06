import mongoose, { Schema, Document } from 'mongoose';
import { ParkZone } from '../types';

export interface IPark extends Document {
  name: string;
  zone: ParkZone;
  description: string;
  capacity: number;
  currentOccupancy: number;
  operatingHours: {
    open: string;
    close: string;
  };
  coordinates: {
    latitude: number;
    longitude: number;
  };
  congestionLevel: number;
  historicalData: {
    date: Date;
    occupancy: number[];
    avgWaitTime: number;
  }[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ParkSchema: Schema = new Schema({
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
  description: {
    type: String,
    required: false
  },
  capacity: {
    type: Number,
    required: true,
    min: 0
  },
  currentOccupancy: {
    type: Number,
    default: 0,
    min: 0
  },
  operatingHours: {
    open: {
      type: String,
      required: true
    },
    close: {
      type: String,
      required: true
    }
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
  congestionLevel: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },
  historicalData: [{
    date: {
      type: Date,
      required: true
    },
    occupancy: [{
      type: Number
    }],
    avgWaitTime: {
      type: Number,
      default: 0
    }
  }],
  isActive: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

ParkSchema.index({ zone: 1, isActive: 1 });
ParkSchema.index({ congestionLevel: -1 });

export default mongoose.model<IPark>('Park', ParkSchema);
