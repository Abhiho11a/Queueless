const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { ROLES, USER_STATUS } = require('../constants');

const PLATFORM_ROLES = Object.freeze({
  USER: 'USER',
  SUPER_ADMIN: 'SUPER_ADMIN',
});

const userSchema = new mongoose.Schema(
  {
    // Global platform role (Phase 2.0 D2.1 / D3). ORGANIZATIONAL roles live on
    // OrganizationMembership documents, not here. This is additive; the legacy
    // `role` field is preserved for backward compatibility during the migration
    // window. Existing SUPER_ADMIN users resolve via role === 'SUPER_ADMIN' OR
    // platformRole === 'SUPER_ADMIN'.
    platformRole: {
      type: String,
      enum: Object.values(PLATFORM_ROLES),
      default: PLATFORM_ROLES.USER,
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false, // Never return password by default
    },
    phone: {
      type: String,
      trim: true,
      default: null,
    },
    role: {
      type: String,
      enum: {
        values: Object.values(ROLES),
        message: '{VALUE} is not a valid role',
      },
      default: ROLES.CUSTOMER,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
      index: true,
    },
    assignedBranchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(USER_STATUS),
      default: USER_STATUS.ACTIVE,
    },
    sessionVersion: {
      type: Number,
      default: 0,
      select: false,
    },
    // One-time activation/setup token (only used for secure first-admin bootstrap)
    setupTokenHash: {
      type: String,
      select: false,
      default: null,
    },
    setupTokenExpiresAt: {
      type: Date,
      default: null,
    },
    // Requires password change on next login (set for provisioned org admins).
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Index for listing staff/users per organization
userSchema.index({ organizationId: 1, role: 1 });

/**
 * Pre-save hook: hash password if modified
 */
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  try {
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

/**
 * Instance method: compare candidate password with stored hash
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

/**
 * Instance method: return user object without sensitive fields
 */
userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  delete obj.__v;
  delete obj.sessionVersion;
  return obj;
};

const User = mongoose.model('User', userSchema);

/**
 * Resolve whether a user is a platform-level SUPER_ADMIN. During the migration
 * window a user may carry the legacy role value or the new platformRole value.
 */
User.isPlatformAdmin = (user) =>
  Boolean(user) &&
  (user.platformRole === PLATFORM_ROLES.SUPER_ADMIN ||
    user.role === 'SUPER_ADMIN');

module.exports = User;
