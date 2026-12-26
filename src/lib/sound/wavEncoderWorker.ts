/// <reference lib="webworker" />

/**
 * Off-main-thread stereo 16-bit PCM WAV encoder & audio trimmer worker.
 * Keeps Audio Studio trimming, fade shaping, and browser-native video-audio conversion
 * responsive without blocking the UI thread.
 */

export interface WavWorkerRequest {
  id: string;
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
  trimStartSec?: number;
  trimEndSec?: number;
  volume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
}

export interface WavWorkerResponse {
  id: string;
  ok: boolean;
  wavBuffer?: ArrayBuffer;
  durationSec?: number;
  error?: string;
}

function encodeStereoWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  options: {
    trimStartSec: number;
    trimEndSec: number;
    volume: number;
    fadeInSec: number;
    fadeOutSec: number;
  }
): { wavBuffer: ArrayBuffer; durationSec: number } {
  const totalInSamples = Math.min(left.length, right.length);
  const startIdx = Math.max(0, Math.min(totalInSamples - 1, Math.floor(options.trimStartSec * sampleRate)));
  const rawEndIdx = options.trimEndSec > 0
    ? Math.min(totalInSamples, Math.ceil(options.trimEndSec * sampleRate))
    : totalInSamples;
  const endIdx = Math.max(startIdx + 1, rawEndIdx);
  const frameCount = endIdx - startIdx;

  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = frameCount * numChannels * bytesPerSample;
  const wavBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const fadeInSamples = Math.min(Math.floor(frameCount / 2), Math.max(0, Math.floor(options.fadeInSec * sampleRate)));
  const fadeOutSamples = Math.min(Math.floor(frameCount / 2), Math.max(0, Math.floor(options.fadeOutSec * sampleRate)));
  const vol = Math.max(0, Math.min(1.5, options.volume));

  let offset = 44;
  for (let i = 0; i < frameCount; i++) {
    let env = vol;
    if (fadeInSamples > 0 && i < fadeInSamples) {
      env *= i / fadeInSamples;
    }
    if (fadeOutSamples > 0 && i >= frameCount - fadeOutSamples) {
      env *= (frameCount - i) / fadeOutSamples;
    }
    const l = Math.max(-1, Math.min(1, left[startIdx + i] * env));
    const r = Math.max(-1, Math.min(1, right[startIdx + i] * env));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return {
    wavBuffer,
    durationSec: Math.round((frameCount / sampleRate) * 10) / 10,
  };
}

self.onmessage = (event: MessageEvent<WavWorkerRequest>) => {
  const msg = event.data;
  try {
    const result = encodeStereoWav(msg.left, msg.right, msg.sampleRate, {
      trimStartSec: msg.trimStartSec ?? 0,
      trimEndSec: msg.trimEndSec ?? 0,
      volume: msg.volume ?? 1,
      fadeInSec: msg.fadeInSec ?? 0,
      fadeOutSec: msg.fadeOutSec ?? 0,
    });
    const response: WavWorkerResponse = {
      id: msg.id,
      ok: true,
      wavBuffer: result.wavBuffer,
      durationSec: result.durationSec,
    };
    self.postMessage(response, [result.wavBuffer]);
  } catch (error) {
    const response: WavWorkerResponse = {
      id: msg.id,
      ok: false,
      error: error instanceof Error ? error.message : 'Worker WAV encoding failed.',
    };
    self.postMessage(response);
  }
};
