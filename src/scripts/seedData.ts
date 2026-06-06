import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Park from '../models/Park';
import Attraction from '../models/Attraction';
import Employee from '../models/Employee';
import { ShiftType, EmployeeRole, ParkZone, AttractionCategory } from '../types';

dotenv.config();

const seedData = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/amusement-park');
    console.log('Connected to MongoDB');

    await Park.deleteMany({});
    await Attraction.deleteMany({});
    await Employee.deleteMany({});

    const parks = await Park.insertMany([
      {
        name: '奇幻乐园',
        description: '大型综合主题乐园',
        capacity: 15000,
        currentVisitors: 8500,
        congestionLevel: 0.57,
        zones: [ParkZone.MAIN_STREET, ParkZone.FANTASY, ParkZone.ADVENTURE, ParkZone.FUTURE, ParkZone.FOOD_COURT],
        operatingHours: {
          open: '09:00',
          close: '22:00'
        },
        historicalCongestion: {
          weekdays: [0.3, 0.4, 0.6, 0.75, 0.8, 0.7, 0.5],
          weekends: [0.5, 0.65, 0.85, 0.95, 0.9, 0.8, 0.6]
        },
        location: {
          lat: 31.2304,
          lng: 121.4737
        },
        status: 'operational'
      }
    ]);

    console.log('Created parks');

    const attractions = await Attraction.insertMany([
      {
        name: '过山车之王',
        parkId: parks[0]._id,
        zone: ParkZone.ADVENTURE,
        category: AttractionCategory.ROLLER_COASTER,
        type: 'ride',
        capacity: 24,
        throughput: 720,
        duration: 3,
        currentWaitTime: 25,
        status: 'operational',
        location: { lat: 31.2310, lng: 121.4740 },
        popularityScore: 95,
        intensityLevel: 5,
        tags: ['刺激', '过山车', '户外'],
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 30
      },
      {
        name: '旋转木马',
        parkId: parks[0]._id,
        zone: ParkZone.FANTASY,
        category: AttractionCategory.FAMILY,
        type: 'ride',
        capacity: 40,
        throughput: 600,
        duration: 5,
        currentWaitTime: 10,
        status: 'operational',
        location: { lat: 31.2308, lng: 121.4745 },
        popularityScore: 75,
        intensityLevel: 1,
        tags: ['亲子', '温馨', '室内'],
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 30
      },
      {
        name: '太空穿梭机',
        parkId: parks[0]._id,
        zone: ParkZone.FUTURE,
        category: AttractionCategory.SIMULATOR,
        type: 'ride',
        capacity: 16,
        throughput: 480,
        duration: 8,
        currentWaitTime: 45,
        status: 'operational',
        location: { lat: 31.2300, lng: 121.4730 },
        popularityScore: 90,
        intensityLevel: 4,
        tags: ['科技', '沉浸式', '室内'],
        isVirtualQueueEnabled: true,
        virtualQueueThreshold: 30
      },
      {
        name: '4D影院',
        parkId: parks[0]._id,
        zone: ParkZone.FUTURE,
        category: AttractionCategory.SHOW,
        type: 'ride',
        capacity: 120,
        throughput: 360,
        duration: 20,
        currentWaitTime: 15,
        status: 'operational',
        location: { lat: 31.2298, lng: 121.4735 },
        popularityScore: 80,
        intensityLevel: 2,
        tags: ['电影', '4D', '室内'],
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 30
      },
      {
        name: '美食广场-中餐厅',
        parkId: parks[0]._id,
        zone: ParkZone.FOOD_COURT,
        category: AttractionCategory.FOOD,
        type: 'food',
        capacity: 100,
        throughput: 200,
        duration: 30,
        currentWaitTime: 12,
        status: 'operational',
        location: { lat: 31.2305, lng: 121.4750 },
        popularityScore: 65,
        intensityLevel: 0,
        tags: ['中餐', '正餐'],
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 15
      },
      {
        name: '汉堡王快餐',
        parkId: parks[0]._id,
        zone: ParkZone.FOOD_COURT,
        category: AttractionCategory.FOOD,
        type: 'food',
        capacity: 50,
        throughput: 150,
        duration: 15,
        currentWaitTime: 8,
        status: 'operational',
        location: { lat: 31.2306, lng: 121.4752 },
        popularityScore: 70,
        intensityLevel: 0,
        tags: ['快餐', '汉堡'],
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 15
      }
    ]);

    console.log('Created attractions');

    const employees = await Employee.insertMany([
      {
        employeeId: 'EMP001',
        name: '张三',
        role: EmployeeRole.RIDE_OPERATOR,
        skills: ['过山车操作', '安全检查', '设备维护'],
        status: 'active',
        zone: ParkZone.ADVENTURE,
        experienceYears: 5,
        performanceScore: 85,
        workHoursPreferences: {
          preferredShift: ShiftType.MORNING,
          maxHoursPerWeek: 40,
          daysOff: ['Sunday']
        },
        availability: {
          Monday: true,
          Tuesday: true,
          Wednesday: true,
          Thursday: true,
          Friday: true,
          Saturday: true,
          Sunday: false
        },
        currentLocation: {
          zone: ParkZone.ADVENTURE,
          attractionId: attractions[0]._id
        },
        certifications: ['一级安全员', '特种设备操作证']
      },
      {
        employeeId: 'EMP002',
        name: '李四',
        role: EmployeeRole.RIDE_OPERATOR,
        skills: ['游乐设施操作', '游客服务', '应急处理'],
        status: 'active',
        zone: ParkZone.FANTASY,
        experienceYears: 3,
        performanceScore: 78,
        workHoursPreferences: {
          preferredShift: ShiftType.AFTERNOON,
          maxHoursPerWeek: 35,
          daysOff: ['Saturday']
        },
        availability: {
          Monday: true,
          Tuesday: true,
          Wednesday: true,
          Thursday: true,
          Friday: true,
          Saturday: false,
          Sunday: true
        },
        currentLocation: {
          zone: ParkZone.FANTASY,
          attractionId: attractions[1]._id
        },
        certifications: ['二级安全员']
      },
      {
        employeeId: 'EMP003',
        name: '王五',
        role: EmployeeRole.FOOD_SERVICE,
        skills: ['餐饮服务', '收银', '食品卫生'],
        status: 'active',
        zone: ParkZone.FOOD_COURT,
        experienceYears: 4,
        performanceScore: 82,
        workHoursPreferences: {
          preferredShift: ShiftType.MORNING,
          maxHoursPerWeek: 40,
          daysOff: ['Monday']
        },
        availability: {
          Monday: false,
          Tuesday: true,
          Wednesday: true,
          Thursday: true,
          Friday: true,
          Saturday: true,
          Sunday: true
        },
        currentLocation: {
          zone: ParkZone.FOOD_COURT,
          attractionId: attractions[4]._id
        },
        certifications: ['健康证', '食品安全证']
      },
      {
        employeeId: 'EMP004',
        name: '赵六',
        role: EmployeeRole.FOOD_SERVICE,
        skills: ['快餐制作', '客户服务', '库存管理'],
        status: 'active',
        zone: ParkZone.FOOD_COURT,
        experienceYears: 2,
        performanceScore: 75,
        workHoursPreferences: {
          preferredShift: ShiftType.EVENING,
          maxHoursPerWeek: 30,
          daysOff: ['Tuesday']
        },
        availability: {
          Monday: true,
          Tuesday: false,
          Wednesday: true,
          Thursday: true,
          Friday: true,
          Saturday: true,
          Sunday: true
        },
        currentLocation: {
          zone: ParkZone.FOOD_COURT,
          attractionId: attractions[5]._id
        },
        certifications: ['健康证']
      },
      {
        employeeId: 'EMP005',
        name: '钱经理',
        role: EmployeeRole.MANAGER,
        skills: ['运营管理', '人员调度', '危机处理'],
        status: 'active',
        zone: ParkZone.MAIN_STREET,
        experienceYears: 8,
        performanceScore: 90,
        workHoursPreferences: {
          preferredShift: ShiftType.FULL,
          maxHoursPerWeek: 45,
          daysOff: ['Sunday']
        },
        availability: {
          Monday: true,
          Tuesday: true,
          Wednesday: true,
          Thursday: true,
          Friday: true,
          Saturday: true,
          Sunday: false
        },
        currentLocation: {
          zone: ParkZone.MAIN_STREET
        },
        certifications: ['景区管理资格证']
      },
      {
        employeeId: 'EMP006',
        name: '孙七',
        role: EmployeeRole.MAINTENANCE,
        skills: ['设备维修', '电气维修', '机械维护'],
        status: 'active',
        zone: ParkZone.ADVENTURE,
        experienceYears: 6,
        performanceScore: 88,
        workHoursPreferences: {
          preferredShift: ShiftType.MORNING,
          maxHoursPerWeek: 40,
          daysOff: ['Saturday', 'Sunday']
        },
        availability: {
          Monday: true,
          Tuesday: true,
          Wednesday: true,
          Thursday: true,
          Friday: true,
          Saturday: false,
          Sunday: false
        },
        currentLocation: {
          zone: ParkZone.ADVENTURE
        },
        certifications: ['电工证', '焊工证', '特种设备维修证']
      }
    ]);

    console.log('Created employees');

    console.log('\n=== Seed Data Complete ===');
    console.log(`Parks: ${parks.length}`);
    console.log(`Attractions: ${attractions.length}`);
    console.log(`Employees: ${employees.length}`);
    console.log('\nRun `npm run dev` to start the server');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Error seeding data:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
};

seedData();
