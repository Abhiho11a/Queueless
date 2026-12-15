// Loaded only by the isolated lifecycle probes. No URI or command documents are logged.
const mongoose = require('mongoose');
const { createRequire } = require('node:module');
const clients = new Map();
let next = 0;
function snapshot(stage) {
  const sockets = process._getActiveHandles().filter(h => h.constructor?.name === 'Socket')
    .map(h => ({ fd: h.fd, local: h.localPort, remote: h.remotePort,
      address: h.remoteAddress === '127.0.0.1' ? 'loopback' : undefined }));
  console.log('[trace]', JSON.stringify({ stage, clients: [...clients.values()],
    connections: mongoose.connections.map(c => ({ id: c.id, state: c.readyState })),
    resources: process.getActiveResourcesInfo(), sockets,
    requests: process._getActiveRequests().map(r => r.constructor.name) }));
}
function monitor(driver, label) {
  const proto = driver.MongoClient.prototype;
  const { connect, close } = proto;
  proto.connect = async function (...args) {
    if (!clients.has(this)) {
      const id = label + '-' + (++next);
      clients.set(this, id);
      for (const event of ['topologyOpening','topologyClosed','connectionPoolCreated',
        'connectionPoolClosed','connectionCreated','connectionClosed','serverOpening','serverClosed']) {
        this.on(event, e => console.log('[driver]', id, event, e.connectionId ?? ''));
      }
      snapshot(id + ':connect');
    }
    const result = await connect.apply(this, args);
    snapshot(clients.get(this) + ':open');
    return result;
  };
  proto.close = async function (...args) {
    const id = clients.get(this);
    snapshot(id + ':closing');
    const result = await close.apply(this, args);
    clients.delete(this);
    snapshot(id + ':closed');
    return result;
  };
}
function install() {
  const native = require('mongodb');
  monitor(mongoose.mongo, 'mongoose');
  if (native.MongoClient !== mongoose.mongo.MongoClient) monitor(native, 'native');
  console.log('[versions]', process.version, mongoose.version,
    ...['mongoose', 'mongodb-memory-server-core'].map(name =>
      name + '/mongodb=' + createRequire(require.resolve(name))('mongodb/package.json').version));
}
function finish() {
  snapshot('finished');
  console.log('[ownership] open=' + ([...clients.values()].join(',') || 'none') +
    ' states=' + mongoose.connections.map(c => c.readyState).join(','));
  for (const ms of [250, 1500, 5000]) setTimeout(() => snapshot('after-' + ms), ms).unref();
}
module.exports = { snapshot, install, finish };
