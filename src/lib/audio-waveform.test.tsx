import { expect, it } from "vitest";
import {
  decodeWaveform,
  formatDuration,
  WAVEFORM_BARS,
  waveformPeaks,
} from "./audio-waveform.js";

it("folds samples into the loudest value per slice, scaled to the loudest bar", () => {
  const quiet = new Float32Array(100).fill(0.1);
  const loud = new Float32Array(100).fill(0.4);
  const samples = new Float32Array([...quiet, ...loud]);
  samples[10] = -0.2;
  expect(waveformPeaks([samples], 2)).toEqual([0.5, 1]);
});

it("takes the loudest channel and keeps silence at zero", () => {
  const left = new Float32Array([0, 0, 0, 0]);
  const right = new Float32Array([0, 0, 0.5, 0]);
  expect(waveformPeaks([left, right], 2)).toEqual([0, 1]);
  expect(waveformPeaks([left], 2)).toEqual([0, 0]);
});

it("returns flat bars for no samples and the requested count otherwise", () => {
  expect(waveformPeaks([], 3)).toEqual([0, 0, 0]);
  expect(waveformPeaks([new Float32Array(1000).fill(1)])).toHaveLength(
    WAVEFORM_BARS,
  );
});

it("reads a clip's length rounded up and elapsed time rounded down", () => {
  expect(formatDuration(7.2)).toBe("0:08");
  expect(formatDuration(8)).toBe("0:08");
  expect(formatDuration(65)).toBe("1:05");
  expect(formatDuration(7.9, "elapsed")).toBe("0:07");
  expect(formatDuration(-1)).toBe("0:00");
});

it("rejects a file the browser cannot decode instead of drawing a shape", async () => {
  class RejectingContext {
    decodeAudioData(): Promise<never> {
      return Promise.reject(new Error("unsupported"));
    }
  }
  Reflect.set(globalThis, "OfflineAudioContext", RejectingContext);
  await expect(decodeWaveform(new ArrayBuffer(8))).rejects.toThrow(
    "unsupported",
  );
});

it("decodes through Web Audio and reports the buffer's own duration", async () => {
  class FakeContext {
    decodeAudioData(): Promise<{
      numberOfChannels: number;
      duration: number;
      getChannelData: () => Float32Array;
    }> {
      const data = new Float32Array([0, 0.5, 0, 1]);
      return Promise.resolve({
        numberOfChannels: 1,
        duration: 2.5,
        getChannelData: () => data,
      });
    }
  }
  Reflect.set(globalThis, "OfflineAudioContext", FakeContext);
  const result = await decodeWaveform(new ArrayBuffer(8), 2);
  expect(result).toEqual({ peaks: [0.5, 1], durationSeconds: 2.5 });
});
