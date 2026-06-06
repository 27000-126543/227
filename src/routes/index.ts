import { Router } from 'express';
import * as recommendationController from '../controllers/recommendationController';
import * as queueController from '../controllers/queueController';
import * as schedulingController from '../controllers/schedulingController';
import * as reportController from '../controllers/reportController';
import * as emergencyController from '../controllers/emergencyController';

const router = Router();

router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Amusement Park Scheduler API is running',
    timestamp: new Date().toISOString()
  });
});

router.get('/recommendations/entry-times', recommendationController.getEntryRecommendations);
router.get('/recommendations/route/:visitorId', recommendationController.getOptimizedRoute);
router.get('/recommendations/attractions/:visitorId', recommendationController.getRecommendedAttractions);

router.post('/queue/join', queueController.joinQueue);
router.get('/queue/status/:attractionId', queueController.getQueueStatus);
router.get('/queue/virtual/slots/:attractionId', queueController.getAvailableSlots);
router.post('/queue/virtual/book', queueController.bookVirtualQueueSlot);
router.post('/queue/virtual/checkin', queueController.checkInVirtualQueueSlot);
router.delete('/queue/virtual/:visitorId/:attractionId', queueController.cancelVirtualBooking);

router.post('/scheduling/generate', schedulingController.createDailySchedule);
router.get('/scheduling/employee/:employeeId', schedulingController.getScheduleForEmployee);
router.post('/scheduling/swap', schedulingController.createShiftSwapRequest);
router.post('/scheduling/swap/approve', schedulingController.reviewShiftSwap);

router.post('/reports/generate', reportController.createDailyReport);
router.get('/reports', reportController.getReportList);
router.get('/reports/:reportId/export', reportController.exportReportExcel);

router.post('/emergency/weather', emergencyController.reportWeather);
router.post('/emergency/equipment', emergencyController.reportEquipmentIssue);
router.post('/emergency/food-queue/:attractionId', emergencyController.checkFoodQueue);
router.get('/emergency/alerts', emergencyController.getActiveAlerts);
router.post('/emergency/alerts/:alertId/resolve', emergencyController.resolveAlert);

export default router;
