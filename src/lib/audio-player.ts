import { useCallback, useState, useSyncExternalStore } from "react";
import { claimSound, releaseSound } from "./audio-playback.js";

/** One track a queue can play. */
export type AudioTrack = Readonly<{
  id: string;
  title: string;
  /** Known length, shown until the decoded clip states its own. */
  durationSeconds?: number | undefined;
  /**
   * The sound, held in memory or read on demand. A Blob starts inside the
   * press that asked for it, which browsers that block autoplay require.
   */
  source: Blob | (() => Promise<Blob>);
}>;

/** What happens when a track ends: stop at the end, repeat it, or repeat the queue. */
export type AudioLoop = "off" | "one" | "all";

/** Everything a player surface reads. */
export type AudioPlayerState<T extends AudioTrack = AudioTrack> = Readonly<{
  /** The loaded track; null when the player is closed. */
  track: T | null;
  queue: readonly T[];
  loop: AudioLoop;
  playing: boolean;
  /** True while the track's sound is being read. */
  loading: boolean;
  /** Elapsed seconds. */
  time: number;
  /** Length in seconds; 0 while unknown. */
  duration: number;
  /** The loaded sound, for drawing and saving; null until read. */
  url: string | null;
  blob: Blob | null;
}>;

/**
 * One queue on one audio element. It lives outside any view, so sound carries
 * on while the person moves around the surface that owns it.
 */
export type AudioPlayerStore<T extends AudioTrack = AudioTrack> = Readonly<{
  /** What the player holds now. */
  getState: () => AudioPlayerState<T>;
  /** Hear about every change; returns the way to stop. */
  subscribe: (listener: () => void) => () => void;
  /** Play a track; `queue` replaces the list Previous and Next walk. */
  play: (track: T, queue?: readonly T[]) => void;
  /** Pause the loaded track, or play this one. */
  toggle: (track: T, queue?: readonly T[]) => void;
  /** Pause, keeping the place in the track. */
  pause: () => void;
  /** The next track, wrapping to the first. */
  next: () => void;
  /** The previous track, wrapping to the last. */
  previous: () => void;
  /** Jump to a fraction of the loaded track, 0..1. */
  seek: (fraction: number) => void;
  /** Off, then this track, then the queue. */
  cycleLoop: () => void;
  /** Forget tracks that no longer exist; closes if the loaded one is among them. */
  drop: (ids: ReadonlySet<string>) => void;
  /** Stop and unload. The loop choice is kept. */
  close: () => void;
}>;

/** Why a track would not play. */
export type AudioPlayerFailure<T extends AudioTrack = AudioTrack> = Readonly<{
  track: T;
  cause: unknown;
}>;

const nextLoop = { off: "one", one: "all", all: "off" } as const;

/** The reason a media element refused a file, in plain words. */
function elementFailure(audio: HTMLAudioElement): Error {
  return new Error(
    audio.error?.code === MediaError.MEDIA_ERR_NETWORK
      ? "reading the file was interrupted"
      : "this browser could not decode the file",
    { cause: audio.error },
  );
}

/** A queue player. `onFailure` is told once why a track would not play. */
export function createAudioPlayer<T extends AudioTrack = AudioTrack>({
  onFailure,
}: Readonly<{
  onFailure: (failure: AudioPlayerFailure<T>) => void;
}>): AudioPlayerStore<T> {
  let state: AudioPlayerState<T> = {
    track: null,
    queue: [],
    loop: "off",
    playing: false,
    loading: false,
    time: 0,
    duration: 0,
    url: null,
    blob: null,
  };
  const listeners = new Set<() => void>();
  let element: HTMLAudioElement | null = null;
  /** Which load is current; a late answer for another track is dropped. */
  let request = 0;
  let frame = 0;

  function set(next: Partial<AudioPlayerState<T>>) {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  }
  const tick = () => {
    if (element === null || !state.playing) return;
    set({ time: element.currentTime });
    frame = requestAnimationFrame(tick);
  };
  function fail(cause: unknown) {
    const { track } = state;
    if (track === null) return;
    // Unloaded, so the next press reads the file again.
    unload();
    set({ playing: false, loading: false, time: 0, url: null, blob: null });
    onFailure({ track, cause });
  }
  function audio(): HTMLAudioElement {
    if (element !== null) return element;
    const made = new Audio();
    made.preload = "auto";
    made.addEventListener("ended", () => {
      if (state.loop === "one") {
        made.currentTime = 0;
        start();
      } else step(1, state.loop === "all");
    });
    made.addEventListener("pause", () => {
      // A queued event from the track just replaced must not stop this one.
      if (made.paused && state.url !== null) set({ playing: false });
    });
    made.addEventListener("durationchange", () => {
      if (Number.isFinite(made.duration) && made.duration > 0)
        set({ duration: made.duration });
    });
    made.addEventListener("error", () => {
      if (state.url !== null) fail(elementFailure(made));
    });
    element = made;
    return made;
  }
  function start() {
    const current = audio();
    const mine = request;
    claimSound(current);
    set({ playing: true });
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
    const { track } = state;
    if (track === null) return;
    current.play().catch((cause: unknown) => {
      // A pause or another track cut this start short: nothing failed.
      if (mine !== request || !state.playing) return;
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      if (cause instanceof DOMException && cause.name === "NotAllowedError") {
        set({ playing: false });
        onFailure({
          track,
          cause: new Error(
            "the browser blocked playback. Press play to start it",
            { cause },
          ),
        });
        return;
      }
      fail(current.error === null ? cause : elementFailure(current));
    });
  }
  function unload() {
    request += 1;
    const { url } = state;
    if (element !== null) {
      state = { ...state, url: null };
      element.pause();
      element.removeAttribute("src");
      releaseSound(element);
    }
    if (url !== null) URL.revokeObjectURL(url);
  }
  function attach(blob: Blob) {
    const url = URL.createObjectURL(blob);
    audio().src = url;
    set({ url, blob, loading: false });
    // A pause pressed while reading holds.
    if (state.playing) start();
  }
  function load(track: T) {
    unload();
    const mine = request;
    set({
      track,
      playing: true,
      loading: true,
      time: 0,
      duration: track.durationSeconds ?? 0,
      url: null,
      blob: null,
    });
    if (track.source instanceof Blob) {
      attach(track.source);
      return;
    }
    track.source().then(
      (blob) => {
        if (mine === request) attach(blob);
      },
      (cause: unknown) => {
        if (mine === request) fail(cause);
      },
    );
  }
  function play(track: T, queue?: readonly T[]) {
    const kept = queue ?? state.queue;
    set({
      queue: kept.some((entry) => entry.id === track.id) ? kept : [track],
    });
    if (state.track?.id !== track.id || (!state.url && !state.loading))
      load(track);
    else if (state.url === null) set({ playing: true });
    else start();
  }
  function pause() {
    set({ playing: false });
    element?.pause();
  }
  function restart() {
    if (element !== null) element.currentTime = 0;
    set({ time: 0 });
  }
  function step(by: -1 | 1, wrap = true) {
    const { queue, track } = state;
    const at = queue.findIndex((entry) => entry.id === track?.id);
    if (at < 0) return;
    const target =
      queue[at + by] ??
      (wrap ? queue[by > 0 ? 0 : queue.length - 1] : undefined);
    if (target === undefined) {
      pause();
      restart();
      return;
    }
    if (target.id === track?.id && state.url !== null) {
      restart();
      start();
      return;
    }
    load(target);
  }
  function close() {
    unload();
    set({
      track: null,
      queue: [],
      playing: false,
      loading: false,
      time: 0,
      duration: 0,
      url: null,
      blob: null,
    });
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    play,
    toggle: (track, queue) => {
      if (state.track?.id === track.id && state.playing) pause();
      else play(track, queue);
    },
    pause,
    next: () => {
      step(1);
    },
    previous: () => {
      step(-1);
    },
    seek: (fraction) => {
      if (element === null || state.url === null || !(state.duration > 0))
        return;
      const time = Math.min(1, Math.max(0, fraction)) * state.duration;
      element.currentTime = time;
      set({ time });
    },
    cycleLoop: () => {
      set({ loop: nextLoop[state.loop] });
    },
    drop: (ids) => {
      if (state.track === null) return;
      if (ids.has(state.track.id)) close();
      else if (state.queue.some((entry) => ids.has(entry.id)))
        set({ queue: state.queue.filter((entry) => !ids.has(entry.id)) });
    },
    close,
  };
}

/** A player that lives as long as its caller; closing it is the caller's to do. */
export function useCreateAudioPlayer<T extends AudioTrack = AudioTrack>(
  onFailure: (failure: AudioPlayerFailure<T>) => void,
): AudioPlayerStore<T> {
  const [player] = useState(() => createAudioPlayer<T>({ onFailure }));
  return player;
}

/**
 * Read one value from a player, and draw again only when it changes. Select a
 * primitive or a stored object: time moves on every frame.
 */
export function useAudioPlayerState<T extends AudioTrack, Value>(
  player: AudioPlayerStore<T>,
  select: (state: AudioPlayerState<T>) => Value,
): Value {
  const read = useCallback(() => select(player.getState()), [player, select]);
  return useSyncExternalStore(player.subscribe, read, read);
}
