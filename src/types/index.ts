export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface TimeWindow {
  startTime: Date;
  endTime: Date;
  capacity: number;
  booked: number;
}

export enum ParkZone {
  MAIN_STREET = 'main_street',
  ADVENTURE = 'adventure',
  FANTASY = 'fantasy',
  FUTURE = 'future',
  WATER = 'water',
  KIDS = 'kids',
  FOOD_COURT = 'food_court'
}

export enum AttractionCategory {
  ROLLER_COASTER = 'roller_coaster',
  THRILL_RIDE = 'thrill_ride',
  FAMILY = 'family',
  SIMULATOR = 'simulator',
  SHOW = 'show',
  WATER_RIDE = 'water_ride',
  FOOD = 'food',
  OTHER = 'other'
}

export enum AttractionType {
  ROLLER_COASTER = 'roller_coaster',
  THRILL_RIDE = 'thrill_ride',
  FAMILY_RIDE = 'family_ride',
  SIMULATOR = 'simulator',
  SHOW = 'show',
  WATER_RIDE = 'water_ride',
  FOOD = 'food'
}

export enum RideStatus {
  OPERATIONAL = 'operational',
  MAINTENANCE = 'maintenance',
  CLOSED = 'closed',
  EMERGENCY = 'emergency'
}

export enum QueueType {
  NORMAL = 'normal',
  VIRTUAL = 'virtual',
  EXPRESS = 'express'
}

export enum EmployeeRole {
  RIDE_OPERATOR = 'ride_operator',
  FOOD_SERVICE = 'food_service',
  MAINTENANCE = 'maintenance',
  SECURITY = 'security',
  MANAGER = 'manager',
  CLEANER = 'cleaner',
  GUEST_SERVICES = 'guest_services'
}

export enum ShiftType {
  MORNING = 'morning',
  AFTERNOON = 'afternoon',
  EVENING = 'evening',
  FULL = 'full'
}

export enum TicketType {
  SINGLE_DAY = 'single_day',
  MULTI_DAY = 'multi_day',
  ANNUAL_PASS = 'annual_pass',
  VIP = 'vip'
}

export enum WeatherCondition {
  SUNNY = 'sunny',
  CLOUDY = 'cloudy',
  RAINY = 'rainy',
  STORMY = 'stormy',
  EXTREME_HEAT = 'extreme_heat'
}

export enum AlertSeverity {
  INFO = 'info',
  WARNING = 'warning',
  CRITICAL = 'critical'
}

export interface IRecommendation {
  suggestedTime: Date;
  confidence: number;
  estimatedWaitTime: number;
  reason: string;
}

export interface IRouteStep {
  attractionId: string;
  attractionName: string;
  estimatedArrivalTime: Date;
  estimatedWaitTime: number;
  walkingTime: number;
  zone: ParkZone;
}

export interface IOptimizedRoute {
  steps: IRouteStep[];
  totalEstimatedTime: number;
  totalWalkingDistance: number;
  estimatedSatisfaction: number;
}
