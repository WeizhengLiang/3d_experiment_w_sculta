// The hub and scene share the download. Each scene still parses and owns its geometry.
const files = new Map<string, Promise<Blob>>();

export function pieceFile(url: string, download: () => Promise<Blob>) {
  const existing = files.get(url);
  if (existing) return existing;
  const file = download().catch(error => {
    discardPieceFile(url, file);
    throw error;
  });
  files.set(url, file);
  return file;
}

export function discardPieceFile(url: string, file: Promise<Blob>) {
  if (files.get(url) === file) files.delete(url);
}
