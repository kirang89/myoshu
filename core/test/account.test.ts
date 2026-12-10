import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from '../src/account.ts';
import { OGS_SERVER, SignInError } from '../src/ogs/connection.ts';
import type { Platform } from '../src/platform.ts';

function platform(token: string): Platform & { refusals: number } {
  return {
    refusals: 0,
    readToken: () => token,
    tokenRefused() {
      this.refusals += 1;
    },
    deviceId: () => 'device',
    appVersion: () => 'test',
    ogsServer: () => OGS_SERVER,
    loadStored: () => null,
    saveStored: () => {},
    removeStored: () => {},
    loadRecord: () => null,
    saveRecord: () => true,
  };
}

test('a refused token is reported to the host, which signs the person in again', async () => {
  const host = platform('stale');
  const account = createAccount(host, () => Promise.reject(new SignInError('token-refused', 'refused')));
  await assert.rejects(account.session(), SignInError);
  assert.equal(host.refusals, 1);
});

test('a failed sign-in is not kept: the next request tries again', async () => {
  let attempts = 0;
  const account = createAccount(platform('token'), () => {
    attempts += 1;
    return Promise.reject(new SignInError('server-error', 'down'));
  });
  await assert.rejects(account.session());
  await assert.rejects(account.session());
  assert.equal(attempts, 2);
});

test('a network failure is not taken for a refused token', async () => {
  const host = platform('token');
  const account = createAccount(host, () => Promise.reject(new SignInError('server-error', 'down')));
  await assert.rejects(account.session());
  assert.equal(host.refusals, 0);
});
