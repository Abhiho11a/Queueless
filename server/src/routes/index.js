const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const organizationRoutes = require('./organization.routes');
const hierarchyRoutes = require('./hierarchy.routes');
const queueRoutes = require('./queue.routes');
const appointmentRoutes = require('./appointment.routes');
const notificationRoutes = require('./notification.routes');
const staffRoutes = require('./staff.routes');
const customerRoutes = require('./customer.routes');
const analyticsRoutes = require('./analytics.routes');
const qrRoutes = require('./qr.routes');
const meRoutes = require('./me.routes');
const invitationRoutes = require('./invitation.routes');
const superAdminRoutes = require('./superAdmin.routes');
const assignmentRoutes = require('./assignments.routes');

const router = express.Router();

// Base health route
router.use('/health', healthRoutes);

// Authentication routes
router.use('/auth', authRoutes);

// Organization & tenant routes
router.use('/organizations', organizationRoutes);

// Staff management routes
router.use('/staff', staffRoutes);

// Hierarchy routes (Departments, Services, Counters)
router.use('/hierarchy', hierarchyRoutes);

// Core Queue Engine routes
router.use('/queues', queueRoutes);

// Appointment & Hybrid Queue routes
router.use('/appointments', appointmentRoutes);

// In-App Notification routes
router.use('/notifications', notificationRoutes);

// Authenticated Customer workspace & dashboard routes
router.use('/customer', customerRoutes);

// Analytics & Operational Intelligence
router.use('/analytics', analyticsRoutes);

// Printable QR Code Generator
router.use('/qr', qrRoutes);

// Authenticated workspace / membership selection (Phase 2.2)
router.use('/me', meRoutes);

// Invitation engine (Phase 2.3)
router.use('/invitations', invitationRoutes);

// Super Admin platform onboarding (Phase 2.3)
router.use('/super-admin', superAdminRoutes);

// BranchAssignment management (Phase 2.6)
router.use('/assignments', assignmentRoutes);

module.exports = router;
