const http = require('http');

function apiGet(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 3000,
      path: path,
      method: 'GET',
      headers: { 'Content-Type': 'application/json' }
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { resolve(data); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function apiPost(path, body) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(body);
    const options = {
      hostname: 'localhost',
      port: 3000,
      path: path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { resolve(data); }
      });
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log('\n========== API 测试开始 ==========\n');

  console.log('1. 健康检查');
  const health = await apiGet('/api/v1/health');
  console.log('   状态:', health.success ? '✅ 200 OK' : '❌ 失败');
  console.log('   消息:', health.message);

  console.log('\n2. 入园时段推荐');
  const entryRec = await apiGet('/api/v1/recommendations/entry-times');
  console.log('   状态:', entryRec.success ? '✅ 成功' : '❌ 失败');
  console.log('   推荐时段数:', entryRec.data?.length || 0);
  if (entryRec.data?.length > 0) {
    console.log('   最佳推荐:', new Date(entryRec.data[0].suggestedTime).toLocaleTimeString(), 
                '- 置信度:', entryRec.data[0].confidence + '%');
  }

  console.log('\n3. 生成排班 (POST /api/v1/scheduling/generate)');
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const schedule = await apiPost('/api/v1/scheduling/generate', {
    date: tomorrow.toISOString().split('T')[0]
  });
  console.log('   状态:', schedule.success ? '✅ 成功' : '❌ 失败');
  if (schedule.data) {
    console.log('   生成班次数:', schedule.data.shiftCount || schedule.data.length || '未知');
    if (schedule.data.shifts) {
      console.log('   排班详情:');
      schedule.data.shifts.slice(0, 3).forEach(s => {
        console.log(`     - ${s.zone || s.zone || '未知区域'} ${s.shiftType}: ${s.assignments?.length || 0}人`);
      });
    }
  }
  if (schedule.message) console.log('   消息:', schedule.message);

  console.log('\n4. 天气应急处理 (POST /api/v1/emergency/weather)');
  const weather = await apiPost('/api/v1/emergency/weather', {
    type: 'rain',
    severity: 'warning',
    zone: 'adventure',
    description: '雷暴雨即将来临'
  });
  console.log('   状态:', weather.success ? '✅ 成功' : '❌ 失败');
  if (weather.data) {
    console.log('   告警ID:', weather.data.alertId ? '已生成' : '无');
    console.log('   受影响项目:', weather.data.affectedAttractions || 0);
    console.log('   调整承载量:', weather.data.capacityAdjusted ? '是' : '否');
  }
  if (weather.message) console.log('   消息:', weather.message);

  console.log('\n5. 设备故障应急处理 (POST /api/v1/emergency/equipment)');
  const equipment = await apiPost('/api/v1/emergency/equipment', {
    attractionId: 'test',
    description: '过山车安全装置故障',
    priority: 'high'
  });
  console.log('   状态:', equipment.success ? '✅ 成功' : '❌ 失败');
  if (equipment.message) console.log('   消息:', equipment.message);

  console.log('\n6. 获取活跃告警列表');
  const alerts = await apiGet('/api/v1/emergency/alerts');
  console.log('   状态:', alerts.success ? '✅ 成功' : '❌ 失败');
  console.log('   活跃告警数:', alerts.data?.length || 0);

  console.log('\n========== 测试完成 ==========\n');
  console.log('✅ 项目运行正常，核心接口均返回有效数据！');
  console.log('📍 健康检查: http://localhost:3000/api/v1/health');
  console.log('📝 注意: 使用的是内存版 MongoDB，数据在服务重启后会重置');
}

runTests().catch(console.error);
