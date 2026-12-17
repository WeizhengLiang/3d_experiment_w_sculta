import { loadRapier } from '../physics/world';
import { dioramaSchema } from './manifest';
import { pieceFile } from './piece-file';

const manifests = import.meta.glob<string>('../../content/dioramas/*.json', {
  eager: true, import: 'default', query: '?url&no-inline',
});
const caseIds = new Set(Object.values(import.meta.glob<string>('/content/cases/**/*.json', {
  eager: true, import: 'id',
})));

export interface AssetProgress {
  loaded: number;
  total?: number;
}

/** Warm the case assets and keep the fracture GLB available for the scene loader. */
export async function preloadCase(id: string, signal: AbortSignal, progress: (bytes: AssetProgress) => void) {
  signal.throwIfAborted();
  // The hub can unlock a marker before its case ships.
  if (!caseIds.has(id)) throw new Error(`Unknown case "${id}".`);
  let scriptBytes = 0;
  let scriptsReady = false;
  const files = new Map<string, { bytes: AssetProgress; body: Promise<Blob> }>();
  let discovered = false;

  function report() {
    if (signal.aborted) return;
    let loaded = scriptBytes, total = scriptBytes;
    let known = discovered && scriptsReady;
    for (const { bytes } of files.values()) {
      loaded += bytes.loaded;
      total += bytes.total ?? 0;
      known &&= bytes.total !== undefined;
    }
    progress({ loaded, total: known ? total : undefined });
  }

  function asset(path: string, pieces = false) {
    signal.throwIfAborted();
    const url = new URL(path, document.baseURI).href;
    const prior = files.get(url);
    if (prior) return prior.body;
    const bytes: AssetProgress = { loaded: 0 };
    function updateBytes(update: AssetProgress) {
      Object.assign(bytes, update);
      report();
    }
    // A scene may already be waiting for the pieces when the hub cancels its preload.
    const body = pieces ? pieceFile(url, () => download(url, undefined, updateBytes)).then(blob => {
      if (bytes.total === undefined) updateBytes({ loaded: blob.size, total: blob.size });
      return blob;
    }) : download(url, signal, updateBytes);
    files.set(url, { bytes, body });
    return body;
  }

  async function models(dioramaId: string) {
    const manifestUrl = manifests[`../../content/dioramas/${dioramaId}.json`]
      ?? `${import.meta.env.BASE_URL}content/dioramas/${encodeURIComponent(dioramaId)}.json`;
    const blob = await asset(manifestUrl);
    const manifest = dioramaSchema.parse(JSON.parse(await blob.text()));
    if (manifest.id !== dioramaId) throw new Error(`Unexpected diorama: ${manifest.id}`);
    const requests = [];
    for (const model of manifest.models) {
      const piecesUrl = model.breakable?.piecesUrl;
      if (piecesUrl && !piecesUrl.startsWith('data:')) requests.push(asset(piecesUrl, true));
      if (!model.url.startsWith('data:')) requests.push(asset(model.url));
    }
    discovered = true;
    report();
    await Promise.all(requests);
  }

  const catalog = import('../case/lib/catalog');
  async function warmScripts() {
    // The module loader shares its promises with caseIntro and also fetches transitive chunks.
    // loadRapier() also fetches and starts Rapier's .wasm file, and shares the engine with the storm.
    const root = new URL(import.meta.env.DEV ? '/' : '.', import.meta.url).href;
    const counted = new Set<string>();
    function count(entries: PerformanceEntry[]) {
      for (const entry of entries) {
        if (!(entry instanceof PerformanceResourceTiming) || !entry.name.startsWith(root)) continue;
        if (!['script', 'link', 'other', 'fetch'].includes(entry.initiatorType)) continue;
        if (counted.has(entry.name) || !/\.(?:[cm]?[jt]s|wasm)$/.test(new URL(entry.name).pathname)) continue;
        counted.add(entry.name);
        scriptBytes += entry.encodedBodySize;
      }
    }
    // Observe completions directly, even if the resource history has filled up.
    const observer = new PerformanceObserver(list => {
      count(list.getEntries());
      report();
    });
    const disconnect = () => observer.disconnect();
    observer.observe({ type: 'resource' });
    signal.addEventListener('abort', disconnect, { once: true });
    try {
      await Promise.all([
        catalog,
        import('./load-models'),
        loadRapier(),
        import('../audio/score'),
      ]);
      signal.throwIfAborted();
      count(observer.takeRecords());
      scriptsReady = true;
      report();
    } finally {
      signal.removeEventListener('abort', disconnect);
      disconnect();
    }
  }

  async function warmAssets() {
    const { loadCase } = await catalog;
    signal.throwIfAborted();
    const data = loadCase(id);
    await Promise.all([asset(data.storm.trackUrl), models(data.dioramaId)]);
  }
  await Promise.all([warmScripts(), warmAssets()]);
}

async function download(url: string, signal: AbortSignal | undefined, update: (bytes: AssetProgress) => void) {
  signal?.throwIfAborted();
  const request = new XMLHttpRequest();
  request.open('GET', url);
  request.responseType = 'blob';
  const abort = () => request.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    return await new Promise<Blob>((resolve, reject) => {
      request.onprogress = event => update({
        loaded: event.loaded, total: event.lengthComputable ? event.total : undefined,
      });
      request.onload = event => {
        if (request.status < 200 || request.status >= 300) {
          reject(new Error(`Loading ${url} failed (HTTP ${request.status})`));
          return;
        }
        update({ loaded: event.loaded, total: event.loaded });
        resolve(request.response);
      };
      request.onerror = () => reject(new Error(`Loading ${url} failed`));
      request.onabort = () => reject(signal?.reason);
      request.send();
    });
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}
