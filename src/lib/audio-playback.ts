import { useCallback, useEffect, useRef, useState } from "react";

/** Only one clip sounds at a time: starting another stops the one playing. */
let sounding: HTMLAudioElement | null = null;

/** Take the one voice: whatever else is sounding pauses. */
export function claimSound(audio: HTMLAudioElement): void {
  if (sounding !== null && sounding !== audio) sounding.pause();
  sounding = audio;
}

/** Give the voice back when an element is finished with. */
export function releaseSound(audio: HTMLAudioElement): void {
  if (sounding === audio) sounding = null;
}

/** Playback of one clip; `progress` runs 0..1 while it plays. */
export type AudioPlayback = Readonly<{
  playing: boolean;
  progress: number;
  /** Play, or pause what is playing. */
  toggle: () => void;
  /** Jump to a fraction of the clip, 0..1. */
  seek: (fraction: number) => void;
}>;

/**
 * Play, pause and seek one clip with a native audio element. `onFailure`
 * receives the reason a clip would not play (a blocked or unreadable file),
 * so the owner can raise one toast rather than leave a dead button.
 */
export function useAudioPlayback(
  url: string,
  onFailure: (message: string, cause?: unknown) => void,
): AudioPlayback {
  const element = useRef<HTMLAudioElement | null>(null);
  const failure = useRef(onFailure);
  failure.current = onFailure;
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(
    () => () => {
      const audio = element.current;
      if (audio === null) return;
      audio.pause();
      releaseSound(audio);
      element.current = null;
    },
    [url],
  );

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const audio = element.current;
      if (audio !== null && audio.duration > 0)
        setProgress(Math.min(1, audio.currentTime / audio.duration));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [playing]);

  const audioFor = useCallback(() => {
    if (element.current !== null) return element.current;
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.addEventListener("ended", () => {
      setPlaying(false);
      setProgress(0);
      releaseSound(audio);
    });
    audio.addEventListener("pause", () => {
      setPlaying(false);
    });
    audio.addEventListener("error", () => {
      setPlaying(false);
      failure.current("This audio could not be played.");
    });
    element.current = audio;
    return audio;
  }, [url]);

  const toggle = useCallback(() => {
    const audio = audioFor();
    if (!audio.paused) {
      audio.pause();
      return;
    }
    claimSound(audio);
    setPlaying(true);
    audio.play().catch((cause: unknown) => {
      setPlaying(false);
      failure.current("This audio could not be played.", cause);
    });
  }, [audioFor]);

  const seek = useCallback(
    (fraction: number) => {
      const audio = audioFor();
      const known = Number.isFinite(audio.duration) && audio.duration > 0;
      if (!known) return;
      audio.currentTime = Math.min(1, Math.max(0, fraction)) * audio.duration;
      setProgress(Math.min(1, Math.max(0, fraction)));
    },
    [audioFor],
  );

  return { playing, progress, toggle, seek };
}
