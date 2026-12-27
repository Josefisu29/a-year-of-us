import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectVideoExportCapabilities,
  estimateRenderSizeMb,
  getExportDimensions,
  type ExportAspectRatio,
  type ExportQuality,
} from '../src/lib/mp4Renderer.ts';

test('mp4Renderer guarantees even H.264-compatible export dimensions across all ratios and qualities', () => {
  const ratios: ExportAspectRatio[] = ['9:16', '16:9', '1:1'];
  const qualities: ExportQuality[] = ['720p', '1080p'];
  for (const ratio of ratios) {
    for (const quality of qualities) {
      const dims = getExportDimensions(ratio, quality);
      assert.equal(dims.width % 2, 0, `${ratio} ${quality} width must be even`);
      assert.equal(dims.height % 2, 0, `${ratio} ${quality} height must be even`);
      assert.ok(dims.width >= 720 && dims.height >= 720);
    }
  }
  assert.deepEqual(getExportDimensions('9:16', '720p'), { width: 720, height: 1280 });
  assert.deepEqual(getExportDimensions('16:9', '1080p'), { width: 1920, height: 1080 });
  assert.deepEqual(getExportDimensions('1:1', '1080p'), { width: 1080, height: 1080 });
});

test('mp4Renderer estimates realistic file sizes and reports missing WebCodecs safely', async () => {
  const est720 = estimateRenderSizeMb(30, '720p', 24);
  const est1080 = estimateRenderSizeMb(30, '1080p', 30);
  assert.ok(est720 > 1 && est720 < 25);
  assert.ok(est1080 > est720);

  const caps = await detectVideoExportCapabilities({ width: 1280, height: 720, fps: 24 });
  assert.equal(caps.supportsWebCodecsMp4, false);
  assert.equal(caps.h264Codec, '');
  assert.ok(typeof caps.reason === 'string' && caps.reason.length > 0);
});
