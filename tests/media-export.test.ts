import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_EXPORT_IMAGE_MAX_EDGE,
  DEFAULT_EXPORT_JPEG_QUALITY,
  embedMediaAssetsForHtml,
  estimateDataUrlBytes
} from '../src/lib/mediaExport';

function fakeDataUrl(decodedBytes: number, mime = 'image/jpeg'): string {
  // Base64 encodes 3 bytes into 4 chars
  const base64Chars = Math.ceil((decodedBytes * 4) / 3);
  return `data:${mime};base64,${'A'.repeat(base64Chars)}`;
}

test('estimateDataUrlBytes calculates approximate decoded size for base64 data URLs', () => {
  assert.equal(estimateDataUrlBytes(''), 0);
  assert.equal(estimateDataUrlBytes('data:image/jpeg;base64,'), 0);
  // 400 base64 chars -> 300 bytes
  assert.equal(estimateDataUrlBytes(`data:image/jpeg;base64,${'A'.repeat(400)}`), 300);
  // Raw string without comma still estimates cleanly
  assert.equal(estimateDataUrlBytes('A'.repeat(80)), 60);
});

test('embedMediaAssetsForHtml routes images through encodeImage and videos through encodeRaw', async () => {
  const imageCalls: Array<{ size: number; maxEdge: number; quality: number }> = [];
  const rawCalls: number[] = [];

  const blobs = new Map<string, Blob>([
    ['img-1', new Blob(['x'.repeat(1200)], { type: 'image/png' })],
    ['vid-1', new Blob(['v'.repeat(600)], { type: 'video/mp4' })]
  ]);

  const result = await embedMediaAssetsForHtml(
    [
      { id: 'img-1', kind: 'image' },
      { id: 'vid-1', kind: 'video' }
    ],
    {
      maxImageEdge: 960,
      jpegQuality: 0.75,
      loadBlob: async (id) => blobs.get(id) ?? null,
      encodeImage: async (blob, maxEdge, quality) => {
        imageCalls.push({ size: blob.size, maxEdge, quality });
        return fakeDataUrl(300, 'image/jpeg');
      },
      encodeRaw: async (blob) => {
        rawCalls.push(blob.size);
        return fakeDataUrl(600, 'video/mp4');
      }
    }
  );

  assert.equal(imageCalls.length, 1);
  assert.deepEqual(imageCalls[0], { size: 1200, maxEdge: 960, quality: 0.75 });
  assert.deepEqual(rawCalls, [600]);
  assert.equal(result.embedded.size, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.embeddedBytes, 900);
});

test('embedMediaAssetsForHtml skips missing blobs and videos exceeding maxVideoBytes', async () => {
  let rawCallCount = 0;
  const blobs = new Map<string, Blob>([
    ['big-vid', new Blob([new Uint8Array(2048)], { type: 'video/mp4' })],
    ['ok-vid', new Blob([new Uint8Array(512)], { type: 'video/mp4' })]
  ]);

  const result = await embedMediaAssetsForHtml(
    [
      { id: 'missing-1', kind: 'image' },
      { id: 'big-vid', kind: 'video' },
      { id: 'ok-vid', kind: 'video' }
    ],
    {
      maxVideoBytes: 1024,
      loadBlob: async (id) => blobs.get(id) ?? null,
      encodeRaw: async () => {
        rawCallCount++;
        return fakeDataUrl(512, 'video/mp4');
      }
    }
  );

  assert.equal(rawCallCount, 1);
  assert.equal(result.embedded.has('ok-vid'), true);
  assert.equal(result.embedded.has('big-vid'), false);
  assert.equal(result.embedded.has('missing-1'), false);
  assert.equal(result.skipped, 2);
});

test('embedMediaAssetsForHtml enforces maxTotalBytes budget and skips assets that overflow it', async () => {
  const blobs = new Map<string, Blob>([
    ['a', new Blob(['a'], { type: 'image/jpeg' })],
    ['b', new Blob(['b'], { type: 'image/jpeg' })],
    ['c', new Blob(['c'], { type: 'image/jpeg' })]
  ]);
  const sizes: Record<string, number> = { a: 600, b: 600, c: 300 };

  const result = await embedMediaAssetsForHtml(
    [
      { id: 'a', kind: 'image' },
      { id: 'b', kind: 'image' },
      { id: 'c', kind: 'image' }
    ],
    {
      maxTotalBytes: 1000,
      loadBlob: async (id) => blobs.get(id) ?? null,
      encodeImage: async (blob) => {
        const key = await blob.text();
        return fakeDataUrl(sizes[key]);
      }
    }
  );

  assert.equal(result.embedded.has('a'), true);
  assert.equal(result.embedded.has('b'), false);
  assert.equal(result.embedded.has('c'), true);
  assert.equal(result.embeddedBytes, 900);
  assert.equal(result.skipped, 1);
});

test('embedMediaAssetsForHtml survives loadBlob and encoder errors without throwing', async () => {
  let receivedDefaultEdge = 0;
  let receivedDefaultQuality = 0;

  const result = await embedMediaAssetsForHtml(
    [
      { id: 'load-throws', kind: 'image' },
      { id: 'encode-throws', kind: 'image' },
      { id: 'healthy', kind: 'image' }
    ],
    {
      loadBlob: async (id) => {
        if (id === 'load-throws') throw new Error('IndexedDB unavailable');
        return new Blob([id], { type: 'image/jpeg' });
      },
      encodeImage: async (blob, maxEdge, quality) => {
        receivedDefaultEdge = maxEdge;
        receivedDefaultQuality = quality;
        const text = await blob.text();
        if (text === 'encode-throws') throw new Error('Corrupt image');
        return fakeDataUrl(150);
      }
    }
  );

  assert.equal(receivedDefaultEdge, DEFAULT_EXPORT_IMAGE_MAX_EDGE);
  assert.equal(receivedDefaultQuality, DEFAULT_EXPORT_JPEG_QUALITY);
  assert.equal(result.embedded.size, 1);
  assert.equal(result.embedded.has('healthy'), true);
  assert.equal(result.skipped, 2);
});
