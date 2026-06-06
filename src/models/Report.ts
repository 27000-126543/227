import mongoose, { Schema, Document } from 'mongoose';
import { ParkZone } from '../types';

export interface IAttractionStats {
  attractionId: string;
  attractionName: string;
  zone: ParkZone;
  totalVisitors: number;
  throughput: number;
  averageWaitTime: number;
  maxWaitTime: number;
  minWaitTime: number;
  satisfactionScore?: number;
  operationalHours: number;
  downtime: number;
}

export interface IZoneStats {
  zone: ParkZone;
  totalVisitors: number;
  averageWaitTime: number;
  attractionsCount: number;
}

export interface IReport extends Document {
  date: Date;
  type: 'daily' | 'weekly' | 'monthly';
  totalVisitors: number;
  totalRevenue?: number;
  averageWaitTime: number;
  maxWaitTime: number;
  averageSatisfaction: number;
  attractionStats: IAttractionStats[];
  zoneStats: IZoneStats[];
  peakHours: {
    hour: number;
    visitorCount: number;
  }[];
  virtualQueueStats: {
    totalBookings: number;
    showUpRate: number;
    averageWaitingSaving: number;
  };
  staffStats: {
    scheduledHours: number;
    actualHours: number;
    overtimeHours: number;
  };
  generatedAt: Date;
  generatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AttractionStatsSchema: Schema = new Schema({
  attractionId: {
    type: Schema.Types.ObjectId,
    ref: 'Attraction',
    required: true
  },
  attractionName: {
    type: String,
    required: true
  },
  zone: {
    type: String,
    required: true,
    enum: Object.values(ParkZone)
  },
  totalVisitors: {
    type: Number,
    required: true,
    default: 0
  },
  throughput: {
    type: Number,
    required: true,
    default: 0
  },
  averageWaitTime: {
    type: Number,
    required: true,
    default: 0
  },
  maxWaitTime: {
    type: Number,
    required: true,
    default: 0
  },
  minWaitTime: {
    type: Number,
    required: true,
    default: 0
  },
  satisfactionScore: {
    type: Number,
    min: 1,
    max: 5
  },
  operationalHours: {
    type: Number,
    required: true,
    default: 0
  },
  downtime: {
    type: Number,
    required: true,
    default: 0
  }
});

const ZoneStatsSchema: Schema = new Schema({
  zone: {
    type: String,
    required: true,
    enum: Object.values(ParkZone)
  },
  totalVisitors: {
    type: Number,
    required: true,
    default: 0
  },
  averageWaitTime: {
    type: Number,
    required: true,
    default: 0
  },
  attractionsCount: {
    type: Number,
    required: true,
    default: 0
  }
});

const ReportSchema: Schema = new Schema({
  date: {
    type: Date,
    required: true
  },
  type: {
    type: String,
    required: true,
    enum: ['daily', 'weekly', 'monthly'],
    default: 'daily'
  },
  totalVisitors: {
    type: Number,
    required: true,
    default: 0
  },
  totalRevenue: {
    type: Number,
    default: 0
  },
  averageWaitTime: {
    type: Number,
    required: true,
    default: 0
  },
  maxWaitTime: {
    type: Number,
    required: true,
    default: 0
  },
  averageSatisfaction: {
    type: Number,
    required: true,
    default: 0
  },
  attractionStats: [AttractionStatsSchema],
  zoneStats: [ZoneStatsSchema],
  peakHours: [{
    hour: {
      type: Number,
      required: true,
      min: 0,
      max: 23
    },
    visitorCount: {
      type: Number,
      required: true,
      default: 0
    }
  }],
  virtualQueueStats: {
    totalBookings: {
      type: Number,
      default: 0
    },
    showUpRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    averageWaitingSaving: {
      type: Number,
      default: 0
    }
  },
  staffStats: {
    scheduledHours: {
      type: Number,
      default: 0
    },
    actualHours: {
      type: Number,
      default: 0
    },
    overtimeHours: {
      type: Number,
      default: 0
    }
  },
  generatedAt: {
    type: Date,
    required: true,
    default: Date.now
  },
  generatedBy: {
    type: Schema.Types.ObjectId,
    ref: 'Employee'
  }
}, {
  timestamps: true
});

ReportSchema.index({ date: 1, type: 1 }, { unique: true });
ReportSchema.index({ type: 1, date: -1 });

export default mongoose.model<IReport>('Report', ReportSchema);
