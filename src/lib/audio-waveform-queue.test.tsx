import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AudioWaveformView } from "../components/audio-waveform.js";
import { cleanup, render } from "../test-utils/index.js";

/** Decodes wait here until the test lets one finish. */
const decoding: (() => void)[] = [];
const rates: number[] = [];
const fetched: string[] = [];

class HeldContext {
  constructor(_channels: number, _length: number, sampleRate: number) {
    rates.push(sampleRate);
  }
  decodeAudioData() {
    return new Promise((resolve) => {
      decoding.push(() => {
        resolve({
          numberOfChannels: 1,
          duration: 1,
          getChannelData: () => new Float32Array([0, 1]),
        });
      });
    });
  }
}

beforeEach(() => {
  decoding.length = 0;
  rates.length = 0;
  fetched.length = 0;
  vi.stubGlobal("OfflineAudioContext", HeldContext);
  vi.stubGlobal("fetch", (url: string) => {
    fetched.push(url);
    return Promise.resolve(new Response(new ArrayBuffer(8)));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
const finishOne = async () => {
  decoding.shift()?.();
  await settle();
};

it("decodes two clips at a time, at a low rate, and each clip once", async () => {
  const clips = ["cap:1", "cap:2", "cap:3", "cap:4", "cap:5"];
  render(
    <>
      {clips.map((url) => (
        <AudioWaveformView key={url} url={url} />
      ))}
      <AudioWaveformView url="cap:1" />
    </>,
  );
  await settle();
  expect(decoding).toHaveLength(2);
  expect(fetched).toEqual(["cap:1", "cap:2"]);
  while (decoding.length > 0) {
    expect(decoding.length).toBeLessThanOrEqual(2);
    await finishOne();
  }
  expect(fetched).toEqual(clips);
  expect(Math.max(...rates)).toBeLessThanOrEqual(8000);
});

it("never reads a clip that nothing shows any more", async () => {
  const onFailure = vi.fn();
  const view = (urls: readonly string[]) => (
    <>
      {urls.map((url) => (
        <AudioWaveformView key={url} url={url} onFailure={onFailure} />
      ))}
    </>
  );
  const first = render(view(["left:1", "left:2", "left:3"]));
  await settle();
  act(() => {
    first.container.remove();
  });
  cleanup();
  await finishOne();
  await finishOne();
  expect(fetched).toEqual(["left:1", "left:2"]);
  expect(onFailure).not.toHaveBeenCalled();
});
