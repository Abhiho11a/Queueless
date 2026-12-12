const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const OrganizationMembership = require('../models/OrganizationMembership');
const config = require('../config/environment');
const { AppError } = require('../utils/apiResponse');
const { ROLES, USER_STATUS } = require('../constants');

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

// Fixed dummy hash used so that login attempts for unknown emails pay the same
// bcrypt cost as known ones, preventing email enumeration via timing (L-10).
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('timing-attack-dummy-password', 12);

/**
 * Generate a signed JWT for a user
 */
const generateToken = (user) => {
  const payload = {
    id: user._id,
    role: user.role,
    platformRole: user.platformRole || (user.role === ROLES.SUPER_ADMIN ? 'SUPER_ADMIN' : 'USER'),
    organizationId: user.organizationId || null,
    sv: user.sessionVersion || 0,
  };

  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn: config.JWT_EXPIRES_IN,
  });
};

/**
 * Register a new user
 */
const registerUser = async ({ name, email, password, phone, role }) => {
  const normalizedEmail = normalizeEmail(email);
  // Check if user already exists
  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    throw new AppError('An account with this email already exists', 409);
  }

  // Public self-registration is limited to customers. STAFF and
  // ORGANIZATION_ADMIN accounts grant privileged queue/tenant access and must
  // be created by an administrator via invitation or provisioning (BUG-01).
  if (role && role !== ROLES.CUSTOMER) {
    throw new AppError(
      'Only customer accounts can be self-registered. Staff and organization accounts must be invited by an administrator.',
      403
    );
  }

  const assignedRole = ROLES.CUSTOMER;

  const user = await User.create({
    name,
    email: normalizedEmail,
    password,
    phone: phone || null,
    role: assignedRole,
  });

  const token = generateToken(user);
  const safeUser = user.toSafeObject();

  return { user: safeUser, token };
};

/**
 * Authenticate user with email/password and return JWT.
 * `role` is the role the user selected at login; it is validated against the
 * user's actual role so a customer cannot pose as an org admin, etc.
 */
const loginUser = async ({ email, password, role }) => {
  const normalizedEmail = normalizeEmail(email);
  // Find user and explicitly include password field
  const user = await User.findOne({ email: normalizedEmail }).select('+password +sessionVersion');
  if (!user) {
    // Unknown email: pay the same bcrypt cost as a known account so login
    // timing does not enumerate accounts (L-10).
    await bcrypt.compare('will-not-match', DUMMY_PASSWORD_HASH);
    throw new AppError('Invalid email or password', 401);
  }

  if (user.status === USER_STATUS.PENDING_SETUP) {
    throw new AppError('Account setup is pending. Please complete activation using your setup link.', 403);
  }

  // Check if user is active
  if (user.status !== 'ACTIVE') {
    throw new AppError('Your account has been deactivated. Please contact support.', 403);
  }

  // Verify password
  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    throw new AppError('Invalid email or password', 401);
  }

  // Validate the selected login role against the user's actual role so a
  // customer cannot pose as an org admin / super admin (and vice versa).
  if (role && user.role !== role && !(role === 'SUPER_ADMIN' && User.isPlatformAdmin(user))) {
    throw new AppError('Invalid role for this account', 403);
  }

  if (!User.isPlatformAdmin(user)) {
    const memberships = await OrganizationMembership.find({ userId: user._id })
      .select('status')
      .lean();
    if (memberships.length && !memberships.some((membership) => membership.status === 'ACTIVE')) {
      throw new AppError('Your organization membership is inactive. Contact your organization administrator.', 403);
    }
  }

  const token = generateToken(user);
  const safeUser = user.toSafeObject();

  return { user: safeUser, token, mustChangePassword: Boolean(user.mustChangePassword) };
};

/**
 * Change the authenticated user's password.
 * Requires the current password and enforces minimum length.
 * Clears mustChangePassword after a successful change and revokes every
 * previously issued session token (see sessionVersion bump below).
 */
const changePassword = async ({ userId, currentPassword, newPassword }) => {
  const MIN_PASSWORD_LENGTH = 8;

  if (!newPassword || String(newPassword).length < MIN_PASSWORD_LENGTH) {
    throw new AppError(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      400
    );
  }

  const user = await User.findById(userId).select('+password +sessionVersion');
  if (!user) {
    throw new AppError('User not found', 404);
  }

  // Verify current password
  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw new AppError('Current password is incorrect', 401);
  }

  // Prevent reusing the same password
  if (await user.comparePassword(newPassword)) {
    throw new AppError('New password must differ from the current password', 400);
  }

  user.password = newPassword;
  user.mustChangePassword = false;
  // Revoke every previously issued token (this design has no refresh tokens;
  // `sessionVersion` is the revocation mechanism checked by the HTTP auth
  // middleware and the socket handshake). Bumping before generateToken keeps
  // the current device signed in with the returned token while all other
  // devices/sessions — including a stolen token — are rejected (BUG-06).
  user.sessionVersion = Number(user.sessionVersion || 0) + 1;
  await user.save();

  // Evict live sockets that authenticated with a now-stale session version.
  // Best-effort: the HTTP revocation above is authoritative even when the
  // socket layer is unavailable (e.g. unit tests without initSocket).
  try {
    const { disconnectStaleUserSockets } = require('./socketAccess.service');
    disconnectStaleUserSockets(user._id, user.sessionVersion);
  } catch (err) {
    console.warn('[Auth] Failed to evict stale sockets after password change:', err.message);
  }

  const token = generateToken(user);
  const safeUser = user.toSafeObject();

  return { user: safeUser, token };
};

/**
 * Get user profile by ID
 */
const getUserById = async (userId) => {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  return user.toSafeObject();
};

/**
 * Update user profile
 */
const updateUserProfile = async (userId, updates) => {
  const allowedFields = ['name', 'phone'];
  const sanitizedUpdates = {};

  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      sanitizedUpdates[field] = updates[field];
    }
  }

  const user = await User.findByIdAndUpdate(userId, sanitizedUpdates, {
    new: true,
    runValidators: true,
  });

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return user.toSafeObject();
};

/**
 * Create a user with an admin-assigned role (for org admin creating staff, etc.)
 */
const createUserByAdmin = async ({ name, email, password, phone, role, organizationId, assignedBranchId }, session = null) => {
  const normalizedEmail = normalizeEmail(email);
  const existingUser = await User.findOne({ email: normalizedEmail }).session(session || undefined);
  if (existingUser) {
    throw new AppError('An account with this email already exists', 409);
  }

  const [user] = await User.create([{
    name,
    email: normalizedEmail,
    password,
    phone: phone || null,
    role,
    organizationId: organizationId || null,
    assignedBranchId: assignedBranchId || null,
  }], { session });

  return user.toSafeObject();
};

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Securely bootstrap the INITIAL Super Admin. Idempotent: refuses to create
 * a second Super Admin. Generates a one-time activation token (only its hash
 * is stored) with an expiry.
 */
const bootstrapSuperAdmin = async ({ email, name }) => {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) {
    throw new AppError('A Super Admin email is required', 400);
  }

  const existingAdmin = await User.findOne({
    $or: [{ role: ROLES.SUPER_ADMIN }, { platformRole: 'SUPER_ADMIN' }],
  });
  if (existingAdmin) {
    throw new AppError(
      'A Super Admin account already exists. Bootstrap is only allowed once. Use the account activation flow instead.',
      409
    );
  }

  // One-time activation token (24h expiry)
  const activationToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const user = await User.create({
    name: name || 'Platform Super Admin',
    email: normalizedEmail,
    password: crypto.randomBytes(24).toString('base64'), // random placeholder, replaced at activation
    platformRole: 'SUPER_ADMIN',
    role: ROLES.SUPER_ADMIN,
    organizationId: null,
    status: USER_STATUS.PENDING_SETUP,
    setupTokenHash: hashToken(activationToken),
    setupTokenExpiresAt: expiresAt,
  });

  return { admin: user.toSafeObject(), activationToken, expiresAt };
};

/**
 * Complete the Super Admin setup: verify one-time token, set real password, activate.
 */
const activateSuperAdmin = async ({ email, token, name, password }) => {
  const user = await User.findOne({ email: normalizeEmail(email) }).select(
    '+password +setupTokenHash +sessionVersion'
  );
  if (!user || !User.isPlatformAdmin(user)) {
    throw new AppError('Setup link is invalid or the account does not exist', 400);
  }
  if (user.status !== USER_STATUS.PENDING_SETUP) {
    throw new AppError('This account has already been activated', 400);
  }
  if (!user.setupTokenHash || !user.setupTokenExpiresAt) {
    throw new AppError('No pending setup token found for this account', 400);
  }
  if (user.setupTokenExpiresAt < new Date()) {
    throw new AppError('This setup link has expired. Please contact your platform administrator.', 410);
  }
  if (hashToken(token) !== user.setupTokenHash) {
    throw new AppError('Setup token is invalid or has already been used', 400);
  }

  user.name = name || user.name;
  user.password = password;
  user.platformRole = 'SUPER_ADMIN';
  user.status = USER_STATUS.ACTIVE;
  user.setupTokenHash = null;
  user.setupTokenExpiresAt = null;
  await user.save();

  const token2 = generateToken(user);
  return { user: user.toSafeObject(), token: token2 };
};

/**
 * Revoke all existing JWT sessions for the authenticated user.
 */
const revokeUserSessions = async (userId) => {
  const user = await User.findById(userId).select('+sessionVersion');
  if (!user) {
    throw new AppError('User not found', 404);
  }
  user.sessionVersion = Number(user.sessionVersion || 0) + 1;
  await user.save();

  // Evict live sockets authenticated with a now-stale session version.
  try {
    const { disconnectStaleUserSockets } = require('./socketAccess.service');
    disconnectStaleUserSockets(user._id, user.sessionVersion);
  } catch (err) {
    console.warn('[Auth] Failed to evict stale sockets after session revocation:', err.message);
  }

  return { revoked: true };
};

module.exports = {
  generateToken,
  registerUser,
  loginUser,
  changePassword,
  getUserById,
  updateUserProfile,
  createUserByAdmin,
  bootstrapSuperAdmin,
  activateSuperAdmin,
  revokeUserSessions,
};
