import type { ReactNode } from "react";
import {
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";

import type {
  AudioLoop,
  AudioPlayerState,
  AudioPlayerStore,
  AudioTrack,
} from "../lib/audio-player.js";
import { useAudioPlayerState } from "../lib/audio-player.js";
import { formatDuration } from "../lib/audio-waveform.js";
import { cn } from "../lib/cn.js";
import { stableText } from "../lib/stable-text.js";
import { AudioScrubber } from "./audio-waveform.js";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "./dropdown-menu.js";
import { IconButton } from "./icon-button.js";

const loopLabels = {
  off: "Loop off",
  one: "Looping this track",
  all: "Looping the queue",
} as const satisfies Record<AudioLoop, string>;

/** The whole state: the bar draws the time, which moves every frame. */
const whole = <T extends AudioTrack>(state: AudioPlayerState<T>) => state;

/** Props for AudioPlayer. */
export type AudioPlayerProps<T extends AudioTrack = AudioTrack> = Readonly<{
  player: AudioPlayerStore<T>;
  /** The host's own save control for the loaded track. */
  download?: ReactNode;
  className?: string | undefined;
  /** Why the loaded clip's waveform could not be drawn. */
  onWaveformFailure?: ((cause: unknown) => void) | undefined;
}>;

/**
 * The lasting player bar: previous, play, next, the scrubbed waveform, loop,
 * queue, download and close. Nothing is drawn until a track is loaded. In a
 * narrow container Previous, Next and Download step aside; the queue still
 * reaches every track. Import `@fungi.computer/caps/audio-player.css`.
 */
export function AudioPlayer<T extends AudioTrack = AudioTrack>({
  player,
  download,
  className,
  onWaveformFailure,
}: AudioPlayerProps<T>): React.JSX.Element | null {
  const { track, queue, loop, playing, loading, time, duration, url } =
    useAudioPlayerState<T, AudioPlayerState<T>>(player, whole);
  if (track === null) return null;
  const loopLabel = loopLabels[loop];
  const elapsed = formatDuration(time, "elapsed");
  return (
    <div className="caps-audio-player-frame">
      <div
        aria-busy={loading}
        aria-label="Player"
        className={cn("caps-audio-player", className)}
        role="group"
      >
        <IconButton
          aria-label="Previous track"
          className="caps-audio-wide"
          icon={<SkipBack />}
          iconSize="sm"
          onClick={player.previous}
        />
        <IconButton
          aria-label={`${playing ? "Pause" : "Play"} ${track.title}`}
          icon={playing ? <Pause /> : <Play />}
          iconSize="sm"
          variant="accent"
          onClick={() => {
            player.toggle(track);
          }}
        />
        <IconButton
          aria-label="Next track"
          className="caps-audio-wide"
          icon={<SkipForward />}
          iconSize="sm"
          onClick={player.next}
        />
        <span className="caps-audio-player-title" title={track.title}>
          {track.title}
        </span>
        <AudioScrubber
          bars={96}
          duration={duration}
          label={`Seek in ${track.title}`}
          onFailure={onWaveformFailure}
          onSeek={player.seek}
          progress={duration > 0 ? time / duration : 0}
          url={url ?? ""}
        />
        <span className="caps-audio-player-time">
          {elapsed} / {formatDuration(duration)}
        </span>
        <IconButton
          active={loop !== "off"}
          aria-label={loopLabel}
          icon={loop === "one" ? <Repeat1 /> : <Repeat />}
          iconSize="sm"
          title={loopLabel}
          onClick={player.cycleLoop}
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <IconButton
                aria-label="Queue"
                icon={<ListMusic />}
                iconSize="sm"
                title="Queue"
              />
            }
          />
          <DropdownMenuContent align="end" className="caps-audio-queue">
            {queue.map((entry) => (
              <DropdownMenuCheckboxItem
                key={entry.id}
                checked={entry.id === track.id}
                closeOnClick
                onSelect={() => {
                  player.play(entry);
                }}
              >
                <span className="caps-audio-queue-title">{entry.title}</span>
                {stableText(
                  entry.durationSeconds === undefined
                    ? null
                    : ` · ${formatDuration(entry.durationSeconds)}`,
                )}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {download === undefined ? null : (
          <span className="caps-audio-wide">{download}</span>
        )}
        <IconButton
          aria-label="Close player"
          icon={<X />}
          iconSize="sm"
          onClick={player.close}
        />
      </div>
    </div>
  );
}
