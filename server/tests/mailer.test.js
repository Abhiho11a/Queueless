process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert');
const env = require('../src/config/environment');
const { buildInvitationEmail, deliverInvitation } = require('../src/services/mailer.service');

// Force the production path so we exercise the real (configured) transport
// branch. Tests inject a mocked transport so NO real email is ever sent.
env.NODE_ENV = 'production';
env.isProduction = true;
env.CLIENT_URL = 'https://queueless.example';

test('buildInvitationEmail builds a secure accept link with recipient + org name', () => {
  const invitation = { _id: 'inv123', email: 'x@y.com', organizationId: { name: 'Acme Services' } };
  const msg = buildInvitationEmail({ invitation, token: 'RAWTOKEN' });

  assert.equal(msg.to, 'x@y.com');
  assert.ok(msg.subject.includes('Acme Services'));
  assert.ok(msg.html.includes('invitation=inv123'));
  assert.ok(msg.html.includes('token=RAWTOKEN'));
  assert.ok(msg.html.includes('https://queueless.example'));
});

test('deliverInvitation uses the injected transport and reports SENT (no creds leak)', async () => {
  env.SMTP_HOST = 'smtp.example.com';
  env.MAILER_PROVIDER = 'smtp';
  env.SMTP_USER = 'mailer@example.com';
  env.SMTP_PASS = 'super-secret-pass';
  env.SMTP_FROM = 'noreply@example.com';

  const sent = [];
  const fakeTransport = {
    sendMail: async (mail) => {
      sent.push(mail);
      return { messageId: 'm-123' };
    },
  };

  const res = await deliverInvitation(
    { invitation: { _id: 'inv1', email: 'invitee@acme.test', organizationId: { name: 'Acme' } }, token: 'T' },
    fakeTransport
  );

  assert.equal(res.status, 'SENT');
  assert.equal(res.delivered, true);
  assert.equal(res.messageId, 'm-123');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'invitee@acme.test');
  assert.equal(sent[0].from, 'noreply@example.com');
  // Sensitive credential must never appear in the outbound message.
  assert.ok(!JSON.stringify(sent[0]).includes('super-secret-pass'));
  assert.ok(!JSON.stringify(sent[0]).includes('mailer@example.com'));
});

test('deliverInvitation reports DELIVERY_FAILED without throwing when transport errors', async () => {
  const failingTransport = {
    sendMail: async () => {
      throw new Error('connection lost');
    },
  };

  const res = await deliverInvitation(
    { invitation: { _id: 'inv2', email: 'a@b.co' }, token: 'T' },
    failingTransport
  );
  assert.equal(res.status, 'DELIVERY_FAILED');
  assert.equal(res.delivered, false);
  assert.ok(res.note.includes('Email delivery failed'));
});

test('deliverInvitation returns DELIVERY_NOT_CONFIGURED when provider details are absent', async () => {
  env.SMTP_HOST = null;
  env.MAILER_PROVIDER = null;
  env.SMTP_USER = null;
  env.SMTP_PASS = null;

  const res = await deliverInvitation({ invitation: { _id: 'inv3', email: 'a@b.co' }, token: 'T' }, {});

  assert.equal(res.status, 'DELIVERY_NOT_CONFIGURED');
  assert.equal(res.delivered, false);
});

test('staging uses the real SMTP delivery path', async () => {
  env.isProduction = false;
  env.isStaging = true;
  env.SMTP_HOST = 'smtp.staging.example';
  env.MAILER_PROVIDER = 'smtp';
  env.SMTP_USER = 'mailer@staging.example';
  env.SMTP_PASS = 'staging-secret';
  env.SMTP_FROM = 'noreply@staging.example';

  let sendCount = 0;
  const fakeTransport = {
    sendMail: async () => {
      sendCount += 1;
      return { messageId: 'staging-123' };
    },
  };

  const res = await deliverInvitation(
    { invitation: { _id: 'inv4', email: 'invitee@staging.example' }, token: 'STAGING_TOKEN' },
    fakeTransport
  );
  assert.equal(res.status, 'SENT');
  assert.equal(res.delivered, true);
  assert.equal(sendCount, 1);
});
