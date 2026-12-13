'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ipLocal } = require('../src/redeLocal');

test('aceita só endereços da rede de casa', () => {
  for (const ip of [
    '127.0.0.1', '::1', '::ffff:127.0.0.1', '10.0.0.5', '172.16.0.1', '172.31.255.254',
    '192.168.0.10', '::ffff:192.168.1.20', '169.254.3.4', 'fe80::1', 'fe80::abcd%12', 'fd12:3456::1',
  ]) assert.strictEqual(ipLocal(ip), true, ip);

  for (const ip of [
    '8.8.8.8', '172.15.0.1', '172.32.0.1', '200.150.10.1', '::ffff:8.8.8.8', '2804:14c::1',
    '100.64.0.1', '', undefined, 'abc', '192.168.1',
  ]) assert.strictEqual(ipLocal(ip), false, String(ip));
});
