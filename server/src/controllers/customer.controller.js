const customerService = require('../services/customer.service');
const queueService = require('../services/queue.service');
const { ApiResponse } = require('../utils/apiResponse');

/**
 * GET /api/customer/dashboard/stats
 * Customer metrics (Upcoming, Completed, Cancelled, Total Visits)
 * Derived strictly from authenticated req.user.id
 */
const getDashboardStats = async (req, res, next) => {
  try {
    const customerId = req.user.id;
    const stats = await customerService.getCustomerDashboardStats(customerId);
    return ApiResponse.success(res, 200, 'Customer dashboard statistics retrieved', stats);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/customer/dashboard/upcoming
 * Customer upcoming appointments
 */
const getUpcomingAppointments = async (req, res, next) => {
  try {
    const customerId = req.user.id;
    const appointments = await customerService.getUpcomingAppointments(customerId);
    return ApiResponse.success(res, 200, 'Upcoming appointments retrieved', appointments);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/customer/active-queue
 * Returns the authenticated customer's active (unfinished) queue entry with
 * peopleAhead + estimation. Null when none.
 */
const getActiveQueue = async (req, res, next) => {
  try {
    const customerId = req.user.id;
    const active = await queueService.getActiveQueueForCustomer(customerId);
    return ApiResponse.success(res, 200, 'Active queue retrieved', active);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getDashboardStats,
  getUpcomingAppointments,
  getActiveQueue,
};
