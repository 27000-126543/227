# 大型游乐园多园区智能排队与动态资源调度系统 - API文档

## 系统概述

本系统是一个大型游乐园多园区智能管理系统，包含8大核心功能模块：

1. **智能推荐系统** - 购票时段推荐、游玩路线推荐
2. **实时导航系统** - 基于位置和偏好的项目顺序计算
3. **虚拟排队系统** - 热门项目预约、时间窗口分配
4. **餐饮调度系统** - 自动生成工单、调配服务员
5. **应急调度系统** - 天气/设备故障处理、资源重分配
6. **员工排班系统** - 自动排班、调班审批流
7. **运营报表系统** - 每日自动生成、Excel导出
8. **实时推送系统** - WebSocket实时通知

---

## 技术栈

- **后端框架**: Node.js + Express + TypeScript
- **数据库**: MongoDB + Mongoose
- **实时通信**: Socket.io
- **任务调度**: node-cron
- **日志**: Winston
- **Excel导出**: ExcelJS

---

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env` 并配置：

```env
PORT=3000
MONGODB_URI=mongodb://localhost:27017/amusement-park
REDIS_URI=redis://localhost:6379
JWT_SECRET=your-secret-key
VIRTUAL_QUEUE_THRESHOLD=30
FOOD_QUEUE_THRESHOLD=15
```

### 3. 启动服务

```bash
# 开发模式
npm run dev

# 生产模式
npm run build && npm start
```

---

## API端点说明

### 基础路径
所有API都以 `/api/v1` 为前缀

---

### 1. 健康检查

**GET** `/api/v1/health`

**响应示例:**
```json
{
  "success": true,
  "message": "Amusement Park Scheduler API is running",
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

---

### 2. 智能推荐模块

#### 2.1 获取入园时段推荐

**GET** `/api/v1/recommendations/entry-times`

**查询参数:**
- `date` (可选): 日期，格式 YYYY-MM-DD
- `preferredZones` (可选): 偏好园区，逗号分隔，如 `adventure,fantasy`

**响应示例:**
```json
{
  "success": true,
  "data": [
    {
      "suggestedTime": "2024-01-15T09:00:00.000Z",
      "confidence": 85,
      "estimatedWaitTime": 12,
      "reason": "预计客流量较少，推荐此时入园体验最佳"
    }
  ]
}
```

#### 2.2 获取最优游玩路线

**GET** `/api/v1/recommendations/route/:visitorId`

**路径参数:**
- `visitorId`: 游客ID

**查询参数:**
- `latitude` (可选): 当前纬度
- `longitude` (可选): 当前经度

**响应示例:**
```json
{
  "success": true,
  "data": {
    "steps": [
      {
        "attractionId": "60a1b2c3d4e5f6a7b8c9d0e1",
        "attractionName": "过山车之王",
        "estimatedArrivalTime": "2024-01-15T10:35:00.000Z",
        "estimatedWaitTime": 15,
        "walkingTime": 5,
        "zone": "adventure"
      }
    ],
    "totalEstimatedTime": 240,
    "totalWalkingDistance": 1500,
    "estimatedSatisfaction": 88
  }
}
```

#### 2.3 获取项目推荐

**GET** `/api/v1/recommendations/attractions/:visitorId`

**路径参数:**
- `visitorId`: 游客ID

**查询参数:**
- `limit` (可选): 返回数量，默认5

---

### 3. 排队模块

#### 3.1 加入排队

**POST** `/api/v1/queue/join`

**请求体:**
```json
{
  "attractionId": "60a1b2c3d4e5f6a7b8c9d0e1",
  "visitorId": "60a1b2c3d4e5f6a7b8c9d0e2",
  "ticketNumber": "TK20240115001",
  "isVIP": false
}
```

#### 3.2 获取排队状态

**GET** `/api/v1/queue/status/:attractionId`

#### 3.3 获取虚拟排队可用时段

**GET** `/api/v1/queue/virtual/slots/:attractionId`

#### 3.4 预约虚拟排队

**POST** `/api/v1/queue/virtual/book`

**请求体:**
```json
{
  "visitorId": "60a1b2c3d4e5f6a7b8c9d0e2",
  "ticketNumber": "TK20240115001",
  "attractionId": "60a1b2c3d4e5f6a7b8c9d0e1",
  "timeWindowId": "window-uuid-123",
  "partySize": 2
}
```

#### 3.5 虚拟排队签到

**POST** `/api/v1/queue/virtual/checkin`

**请求体:**
```json
{
  "visitorId": "60a1b2c3d4e5f6a7b8c9d0e2",
  "attractionId": "60a1b2c3d4e5f6a7b8c9d0e1"
}
```

#### 3.6 取消虚拟排队预约

**DELETE** `/api/v1/queue/virtual/:visitorId/:attractionId`

---

### 4. 员工排班模块

#### 4.1 生成每日排班

**POST** `/api/v1/scheduling/generate`

**请求体:**
```json
{
  "date": "2024-01-16"
}
```

#### 4.2 获取员工排班

**GET** `/api/v1/scheduling/employee/:employeeId`

**查询参数:**
- `startDate` (可选): 开始日期
- `endDate` (可选): 结束日期

#### 4.3 申请调班

**POST** `/api/v1/scheduling/swap`

**请求体:**
```json
{
  "employeeId": "60a1b2c3d4e5f6a7b8c9d0e3",
  "shiftId": "60a1b2c3d4e5f6a7b8c9d0e4",
  "targetEmployeeId": "60a1b2c3d4e5f6a7b8c9d0e5",
  "reason": "个人事务需要处理"
}
```

#### 4.4 审批调班

**POST** `/api/v1/scheduling/swap/approve`

**请求体:**
```json
{
  "managerId": "60a1b2c3d4e5f6a7b8c9d0e6",
  "shiftId": "60a1b2c3d4e5f6a7b8c9d0e4",
  "approved": true
}
```

---

### 5. 运营报表模块

#### 5.1 生成日报表

**POST** `/api/v1/reports/generate`

**请求体:**
```json
{
  "date": "2024-01-15"
}
```

#### 5.2 获取报表列表

**GET** `/api/v1/reports`

**查询参数:**
- `startDate` (可选): 开始日期
- `endDate` (可选): 结束日期
- `type` (可选): 报表类型，默认 daily

#### 5.3 导出报表为Excel

**GET** `/api/v1/reports/:reportId/export`

---

### 6. 应急调度模块

#### 6.1 上报天气数据

**POST** `/api/v1/emergency/weather`

**请求体:**
```json
{
  "condition": "rainy",
  "temperature": 25,
  "humidity": 80,
  "windSpeed": 35,
  "precipitation": 20,
  "forecastSource": "weather_api"
}
```

#### 6.2 上报设备故障

**POST** `/api/v1/emergency/equipment`

**请求体:**
```json
{
  "attractionId": "60a1b2c3d4e5f6a7b8c9d0e1",
  "description": "过山车安全系统检测异常",
  "severity": "critical"
}
```

#### 6.3 检查餐饮排队并调度

**POST** `/api/v1/emergency/food-queue/:attractionId`

#### 6.4 获取活跃告警

**GET** `/api/v1/emergency/alerts`

**查询参数:**
- `zone` (可选): 园区筛选

#### 6.5 解决告警

**POST** `/api/v1/emergency/alerts/:alertId/resolve`

**请求体:**
```json
{
  "resolvedBy": "60a1b2c3d4e5f6a7b8c9d0e6"
}
```

---

## Socket.io实时事件

### 连接建立

客户端连接到 Socket.io 服务器后，可以加入以下房间：

- `visitor:{visitorId}` - 接收游客个人通知
- `staff:{staffId}` - 接收员工个人通知
- `zone:{zoneName}` - 接收园区级通知
- `attraction:{attractionId}` - 接收项目排队更新

### 事件列表

#### 游客端事件

| 事件名称 | 说明 |
|---------|------|
| `virtual_queue_booking_confirmed` | 虚拟排队预约成功 |
| `virtual_queue_booking_cancelled` | 虚拟排队预约已取消 |
| `virtual_queue_checked_in` | 虚拟排队签到成功 |
| `safety_notification` | 安全通知 |
| `route_update` | 路线更新推荐 |

#### 员工端事件

| 事件名称 | 说明 |
|---------|------|
| `new_work_order` | 新工单分配 |
| `new_shift_assignment` | 新排班安排 |
| `shift_swap_pending` | 调班申请待审批 |
| `shift_swap_invitation` | 调班邀请 |
| `shift_swap_approved` | 调班审批结果 |
| `equipment_failure` | 设备故障通知 |
| `queue_alert` | 排队告警 |
| `staff_reallocation` | 人员重新分配 |
| `attraction_closed` | 项目关闭通知 |

#### 广播事件

| 事件名称 | 说明 |
|---------|------|
| `weather_alert` | 天气预警 |
| `alert` | 通用告警 |
| `queue_update` | 排队状态更新 |
| `staff_dispatched` | 人员调度通知 |
| `zone_weather_alert` | 园区级天气预警 |
| `equipment_alert` | 设备告警 |

---

## 核心数据模型

### Park (园区)
- 园区基本信息、容量、拥堵程度、历史数据

### Attraction (游乐项目)
- 项目信息、类型、容量、吞吐量、排队时间、虚拟排队配置

### Visitor (游客)
- 游客信息、门票类型、位置、偏好、满意度

### Employee (员工)
- 员工信息、角色、技能、可用性、排班偏好

### Queue (排队)
- 实时排队状态、排队队伍、预估等待时间

### VirtualQueue (虚拟排队)
- 时间窗口、预约记录、容量管理

### Shift (排班)
- 班次信息、人员分配、审批状态

### WorkOrder (工单)
- 调度工单、类型、优先级、分配状态

### Alert (告警)
- 天气/设备/安全告警、影响范围、处理状态

### Report (报表)
- 运营数据统计、分园区/分项目统计

---

## 自动任务

系统内置以下定时任务：

| 执行时间 | 任务 |
|---------|------|
| 每天 00:00 | 生成前一天的运营日报 |
| 每天 20:00 | 生成第二天的员工排班 |

---

## 阈值配置

| 参数 | 默认值 | 说明 |
|------|--------|------|
| `VIRTUAL_QUEUE_THRESHOLD` | 30分钟 | 排队超过此时间自动开启虚拟排队 |
| `FOOD_QUEUE_THRESHOLD` | 15分钟 | 餐饮排队超过此时间自动调度员工 |

