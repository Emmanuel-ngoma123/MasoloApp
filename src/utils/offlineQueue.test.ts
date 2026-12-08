import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enqueueOutboxItem,
  markOutboxFailed,
  removeOutboxItem,
  type OutboxMessageItem,
} from './offlineQueue';

const makeItem = (localId: string): OutboxMessageItem => ({
  localId,
  conversationId: 'conv-1',
  payload: { text: `Message ${localId}`, kind: 'text' },
  createdAt: 1_700_000_000_000,
  attempts: 0,
});

test('enqueueOutboxItem adds unique items and avoids duplicates', () => {
  const first = makeItem('offline-1');
  const second = makeItem('offline-2');

  const q1 = enqueueOutboxItem([], first);
  assert.equal(q1.length, 1);

  const qDup = enqueueOutboxItem(q1, first);
  assert.equal(qDup.length, 1);

  const q2 = enqueueOutboxItem(qDup, second);
  assert.deepEqual(
    q2.map((i) => i.localId),
    ['offline-1', 'offline-2']
  );
});

test('markOutboxFailed increments attempts and stores error message', () => {
  const q = [makeItem('offline-1')];
  const failed = markOutboxFailed(q, 'offline-1', 'Réseau indisponible');

  assert.equal(failed[0].attempts, 1);
  assert.equal(failed[0].lastError, 'Réseau indisponible');
});

test('removeOutboxItem removes flushed items cleanly', () => {
  const q = [makeItem('offline-1'), makeItem('offline-2')];
  const remaining = removeOutboxItem(q, 'offline-1');

  assert.deepEqual(
    remaining.map((i) => i.localId),
    ['offline-2']
  );
});
