import { Mail } from "lucide-react";

import { AppStatusBar, StatusBarChip } from "../src/blocks/app-status-bar.js";
import { NoticeTray } from "../src/blocks/notice-menu.js";
import { NoticeToaster } from "../src/blocks/notice-toaster.js";
import { Alert } from "../src/components/alert.js";
import { AudioPlayer } from "../src/components/audio-player.js";
import { Button } from "../src/components/button.js";
import { CodeInput } from "../src/components/code-input.js";
import { DataList, FactRow } from "../src/components/data-list.js";
import { FieldSet } from "../src/components/field.js";
import { KeycapButton } from "../src/components/keycap.js";
import { Callout } from "../src/components/technonomicon.js";
import type { AudioPlayerStore, AudioTrack } from "../src/lib/audio-player.js";

const nothing = () => undefined;
const price = "4";
const version = 3;

const track: AudioTrack = {
  id: "a",
  title: "Rain",
  source: () => Promise.resolve(new Blob()),
  durationSeconds: 65,
};
const state = {
  track,
  queue: [track],
  loop: "off",
  playing: false,
  loading: false,
  time: 0,
  duration: 65,
  url: null,
  blob: null,
} as const;
const player: AudioPlayerStore = {
  getState: () => state,
  subscribe: () => nothing,
  play: nothing,
  toggle: nothing,
  pause: nothing,
  next: nothing,
  previous: nothing,
  seek: nothing,
  cycleLoop: nothing,
  drop: nothing,
  close: nothing,
};

const notice = {
  id: "n",
  tone: "error",
  title: "Build failed",
  cause: "Out of space",
  reference: "R1",
  count: 2,
  source: { label: "Shed", icon: <Mail aria-hidden="true" /> },
  actions: [],
} as const;

/** Every component that wraps bare words, with words of the awkward kinds. */
export function NamesGallery() {
  return (
    <main className="grid justify-items-start gap-md p-lg">
      <Button>Add ${price}</Button>
      <Button>Publish v{version}</Button>
      <Button>Ada{"’"}s Team</Button>
      <Button>
        <Mail aria-hidden="true" />
        Send {version} codes
      </Button>
      <Button loading>Pay ${price}</Button>
      <Button loading loadingLabel={`Paying $${price}…`}>
        Pay ${price}
      </Button>
      <Button resultLabel="Paid">Pay ${price}</Button>
      <Alert title="Heads up" description="Read this">
        You have {version} days, <a href="#more">see why</a>.
      </Alert>
      <DataList>
        <FactRow icon={<Mail aria-hidden="true" />} label={`Plan ${price}`}>
          Pro
        </FactRow>
      </DataList>
      <FieldSet legend={`Plan ${price}`} icon={<Mail aria-hidden="true" />}>
        Body
      </FieldSet>
      <Callout kind="plan" title="Next">
        Ship v{version} today
      </Callout>
      <KeycapButton label="Dig" readout={`${price}/9`} />
      <AppStatusBar attachment={<span>Disk</span>}>
        <StatusBarChip label="Jobs" readout={`${price} left`} />
        Saved v{version}
      </AppStatusBar>
      <NoticeTray
        entries={[
          { ...notice, at: 0, unread: false, resolved: false, inert: false },
        ]}
        open
        onOpenChange={nothing}
        triggerRef={{ current: null }}
        onAction={nothing}
        onClear={nothing}
        now={60_000}
        showSource
        defaultExpandedId="n"
      />
      <NoticeToaster
        live={[{ ...notice, durationMs: null }]}
        onAction={nothing}
        onDismiss={nothing}
      />
      <AudioPlayer player={player} />
      <CodeInput aria-label="Code" value="12" onValueChange={nothing} />
    </main>
  );
}
