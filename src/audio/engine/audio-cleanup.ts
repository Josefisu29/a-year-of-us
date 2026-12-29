const trackedObjectUrls = new Set<string>();

export function createManagedObjectUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  trackedObjectUrls.add(url);
  return url;
}

export function revokeManagedObjectUrl(url: string | null | undefined): void {
  if (!url) return;
  if (trackedObjectUrls.has(url)) {
    trackedObjectUrls.delete(url);
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
}

export function revokeAllManagedObjectUrls(): void {
  for (const url of trackedObjectUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
  trackedObjectUrls.clear();
}
