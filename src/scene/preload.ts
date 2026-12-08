import { dioramaSchema } from './manifest';

const manifests = import.meta.glob<string>('../../content/dioramas/*.json', {
  eager: true, import: 'default', query: '?url&no-inline',
});

export interface AssetProgress {
  loaded: number;
  total?: number;
}

/** Warm the HTTP cache used by the scene and physics loaders without installing a scene in the hub. */
export async function preloadCase(id: string, signal: AbortSignal, progress: (bytes: AssetProgress) => void) {
  const { loadCase } = await import('../case/lib/catalog');
  signal.throwIfAborted();
  const data = loadCase(id);
  const manifestUrl = manifests[`../../content/dioramas/${data.dioramaId}.json`]
    ?? `${import.meta.env.BASE_URL}content/dioramas/${encodeURIComponent(data.dioramaId)}.json`;
  const files = new Map<string, { bytes: AssetProgress; body: Promise<Blob> }>();
  let discovered = false;

  function report() {
    let loaded = 0, total = 0;
    let known = discovered;
    for (const { bytes } of files.values()) {
      loaded += bytes.loaded;
      total += bytes.total ?? 0;
      known &&= bytes.total !== undefined;
    }
    progress({ loaded, total: known ? total : undefined });
  }

  function asset(path: string) {
    const url = new URL(path, document.baseURI).href;
    const prior = files.get(url);
    if (prior) return prior.body;
    const bytes: AssetProgress = { loaded: 0 };
    const body = download(url, signal, update => {
      Object.assign(bytes, update);
      report();
    });
    files.set(url, { bytes, body });
    return body;
  }

  async function models() {
    const blob = await asset(manifestUrl);
    const manifest = dioramaSchema.parse(JSON.parse(await blob.text()));
    if (manifest.id !== data.dioramaId) throw new Error(`Unexpected diorama: ${manifest.id}`);
    const paths = manifest.models.flatMap(model => model.breakable ? [model.url, model.breakable.piecesUrl] : [model.url]);
    // Inline clue models already arrived in the manifest. Their shared external
    // buffer is the breakable pieces file, also referenced by its owning model.
    const requests = paths.filter(path => !path.startsWith('data:')).map(asset);
    discovered = true;
    report();
    await Promise.all(requests);
  }

  await Promise.all([asset(data.storm.trackUrl), models()]);
}

async function download(url: string, signal: AbortSignal, update: (bytes: AssetProgress) => void) {
  signal.throwIfAborted();
  const request = new XMLHttpRequest();
  request.open('GET', url);
  request.responseType = 'blob';
  const abort = () => request.abort();
  signal.addEventListener('abort', abort, { once: true });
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
      request.onabort = () => reject(signal.reason);
      request.send();
    });
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
