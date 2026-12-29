import { useRef, type KeyboardEvent, type PointerEvent } from "react";

import { cn } from "../lib/cn.js";
import {
  formatDuration,
  useWaveform,
  WAVEFORM_BARS,
} from "../lib/audio-waveform.js";

/** Props for AudioWaveformView. */
export type AudioWaveformViewProps = Readonly<{
  url: string;
  /** How much has played, 0..1; bars before it take the accent. */
  progress?: number;
  bars?: number;
  className?: string | undefined;
  /** Why the clip could not be read or decoded. */
  onFailure?: ((cause: unknown) => void) | undefined;
}>;

/**
 * Bars for the decoded clip at `url`. While it decodes, or if it cannot be
 * decoded, a flat baseline holds the space: no shape is ever drawn that the
 * audio does not have. Import `@fungi.computer/caps/audio-player.css`.
 */
export function AudioWaveformView({
  url,
  progress = 0,
  bars = WAVEFORM_BARS,
  className,
  onFailure,
}: AudioWaveformViewProps): React.JSX.Element {
  const waveform = useWaveform(url, bars, onFailure);
  const peaks = waveform.status === "ready" ? waveform.peaks : null;
  return (
    <span
      aria-hidden="true"
      className={cn("caps-waveform", className)}
      data-waveform={waveform.status}
    >
      {Array.from({ length: bars }, (_unused, at) => (
        <span
          className="caps-waveform-bar"
          data-played={at / bars < progress ? "" : undefined}
          key={at}
          style={{ height: `max(2px, ${String((peaks?.[at] ?? 0) * 100)}%)` }}
        />
      ))}
    </span>
  );
}

/** Seconds an arrow key moves. */
const keyStep = 5;

/** Props for AudioScrubber. */
export type AudioScrubberProps = AudioWaveformViewProps &
  Readonly<{
    label: string;
    /** Length in seconds; 0 while unknown, when nothing can be sought. */
    duration: number;
    /** Jump to a fraction of the clip, 0..1. */
    onSeek: (fraction: number) => void;
  }>;

/** A waveform a person presses, drags or arrows along to move through a clip. */
export function AudioScrubber({
  label,
  duration,
  onSeek,
  progress = 0,
  className,
  ...waveform
}: AudioScrubberProps): React.JSX.Element {
  const dragging = useRef(false);
  const seekTo = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) onSeek((event.clientX - box.left) / box.width);
  };
  const stop = () => {
    dragging.current = false;
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(duration > 0)) return;
    const elapsed = progress * duration;
    const to = {
      ArrowLeft: elapsed - keyStep,
      ArrowDown: elapsed - keyStep,
      ArrowRight: elapsed + keyStep,
      ArrowUp: elapsed + keyStep,
      Home: 0,
      End: duration,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    onSeek(to / duration);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(progress * duration)}
      aria-valuetext={
        duration > 0
          ? `${formatDuration(progress * duration, "elapsed")} of ${formatDuration(duration)}`
          : undefined
      }
      className={cn("caps-audio-scrubber", className)}
      onKeyDown={key}
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        seekTo(event);
      }}
      onPointerMove={(event) => {
        if (dragging.current) seekTo(event);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <AudioWaveformView {...waveform} progress={progress} />
    </div>
  );
}
