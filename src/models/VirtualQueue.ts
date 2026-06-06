import mongoose, { Schema, Document } from 'mongoose';

export interface IVirtualQueueBooking {
  visitorId: string;
  ticketNumber: string;
  timeWindowId: string;
  startTime: Date;
  endTime: Date;
  partySize: number;
  status: 'booked' | 'checked_in' | 'cancelled' | 'no_show' | 'completed';
  bookedAt: Date;
  checkedInAt?: Date;
  cancellationReason?: string;
}

export interface IVirtualQueue extends Document {
  attractionId: string;
  isEnabled: boolean;
  timeWindows: {
    id: string;
    startTime: Date;
    endTime: Date;
    capacity: number;
    booked: number;
    isFull: boolean;
  }[];
  bookings: IVirtualQueueBooking[];
  totalCapacity: number;
  bookingWindowMinutes: number;
  createdAt: Date;
  updatedAt: Date;
}

const TimeWindowSchema: Schema = new Schema({
  id: {
    type: String,
    required: true
  },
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
  },
  isFull: {
    type: Boolean,
    default: false
  }
});

const VirtualQueueBookingSchema: Schema = new Schema({
  visitorId: {
    type: Schema.Types.ObjectId,
    ref: 'Visitor',
    required: true
  },
  ticketNumber: {
    type: String,
    required: true
  },
  timeWindowId: {
    type: String,
    required: true
  },
  startTime: {
    type: Date,
    required: true
  },
  endTime: {
    type: Date,
    required: true
  },
  partySize: {
    type: Number,
    required: true,
    min: 1
  },
  status: {
    type: String,
    required: true,
    enum: ['booked', 'checked_in', 'cancelled', 'no_show', 'completed'],
    default: 'booked'
  },
  bookedAt: {
    type: Date,
    required: true,
    default: Date.now
  },
  checkedInAt: {
    type: Date
  },
  cancellationReason: {
    type: String
  }
});

const VirtualQueueSchema: Schema = new Schema({
  attractionId: {
    type: Schema.Types.ObjectId,
    ref: 'Attraction',
    required: true,
    unique: true
  },
  isEnabled: {
    type: Boolean,
    default: false
  },
  timeWindows: [TimeWindowSchema],
  bookings: [VirtualQueueBookingSchema],
  totalCapacity: {
    type: Number,
    required: true,
    min: 0
  },
  bookingWindowMinutes: {
    type: Number,
    default: 30,
    min: 5
  }
}, {
  timestamps: true
});

VirtualQueueSchema.index({ attractionId: 1, isEnabled: 1 });
VirtualQueueSchema.index({ 'timeWindows.startTime': 1, 'timeWindows.endTime': 1 });

export default mongoose.model<IVirtualQueue>('VirtualQueue', VirtualQueueSchema);
