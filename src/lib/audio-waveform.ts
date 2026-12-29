import { useEffect, useRef, useState } from "react";

/** Bars drawn by default; the decoded audio is folded into this many peaks. */
export const WAVEFORM_BARS = 64;

/**
 * Seconds as `m:ss`. A clip's length rounds up, so a 7.2s clip reads 0:08;
 * an elapsed time rounds down, so playback never reads ahead of the sound.
 */
export function formatDuration(
  seconds: number,
  rounding: "length" | "elapsed" = "length",
): string {
  const whole = Math.max(
    0,
    rounding === "length" ? Math.ceil(seconds) : Math.floor(seconds),
  );
  const minutes = Math.floor(whole / 60);
  return `${String(minutes)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Fold decoded channels into `bars` peaks in 0..1. Each bar is the loudest
 * sample in its slice across every channel, scaled so the loudest bar is 1.
 * Silence stays 0: nothing here invents shape the audio does not have.
 */
export function waveformPeaks(
  channels: readonly Float32Array[],
  bars: number = WAVEFORM_BARS,
): readonly number[] {
  const length = channels.reduce(
    (most, channel) => Math.max(most, channel.length),
    0,
  );
  if (length === 0 || bars <= 0)
    return Object.freeze(Array.from({ length: Math.max(bars, 0) }, () => 0));
  const peaks = Array.from({ length: bars }, () => 0);
  for (let bar = 0; bar < bars; bar += 1) {
    const start = Math.floor((bar * length) / bars);
    const end = Math.max(start + 1, Math.floor(((bar + 1) * length) / bars));
    let peak = 0;
    for (const channel of channels) {
      const stop = Math.min(end, channel.length);
      for (let at = start; at < stop; at += 1)
        peak = Math.max(peak, Math.abs(channel[at] ?? 0));
    }
    peaks[bar] = peak;
  }
  const loudest = peaks.reduce((most, peak) => Math.max(most, peak), 0);
  return Object.freeze(
    loudest > 0 ? peaks.map((peak) => peak / loudest) : peaks,
  );
}

/** The peaks and length of one decoded clip. */
export type DecodedWaveform = Readonly<{
  peaks: readonly number[];
  durationSeconds: number;
}>;

/** Peaks need no fidelity, and a low rate keeps a long clip small in memory. */
const decodeRate = 8000;

/**
 * Decode a clip with the browser's own decoder and fold it into peaks. An
 * `OfflineAudioContext` decodes without opening an output device or waiting
 * for a user gesture. A file the browser cannot decode rejects.
 */
export async function decodeWaveform(
  bytes: ArrayBuffer,
  bars: number = WAVEFORM_BARS,
): Promise<DecodedWaveform> {
  const context = new OfflineAudioContext(1, 1, decodeRate);
  const buffer = await context.decodeAudioData(bytes);
  const channels = Array.from(
    { length: buffer.numberOfChannels },
    (_unused, at) => buffer.getChannelData(at),
  );
  return {
    peaks: waveformPeaks(channels, bars),
    durationSeconds: buffer.duration,
  };
}

/** Where reading a clip's waveform stands. */
export type WaveformState =
  | Readonly<{ status: "loading" }>
  | Readonly<{ status: "failed" }>
  | (Readonly<{ status: "ready" }> & DecodedWaveform);

/** Peaks already worked out: a few numbers a clip, so they are all kept. */
const peaked = new Map<string, DecodedWaveform>();

/** A decoded clip is large, so only this many are read and held at once. */
const decodesAtOnce = 2;
let decodes = 0;

type Waiter = Readonly<{
  ready: (waveform: DecodedWaveform) => void;
  failed: (cause: unknown) => void;
}>;
type Job = {
  url: string;
  bars: number;
  started: boolean;
  waiters: Set<Waiter>;
};
/** Clips being read or waiting their turn, oldest first. */
const jobs = new Map<string, Job>();

async function readAndDecode(
  url: string,
  bars: number,
): Promise<DecodedWaveform> {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`audio responded ${String(response.status)}`);
  return decodeWaveform(await response.arrayBuffer(), bars);
}

function startJobs(): void {
  for (const [key, job] of jobs) {
    if (decodes >= decodesAtOnce) return;
    if (job.started) continue;
    job.started = true;
    decodes += 1;
    void readAndDecode(job.url, job.bars)
      .then(
        (waveform) => {
          peaked.set(key, waveform);
          for (const waiter of job.waiters) waiter.ready(waveform);
        },
        // A failed read is not kept: the clip may be there on the next look.
        (cause: unknown) => {
          for (const waiter of job.waiters) waiter.failed(cause);
        },
      )
      .finally(() => {
        decodes -= 1;
        jobs.delete(key);
        startJobs();
      });
  }
}

/**
 * Ask for a clip's peaks. The returned function withdraws the ask: a clip
 * nobody waits for is not read, and its failure is nobody's to hear.
 */
function awaitWaveform(url: string, bars: number, waiter: Waiter): () => void {
  const key = `${String(bars)}:${url}`;
  const known = peaked.get(key);
  if (known !== undefined) {
    waiter.ready(known);
    return () => undefined;
  }
  const job = jobs.get(key) ?? {
    url,
    bars,
    started: false,
    waiters: new Set<Waiter>(),
  };
  jobs.set(key, job);
  job.waiters.add(waiter);
  startJobs();
  return () => {
    job.waiters.delete(waiter);
    if (!job.started && job.waiters.size === 0) jobs.delete(key);
  };
}

/**
 * The waveform of the clip at `url`, drawn from its decoded samples.
 * `onFailure` receives the reason a clip could not be read or decoded.
 */
export function useWaveform(
  url: string,
  bars: number = WAVEFORM_BARS,
  onFailure?: (cause: unknown) => void,
): WaveformState {
  const [state, setState] = useState<WaveformState>({ status: "loading" });
  const failure = useRef(onFailure);
  failure.current = onFailure;
  useEffect(() => {
    if (url === "") {
      setState({ status: "failed" });
      return;
    }
    setState({ status: "loading" });
    return awaitWaveform(url, bars, {
      ready: (waveform) => {
        setState({ status: "ready", ...waveform });
      },
      failed: (cause) => {
        failure.current?.(cause);
        setState({ status: "failed" });
      },
    });
  }, [url, bars]);
  return state;
}
