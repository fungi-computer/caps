import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AudioPlayer } from "../components/audio-player.js";
import { cleanup, fireKey, render, requireValue } from "../test-utils/index.js";
import {
  createAudioPlayer,
  type AudioPlayerStore,
  type AudioTrack,
} from "./audio-player.js";

/** jsdom has no media engine: play and pause only move the state it reports. */
class FakeAudio extends EventTarget {
  static made: FakeAudio[] = [];
  src = "";
  preload = "";
  paused = true;
  currentTime = 0;
  duration = 40;
  error = null;
  refusal: Error | null = null;
  constructor() {
    super();
    FakeAudio.made.push(this);
  }
  play(): Promise<void> {
    if (this.refusal) return Promise.reject(this.refusal);
    this.paused = false;
    this.dispatchEvent(new Event("durationchange"));
    return Promise.resolve();
  }
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
  removeAttribute(): void {
    this.src = "";
  }
  end(): void {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
    this.dispatchEvent(new Event("ended"));
  }
}

const element = () => {
  const audio = FakeAudio.made.at(-1);
  if (!audio) throw new Error("No audio element was made");
  return audio;
};
const track = (id: string): AudioTrack => ({
  id,
  title: `Track ${id}`,
  durationSeconds: 40,
  source: new Blob([id]),
});
const [a, b, c] = [track("a"), track("b"), track("c")];
const onFailure = vi.fn();
let player: AudioPlayerStore;
let urls = 0;

beforeEach(() => {
  FakeAudio.made = [];
  onFailure.mockReset();
  vi.stubGlobal("Audio", FakeAudio);
  URL.createObjectURL = vi.fn(() => `blob:${String((urls += 1))}`);
  URL.revokeObjectURL = vi.fn();
  player = createAudioPlayer({ onFailure });
});
afterEach(() => {
  player.close();
  cleanup();
  vi.unstubAllGlobals();
});

const now = () => player.getState().track?.id;

it("walks the queue in its own order and wraps on Previous and Next", () => {
  player.play(a, [a, b, c]);
  expect(now()).toBe("a");
  player.next();
  expect(now()).toBe("b");
  player.previous();
  player.previous();
  expect(now()).toBe("c");
  player.next();
  expect(now()).toBe("a");
});

it("moves on when a track ends and stops after the last with loop off", () => {
  player.play(b, [a, b, c]);
  element().end();
  expect(now()).toBe("c");
  element().end();
  expect(player.getState()).toMatchObject({ playing: false, time: 0 });
  expect(now()).toBe("c");
});

it("repeats one track, or the whole queue, as the loop key says", () => {
  player.play(c, [a, b, c]);
  player.cycleLoop();
  element().currentTime = 40;
  element().end();
  expect(now()).toBe("c");
  expect(element().currentTime).toBe(0);
  expect(player.getState().playing).toBe(true);
  player.cycleLoop();
  element().end();
  expect(now()).toBe("a");
  player.cycleLoop();
  expect(player.getState().loop).toBe("off");
});

it("seeks by fraction and never outside the track", () => {
  player.play(a);
  player.seek(0.25);
  expect(element().currentTime).toBe(10);
  player.seek(3);
  expect(element().currentTime).toBe(40);
  player.seek(-1);
  expect(element().currentTime).toBe(0);
});

it("drops a late read for a track the person already left", async () => {
  let answer: (blob: Blob) => void = () => undefined;
  const slow: AudioTrack = {
    id: "slow",
    title: "Slow",
    source: () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  };
  player.play(slow, [slow, b]);
  expect(player.getState().loading).toBe(true);
  player.next();
  const url = player.getState().url;
  answer(new Blob(["late"]));
  await Promise.resolve();
  expect(now()).toBe("b");
  expect(player.getState().url).toBe(url);
});

it("holds a pause pressed while the sound is still being read", async () => {
  const slow: AudioTrack = {
    id: "slow",
    title: "Slow",
    source: () => Promise.resolve(new Blob(["x"])),
  };
  player.play(slow);
  player.pause();
  await Promise.resolve();
  expect(player.getState()).toMatchObject({ playing: false, loading: false });
});

it("says why a track could not be read and reads it again on the next press", async () => {
  const cause = new Error("the Computer is asleep");
  const source = vi.fn(() => Promise.reject(cause));
  const gone: AudioTrack = { id: "gone", title: "Gone", source };
  player.play(gone);
  await Promise.resolve();
  await Promise.resolve();
  expect(onFailure).toHaveBeenCalledExactlyOnceWith({ track: gone, cause });
  player.play(gone);
  expect(source).toHaveBeenCalledTimes(2);
});

it("closes when the loaded track is deleted and forgets other deleted ones", () => {
  player.play(b, [a, b, c]);
  player.drop(new Set(["c"]));
  expect(player.getState().queue).toEqual([a, b]);
  player.drop(new Set(["b"]));
  expect(player.getState().track).toBeNull();
});

const button = (name: string) =>
  requireValue(
    document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`),
    name,
  );
const press = (name: string) => {
  act(() => {
    button(name).click();
  });
};

it("draws nothing until a track is loaded, then drives the player", () => {
  const { container } = render(<AudioPlayer player={player} />);
  expect(container.firstChild).toBeNull();
  act(() => {
    player.play(a, [a, b]);
  });
  press("Next track");
  expect(button("Pause Track b")).toBeTruthy();
  act(() => {
    fireKey(
      requireValue(document.querySelector('[role="slider"]'), "scrubber"),
      { key: "End" },
    );
  });
  expect(element().currentTime).toBe(40);
  press("Loop off");
  expect(button("Looping this track")).toBeTruthy();
  press("Close player");
  expect(container.firstChild).toBeNull();
});

it("says the place on the scrubber in minutes and seconds", () => {
  player.play(a);
  const view = render(<AudioPlayer player={player} />);
  act(() => {
    player.seek(0.25);
    element().dispatchEvent(new Event("timeupdate"));
  });
  expect(
    view.queryBySelector('[role="slider"]')?.getAttribute("aria-valuetext"),
  ).toBe("0:10 of 0:40");
});
