import mongoose, { Schema, Document } from 'mongoose';
import { TicketType, ParkZone } from '../types';

export interface IVisitor extends Document {
  name: string;
  email: string;
  phone?: string;
  ticketType: TicketType;
  ticketNumber: string;
  isInPark: boolean;
  currentZone?: ParkZone;
  currentLocation?: {
    latitude: number;
    longitude: number;
  };
  entryTime?: Date;
  exitTime?: Date;
  preferences: {
    favoriteTypes: string[];
    thrillLevel: number;
    maxWaitTime: number;
    interests: string[];
  };
  visitedAttractions: string[];
  satisfactionScore?: number;
  feedback?: string;
  createdAt: Date;
  updatedAt: Date;
}

const VisitorSchema: Schema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true
  },
  phone: {
    type: String,
    trim: true
  },
  ticketType: {
    type: String,
    required: true,
    enum: Object.values(TicketType)
  },
  ticketNumber: {
    type: String,
    required: true,
    unique: true
  },
  isInPark: {
    type: Boolean,
    default: false
  },
  currentZone: {
    type: String,
    enum: Object.values(ParkZone)
  },
  currentLocation: {
    latitude: {
      type: Number
    },
    longitude: {
      type: Number
    }
  },
  entryTime: {
    type: Date
  },
  exitTime: {
    type: Date
  },
  preferences: {
    favoriteTypes: [{
      type: String
    }],
    thrillLevel: {
      type: Number,
      default: 50,
      min: 0,
      max: 100
    },
    maxWaitTime: {
      type: Number,
      default: 45,
      min: 0
    },
    interests: [{
      type: String
    }]
  },
  visitedAttractions: [{
    type: Schema.Types.ObjectId,
    ref: 'Attraction'
  }],
  satisfactionScore: {
    type: Number,
    min: 1,
    max: 5
  },
  feedback: {
    type: String,
    trim: true
  }
}, {
  timestamps: true
});

VisitorSchema.index({ ticketNumber: 1 });
VisitorSchema.index({ isInPark: 1, currentZone: 1 });
VisitorSchema.index({ email: 1 });

export default mongoose.model<IVisitor>('Visitor', VisitorSchema);
