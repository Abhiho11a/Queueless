    if (String(existing.organizationId) !== String(req.membership.organizationId)) {
      throw new AppError('Branch assignment not found', 404);
    }
    assertBranchWithinScope(req, String(existing.branchId));

    const { serviceIds, counterIds, validFrom, validUntil } = req.body;
    let assignment;
    try {
      const updated = await membershipService.updateBranchAssignment(req.params.id, {
        serviceIds,
        counterIds,
        validFrom,
        validUntil,
        session,
      });
      await recordAudit({
        actorId: req.user.id,
        organizationId: req.membership.organizationId,
        branchId: existing.branchId,
        action: AUDIT_ACTIONS.BRANCH_ASSIGNMENT_UPDATED,
        resourceType: 'BRANCH_ASSIGNMENT',
        resourceId: updated._id,
        metadata: { updated: ['serviceIds', 'counterIds', 'validFrom', 'validUntil'] },
        session,
      });
      return updated;
    });

    return ApiResponse.success(res, 200, 'Branch assignment updated', assignment);
  } catch (err) {
    next(err);
  }
};

/** POST /api/assignments/:id/deactivate | /reactivate */
const setAssignmentStatus = async (req, res, next) => {
  try {
    requireActiveMembership(req);
    requirePermission(req, TEAM_MANAGE_PERM);
