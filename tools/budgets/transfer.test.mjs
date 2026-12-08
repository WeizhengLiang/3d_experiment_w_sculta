import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { recordTransfers } from './transfer.mjs';

test('milestones include partial transfers and exclude local bodies', () => {
  const session = new EventEmitter();
  const bytesAt = recordTransfers(session);
  const send = (event, payload) => session.emit('Network.' + event, payload);
  const network = { requestId: '1' };
  send('requestWillBeSent', { ...network, request: { url: 'http://localhost/model' } });
  send('responseReceived', { ...network, timestamp: 1, response: { encodedDataLength: 200 } });
  send('dataReceived', { ...network, timestamp: 2, encodedDataLength: 500 });
  send('loadingFinished', { ...network, timestamp: 3, encodedDataLength: 1150 });
  for (const url of ['data:,abc', 'http://localhost/track']) {
    const local = { requestId: '2' };
    send('requestWillBeSent', { ...local, request: { url } });
    send('requestServedFromCache', local);
    send('responseReceived', { ...local, timestamp: 4, response: { encodedDataLength: 300 } });
    send('loadingFinished', { ...local, timestamp: 5, encodedDataLength: 900 });
  }
  assert.deepEqual([0, 1, 2, 3, 5].map(bytesAt), [0, 200, 700, 1150, 1150]);
});
