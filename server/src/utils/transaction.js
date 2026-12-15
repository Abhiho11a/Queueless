const mongoose = require('mongoose');

const STANDALONE_TRANSACTION_MESSAGE =
  /Transaction numbers are only allowed on a replica set member or mongos/i;
const STANDALONE_RETRYABLE_WRITES_MESSAGE =
  /This MongoDB deployment does not support retryable writes/i;
const STANDALONE_ERROR_CODES = new Set([20, 12]);
const STANDALONE_ERROR_CODE_NAMES = new Set([
  'IllegalOperation',
  'NotPrimaryNoSecondaryOk',
]);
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
      STANDALONE_RETRYABLE_WRITES_MESSAGE.test(message);
    // Require both a known standalone error code/name AND a transaction-related
    // message. This avoids false positives (e.g. a DuplicateKey error whose
    // message happens to mention transactions).
    if ((codeMatches || codeNameMatches) && messageMatches) {
      return true;
    }
  }
  return false;
}

async function isStandaloneTopology() {
  try {
    if (mongoose.connection.readyState !== 1) return false;
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    return !hello.setName;
  } catch {
    return false;
  }
}

async function withTransaction(operation, { allowStandaloneFallback = true } = {}) {
  // Standalone MongoDB does not support transactions. Check topology before
  // attempting one so we can fall back to non-transactional execution without
  // relying on error-code matching (standalone error codes vary by driver
  // version and deployment).
  if (allowStandaloneFallback && (await isStandaloneTopology())) {
    return operation(null);
  }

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

  // Safety net: if a transaction error slips through (e.g. topology changed
  // between the check and the transaction), fall back to non-transactional
  // execution before endSession() so session cleanup cannot mask the fallback.
  if (operationError && allowStandaloneFallback && isUnsupportedTransactionError(operationError)) {
    try { await session.endSession(); } catch { /* ignore cleanup error on fallback path */ }
    return operation(null);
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
  isStandaloneTopology,
};
