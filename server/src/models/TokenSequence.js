const mongoose = require('mongoose');

const tokenSequenceSchema = new mongoose.Schema(
  {
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      default: null,
      index: true,
    },
    counterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Counter',
      default: null,
      index: true,
    },
    date: {
      type: String, // Format: YYYY-MM-DD
      required: true,
      index: true,
    },
    seq: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Unique compound index guarantees strictly sequential, collision-free token generation
// Counter-wise (simplified architecture): one sequence per counter per day.
// Partial: legacy service-based sequences have counterId = null.
tokenSequenceSchema.index(
  { counterId: 1, date: 1 },
  { unique: true, partialFilterExpression: { counterId: { $type: 'objectId' } } }
);

// Legacy unique index on serviceId + date preserved for existing data.
// Partial: counter-wise sequences have serviceId = null.
tokenSequenceSchema.index(
  { serviceId: 1, date: 1 },
  { unique: true, partialFilterExpression: { serviceId: { $type: 'objectId' } } }
);

const TokenSequence = mongoose.model('TokenSequence', tokenSequenceSchema);

module.exports = TokenSequence;
