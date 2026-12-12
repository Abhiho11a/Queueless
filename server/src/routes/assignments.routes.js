const express = require('express');
const {
  listAssignments,
  createAssignment,
  updateAssignment,
  setAssignmentStatus,
} = require('../controllers/assignment.controller');
const { authenticate } = require('../middleware/auth.middleware');
const { membershipGuard } = require('../middleware/membership.middleware');
const { PERMISSIONS } = require('../policies/permissions');
const { validate } = require('../middleware/validate.middleware');
const { createAssignmentValidator, updateAssignmentValidator } = require('../validators/assignment.validator');

const router = express.Router();

// BranchAssignment management (Phase 2.6). membershipGuard attaches the active
// membership + scope; the controller enforces branch scope and permission
// regardless of rollout mode (this is membership-native functionality).
router.use(authenticate);
router.use(membershipGuard(PERMISSIONS.TEAM_CREATE_REVOKE_BRANCH_ASSIGNMENTS));

router.get('/', listAssignments);

router.post('/', createAssignmentValidator, validate, createAssignment);

router.patch('/:id', updateAssignmentValidator, validate, updateAssignment);

router.post('/:id/deactivate', setAssignmentStatus);
router.post('/:id/reactivate', setAssignmentStatus);

module.exports = router;
