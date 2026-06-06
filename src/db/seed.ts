import Park from '../models/Park';
import Attraction from '../models/Attraction';
import Employee from '../models/Employee';
import Visitor from '../models/Visitor';
import { ShiftType, EmployeeRole, ParkZone, AttractionType, RideStatus, TicketType } from '../types';
import logger from '../utils/logger';

export const seedDatabase = async (): Promise<void> => {
  try {
    const parkCount = await Park.countDocuments();
    if (parkCount > 0) {
      logger.info('Database already seeded, skipping...');
      return;
    }

    logger.info('Seeding database with initial data...');

    const parks = await Park.insertMany([
      {
        name: '奇幻乐园',
        zone: ParkZone.MAIN_STREET,
        description: '大型综合主题乐园，包含多个主题区域',
        capacity: 15000,
        currentOccupancy: 8500,
        operatingHours: {
          open: '09:00',
          close: '22:00'
        },
        coordinates: {
          latitude: 31.2304,
          longitude: 121.4737
        },
        congestionLevel: 57,
        historicalData: [
          {
            date: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            occupancy: [0.3, 0.4, 0.6, 0.75, 0.8, 0.7, 0.5],
            avgWaitTime: 25
          }
        ],
        isActive: true
      }
    ]);

    const attractions = await Attraction.insertMany([
      {
        name: '过山车之王',
        zone: ParkZone.ADVENTURE,
        type: AttractionType.ROLLER_COASTER,
        description: '刺激的大型过山车',
        capacity: 24,
        throughput: 720,
        duration: 3,
        status: RideStatus.OPERATIONAL,
        currentWaitTime: 25,
        averageWaitTime: 22,
        coordinates: {
          latitude: 31.2310,
          longitude: 121.4740
        },
        heightRequirement: 140,
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 30,
        timeWindows: [],
        assignedEmployees: [],
        popularityScore: 95,
        historicalWaitTimes: []
      },
      {
        name: '旋转木马',
        zone: ParkZone.FANTASY,
        type: AttractionType.FAMILY_RIDE,
        description: '温馨的经典旋转木马',
        capacity: 40,
        throughput: 600,
        duration: 5,
        status: RideStatus.OPERATIONAL,
        currentWaitTime: 10,
        averageWaitTime: 8,
        coordinates: {
          latitude: 31.2308,
          longitude: 121.4745
        },
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 30,
        timeWindows: [],
        assignedEmployees: [],
        popularityScore: 75,
        historicalWaitTimes: []
      },
      {
        name: '太空穿梭机',
        zone: ParkZone.FUTURE,
        type: AttractionType.SIMULATOR,
        description: '沉浸式太空模拟体验',
        capacity: 16,
        throughput: 480,
        duration: 8,
        status: RideStatus.OPERATIONAL,
        currentWaitTime: 45,
        averageWaitTime: 38,
        coordinates: {
          latitude: 31.2300,
          longitude: 121.4730
        },
        isVirtualQueueEnabled: true,
        virtualQueueThreshold: 30,
        timeWindows: [],
        assignedEmployees: [],
        popularityScore: 90,
        historicalWaitTimes: []
      },
      {
        name: '4D影院',
        zone: ParkZone.FUTURE,
        type: AttractionType.SHOW,
        description: '震撼的4D电影体验',
        capacity: 120,
        throughput: 360,
        duration: 20,
        status: RideStatus.OPERATIONAL,
        currentWaitTime: 15,
        averageWaitTime: 12,
        coordinates: {
          latitude: 31.2298,
          longitude: 121.4735
        },
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 30,
        timeWindows: [],
        assignedEmployees: [],
        popularityScore: 80,
        historicalWaitTimes: []
      },
      {
        name: '激流勇进',
        zone: ParkZone.ADVENTURE,
        type: AttractionType.WATER_RIDE,
        description: '刺激的水上漂流项目',
        capacity: 20,
        throughput: 400,
        duration: 6,
        status: RideStatus.OPERATIONAL,
        currentWaitTime: 35,
        averageWaitTime: 28,
        coordinates: {
          latitude: 31.2315,
          longitude: 121.4742
        },
        heightRequirement: 120,
        isVirtualQueueEnabled: true,
        virtualQueueThreshold: 30,
        timeWindows: [],
        assignedEmployees: [],
        popularityScore: 88,
        historicalWaitTimes: []
      },
      {
        name: '美食广场-中餐厅',
        zone: ParkZone.FOOD_COURT,
        type: AttractionType.FOOD,
        description: '提供各种中式美食',
        capacity: 100,
        throughput: 200,
        duration: 30,
        status: RideStatus.OPERATIONAL,
        currentWaitTime: 12,
        averageWaitTime: 10,
        coordinates: {
          latitude: 31.2305,
          longitude: 121.4750
        },
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 15,
        timeWindows: [],
        assignedEmployees: [],
        popularityScore: 65,
        historicalWaitTimes: []
      },
      {
        name: '汉堡王快餐',
        zone: ParkZone.FOOD_COURT,
        type: AttractionType.FOOD,
        description: '美味的汉堡和快餐',
        capacity: 50,
        throughput: 150,
        duration: 15,
        status: RideStatus.OPERATIONAL,
        currentWaitTime: 8,
        averageWaitTime: 6,
        coordinates: {
          latitude: 31.2306,
          longitude: 121.4752
        },
        isVirtualQueueEnabled: false,
        virtualQueueThreshold: 15,
        timeWindows: [],
        assignedEmployees: [],
        popularityScore: 70,
        historicalWaitTimes: []
      }
    ]);

    await Employee.insertMany([
      {
        employeeId: 'EMP001',
        name: '张三',
        role: EmployeeRole.RIDE_OPERATOR,
        skills: ['过山车操作', '安全检查', '设备维护'],
        email: 'zhangsan@park.com',
        phone: '13800138001',
        status: 'active',
        currentLocation: {
          zone: ParkZone.ADVENTURE,
          attractionId: attractions[0]._id
        },
        availability: {
          monday: true,
          tuesday: true,
          wednesday: true,
          thursday: true,
          friday: true,
          saturday: true,
          sunday: false
        },
        workHoursPreferences: {
          preferredShift: 'morning',
          maxHoursPerWeek: 40
        },
        performanceScore: 85
      },
      {
        employeeId: 'EMP002',
        name: '李四',
        role: EmployeeRole.RIDE_OPERATOR,
        skills: ['游乐设施操作', '游客服务', '应急处理'],
        email: 'lisi@park.com',
        phone: '13800138002',
        status: 'active',
        currentLocation: {
          zone: ParkZone.FANTASY,
          attractionId: attractions[1]._id
        },
        availability: {
          monday: true,
          tuesday: true,
          wednesday: true,
          thursday: true,
          friday: true,
          saturday: false,
          sunday: true
        },
        workHoursPreferences: {
          preferredShift: 'afternoon',
          maxHoursPerWeek: 35
        },
        performanceScore: 78
      },
      {
        employeeId: 'EMP003',
        name: '王五',
        role: EmployeeRole.RIDE_OPERATOR,
        skills: ['模拟器操作', 'VR设备维护', '技术支持'],
        email: 'wangwu@park.com',
        phone: '13800138003',
        status: 'active',
        currentLocation: {
          zone: ParkZone.FUTURE,
          attractionId: attractions[2]._id
        },
        availability: {
          monday: false,
          tuesday: true,
          wednesday: true,
          thursday: true,
          friday: true,
          saturday: true,
          sunday: true
        },
        workHoursPreferences: {
          preferredShift: 'morning',
          maxHoursPerWeek: 40
        },
        performanceScore: 88
      },
      {
        employeeId: 'EMP004',
        name: '赵六',
        role: EmployeeRole.FOOD_SERVICE,
        skills: ['餐饮服务', '收银', '食品卫生'],
        email: 'zhaoliu@park.com',
        phone: '13800138004',
        status: 'active',
        currentLocation: {
          zone: ParkZone.FOOD_COURT,
          attractionId: attractions[5]._id
        },
        availability: {
          monday: true,
          tuesday: false,
          wednesday: true,
          thursday: true,
          friday: true,
          saturday: true,
          sunday: true
        },
        workHoursPreferences: {
          preferredShift: 'morning',
          maxHoursPerWeek: 40
        },
        performanceScore: 82
      },
      {
        employeeId: 'EMP005',
        name: '孙七',
        role: EmployeeRole.FOOD_SERVICE,
        skills: ['快餐制作', '客户服务', '库存管理'],
        email: 'sunqi@park.com',
        phone: '13800138005',
        status: 'active',
        currentLocation: {
          zone: ParkZone.FOOD_COURT,
          attractionId: attractions[6]._id
        },
        availability: {
          monday: true,
          tuesday: true,
          wednesday: false,
          thursday: true,
          friday: true,
          saturday: true,
          sunday: true
        },
        workHoursPreferences: {
          preferredShift: 'evening',
          maxHoursPerWeek: 30
        },
        performanceScore: 75
      },
      {
        employeeId: 'EMP006',
        name: '钱经理',
        role: EmployeeRole.MANAGER,
        skills: ['运营管理', '人员调度', '危机处理'],
        email: 'qianmanager@park.com',
        phone: '13800138006',
        status: 'active',
        currentLocation: {
          zone: ParkZone.MAIN_STREET
        },
        availability: {
          monday: true,
          tuesday: true,
          wednesday: true,
          thursday: true,
          friday: true,
          saturday: true,
          sunday: false
        },
        workHoursPreferences: {
          preferredShift: 'any',
          maxHoursPerWeek: 45
        },
        performanceScore: 90
      },
      {
        employeeId: 'EMP007',
        name: '周师傅',
        role: EmployeeRole.MAINTENANCE,
        skills: ['设备维修', '电气维修', '机械维护'],
        email: 'zhoumaster@park.com',
        phone: '13800138007',
        status: 'active',
        currentLocation: {
          zone: ParkZone.ADVENTURE
        },
        availability: {
          monday: true,
          tuesday: true,
          wednesday: true,
          thursday: true,
          friday: true,
          saturday: false,
          sunday: false
        },
        workHoursPreferences: {
          preferredShift: 'morning',
          maxHoursPerWeek: 40
        },
        performanceScore: 88
      },
      {
        employeeId: 'EMP008',
        name: '吴客服',
        role: EmployeeRole.GUEST_SERVICES,
        skills: ['游客咨询', '投诉处理', '多语言服务'],
        email: 'wucs@park.com',
        phone: '13800138008',
        status: 'active',
        currentLocation: {
          zone: ParkZone.MAIN_STREET
        },
        availability: {
          monday: true,
          tuesday: true,
          wednesday: true,
          thursday: false,
          friday: true,
          saturday: true,
          sunday: true
        },
        workHoursPreferences: {
          preferredShift: 'afternoon',
          maxHoursPerWeek: 38
        },
        performanceScore: 92
      }
    ]);

    await Visitor.insertMany([
      {
        name: '游客小明',
        email: 'xiaoming@example.com',
        phone: '13900139001',
        ticketType: TicketType.SINGLE_DAY,
        ticketNumber: 'TK20260606001',
        isInPark: true,
        currentZone: ParkZone.MAIN_STREET,
        currentLocation: {
          latitude: 31.2304,
          longitude: 121.4737
        },
        entryTime: new Date(Date.now() - 2 * 60 * 60 * 1000),
        preferences: {
          favoriteTypes: [AttractionType.ROLLER_COASTER, AttractionType.THRILL_RIDE],
          thrillLevel: 80,
          maxWaitTime: 45,
          interests: ['刺激', '科技']
        },
        visitedAttractions: [],
        satisfactionScore: undefined
      },
      {
        name: '游客小红',
        email: 'xiaohong@example.com',
        phone: '13900139002',
        ticketType: TicketType.VIP,
        ticketNumber: 'TK20260606002',
        isInPark: true,
        currentZone: ParkZone.FANTASY,
        currentLocation: {
          latitude: 31.2308,
          longitude: 121.4745
        },
        entryTime: new Date(Date.now() - 3 * 60 * 60 * 1000),
        preferences: {
          favoriteTypes: [AttractionType.FAMILY_RIDE, AttractionType.SHOW],
          thrillLevel: 20,
          maxWaitTime: 30,
          interests: ['亲子', '温馨']
        },
        visitedAttractions: [attractions[1]._id],
        satisfactionScore: undefined
      }
    ]);

    logger.info('Database seeded successfully!');
    logger.info(`  Parks: ${parks.length}`);
    logger.info(`  Attractions: ${attractions.length}`);
    logger.info(`  Employees: 8`);
    logger.info(`  Visitors: 2`);
  } catch (error) {
    logger.error('Error seeding database:', error);
    throw error;
  }
};
