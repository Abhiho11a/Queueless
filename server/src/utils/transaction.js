const mongoose = require('mongoose');

const STANDALONE_TRANSACTION_MESSAGE =
  /Transaction numbers are only allowed on a replica set member or mongos/i;
const STANDALONE_RETRYABLE_WRITES_MESSAGE =
  /This MongoDB deployment does not support retryable writes/i;
// Standalone MongoDB rejects transactional writes with either an
// IllegalOperation (code 20) or NotPrimaryNoSecondaryOk (code 12). Match both,
// plus any error whose message references transactions/retryable writes.
const STANDALONE_ERROR_CODES = new Set([20, 12]);
const STANDALONE_ERROR_CODE_NAMES = new Set([
  'IllegalOperation',
  'NotPrimaryNoSecondaryOk',
]);
const TRANSACTION_RELATED_MESSAGE = /transaction|retryable write/i;
const TRANSACTION_TIMEOUT_MS = 30000;

function isUnsupportedTransactionError(error) {
  for (let candidate = error; candidate; candidate = candidate.cause) {
    const code = Number(candidate.code);
    const codeName = String(candidate.codeName || '');
    const message = String(candidate.message || '');
    const codeMatches = STANDALONE_ERROR_CODES.has(code);
    const codeNameMatches = STANDALONE_ERROR_CODE_NAMES.has(codeName);
    const messageMatches =
      STANDALONE_TRANSACTION_MESSAGE.test(message) ||
      STANDALONE_RETRYABLE_WRITES_MESSAGE.test(message) ||
      TRANSACTION_RELATED_MESSAGE.test(message);
    if ((codeMatches || codeNameMatches) && messageMatches) {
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

  // If the transaction failed because standalone MongoDB does not support
  // transactions / retryable writes, fall back to non-transactional execution
  // BEFORE endSession(). Session cleanup on a dead transaction must not mask
  // the fallback — otherwise the original error is rethrown as a 500 and the
  // caller (e.g. counter creation) fails on standalone CI topology.
  if (operationError && allowStandaloneFallback && isUnsupportedTransactionError(operationError)) {
    try { await session.endSession(); } catch { /* ignore cleanup error on fallback path */ }
    // Call the operation without a session so Mongoose treats it as a plain
    // non-transactional write (passing null session would be rejected).
    return operation();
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
    throw operationError;
  }

  return result;
}

module.exports = {
  isUnsupportedTransactionError,
  TRANSACTION_TIMEOUT_MS,
  withTransaction,
};
