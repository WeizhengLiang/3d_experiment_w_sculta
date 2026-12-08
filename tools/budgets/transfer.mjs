// CDP's dataReceived carries incremental encoded body bytes. loadingFinished
// supplies the authoritative total, including headers. Keep partial transfers
// at a milestone, and exclude local responses even when CDP reports their size.
export function recordTransfers(session) {
  const active = new Map();
  const changes = [];
  function update(request, timestamp, bytes) {
    changes.push({ timestamp, delta: bytes - request.bytes });
    request.bytes = bytes;
  }
  session.on('Network.requestWillBeSent', ({ requestId, request, timestamp, redirectResponse }) => {
    const prior = active.get(requestId);
    if (prior && redirectResponse && !prior.cached) update(prior, timestamp, redirectResponse.encodedDataLength);
    if (/^https?:/.test(request.url)) active.set(requestId, { bytes: 0, cached: false });
    else active.delete(requestId);
  });
  session.on('Network.requestServedFromCache', ({ requestId }) => {
    const request = active.get(requestId);
    if (request) request.cached = true;
  });
  session.on('Network.responseReceived', ({ requestId, response, timestamp }) => {
    const request = active.get(requestId);
    if (!request) return;
    request.cached ||= response.fromDiskCache || response.fromServiceWorker;
    update(request, timestamp, request.cached ? 0 : Math.max(0, response.encodedDataLength));
  });
  session.on('Network.dataReceived', ({ requestId, timestamp, encodedDataLength }) => {
    const request = active.get(requestId);
    if (request && !request.cached) update(request, timestamp, request.bytes + encodedDataLength);
  });
  session.on('Network.loadingFinished', ({ requestId, timestamp, encodedDataLength }) => {
    const request = active.get(requestId);
    if (request) update(request, timestamp, request.cached ? 0 : encodedDataLength);
    active.delete(requestId);
  });
  return cutoff => changes.reduce((sum, change) => sum + (change.timestamp <= cutoff ? change.delta : 0), 0);
}
