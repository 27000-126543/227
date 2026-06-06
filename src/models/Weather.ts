import mongoose, { Schema, Document } from 'mongoose';
import { WeatherCondition } from '../types';

export interface IWeather extends Document {
  date: Date;
  hour: number;
  condition: WeatherCondition;
  temperature: number;
  humidity: number;
  windSpeed: number;
  precipitation: number;
  forecastSource: string;
  impactLevel: 'normal' | 'warning' | 'severe';
  recommendations: string[];
  affectedZones: string[];
  createdAt: Date;
  updatedAt: Date;
}

const WeatherSchema: Schema = new Schema({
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
  condition: {
    type: String,
    required: true,
    enum: Object.values(WeatherCondition)
  },
  temperature: {
    type: Number,
    required: true
  },
  humidity: {
    type: Number,
    required: true,
    min: 0,
    max: 100
  },
  windSpeed: {
    type: Number,
    required: true,
    min: 0
  },
  precipitation: {
    type: Number,
    required: true,
    min: 0
  },
  forecastSource: {
    type: String,
    required: true
  },
  impactLevel: {
    type: String,
    required: true,
    enum: ['normal', 'warning', 'severe'],
    default: 'normal'
  },
  recommendations: [{
    type: String
  }],
  affectedZones: [{
    type: String
  }]
}, {
  timestamps: true
});

WeatherSchema.index({ date: 1, hour: 1 });
WeatherSchema.index({ impactLevel: 1, date: -1 });

export default mongoose.model<IWeather>('Weather', WeatherSchema);
