const mongoose = require('mongoose');

const STANDALONE_TRANSACTION_MESSAGE =
  /Transaction numbers are only allowed on a replica set member or mongos/i;
const STANDALONE_RETRYABLE_WRITES_MESSAGE =
  /This MongoDB deployment does not support retryable writes/i;
const TRANSACTION_TIMEOUT_MS = 30000;

function isUnsupportedTransactionError(error) {
  for (let candidate = error; candidate; candidate = candidate.cause) {
    if (
      candidate.code === 20 &&
      candidate.codeName === 'IllegalOperation' &&
      (
        STANDALONE_TRANSACTION_MESSAGE.test(String(candidate.message || '')) ||
        STANDALONE_RETRYABLE_WRITES_MESSAGE.test(String(candidate.message || ''))
      )
    ) {
      return true;
    }
  }
  return false;
}

async function withTransaction(operation, { allowStandaloneFallback = true } = {}) {
  const session = await mongoose.startSession();
  let result;
  let operationError;

  try {
    await session.withTransaction(async () => {
      result = await operation(session);
    }, { timeoutMS: TRANSACTION_TIMEOUT_MS });
  } catch (error) {
    operationError = error;
  }

  try {
    await session.endSession();
  } catch (cleanupError) {
    if (operationError) {
      throw new AggregateError(
        [operationError, cleanupError],
        'Transaction failed and its MongoDB session could not be closed'
      );
    }
    throw cleanupError;
  }

  if (operationError) {
    if (allowStandaloneFallback && isUnsupportedTransactionError(operationError)) {
      return operation(null);
    }
    throw operationError;
  }

  return result;
}

module.exports = {
  isUnsupportedTransactionError,
  TRANSACTION_TIMEOUT_MS,
  withTransaction,
};
