const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';

test('disconnectDB suppresses reconnect scheduling during shutdown', async () => {
  const db = require('../src/config/db');
  const originalConnect = mongoose.connect;
  const originalDisconnect = mongoose.disconnect;
  let connectCalls = 0;

  mongoose.connect = async () => {
    connectCalls += 1;
    return mongoose;
  };
  mongoose.disconnect = async () => {
    mongoose.connection.emit('disconnected');
  };

  try {
    await db.disconnectDB();
    mongoose.connection.emit('disconnected');
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(connectCalls, 0);
  } finally {
    mongoose.connect = originalConnect;
    mongoose.disconnect = originalDisconnect;
  }
});
