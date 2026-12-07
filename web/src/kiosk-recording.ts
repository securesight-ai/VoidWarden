import {
  KIOSK_AUDIO_MIME_TYPES,
  MAX_KIOSK_AUDIO_BYTES,
  MAX_KIOSK_AUDIO_CHUNK,
  MAX_KIOSK_RECORDING_MS,
  type KioskSpeechLanguage,
  type KioskVoiceEnd,
  type KioskVoiceStart,
} from "../../protocol/src/kiosk-recording.ts";

export type RecordingStatus = "idle" | "requesting" | "recording" | "submitted" | "unavailable" | "failed";

interface RecordingDeps {
  canRecord: () => boolean;
  getStream: () => Promise<MediaStream>;
  createRecorder: (stream: MediaStream) => MediaRecorder;
  send: (frame: KioskVoiceStart | KioskVoiceEnd | Blob) => boolean;
  status: (status: RecordingStatus) => void;
  setTimer: (fn: () => void, ms: number) => ReturnType<typeof window.setTimeout>;
  clearTimer: (timer: ReturnType<typeof window.setTimeout>) => void;
}

interface Capture {
  stream?: MediaStream;
  recorder?: MediaRecorder;
  timer?: ReturnType<typeof window.setTimeout>;
  submit: boolean;
  sentBytes: number;
}

export function createKioskRecorder(stream: MediaStream): MediaRecorder {
  const mimeType = KIOSK_AUDIO_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  if (mimeType === undefined) throw new Error("no supported kiosk recording format");
  return new MediaRecorder(stream, { mimeType });
}

function stopTracks(stream?: MediaStream): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

export class KioskPushToTalk {
  private readonly deps: RecordingDeps;
  private active: Capture | null = null;

  constructor(deps: RecordingDeps) {
    this.deps = deps;
  }

  async start(lang: KioskSpeechLanguage): Promise<void> {
    if (this.active !== null) return;
    if (!this.deps.canRecord()) {
      this.deps.status("unavailable");
      return;
    }
    const capture: Capture = { submit: true, sentBytes: 0 };
    this.active = capture;
    this.deps.status("requesting");
    try {
      const stream = await this.deps.getStream();
      if (this.active !== capture) {
        stopTracks(stream);
        return;
      }
      capture.stream = stream;
      if (!this.deps.canRecord()) {
        this.finish(false);
        return;
      }
      const recorder = this.deps.createRecorder(stream);
      const mime = KIOSK_AUDIO_MIME_TYPES.find((type) => recorder.mimeType.split(";")[0] === type);
      if (mime === undefined || !this.deps.send({ type: "voice_start", lang, mime })) {
        this.finish(false);
        this.deps.status("unavailable");
        return;
      }
      capture.recorder = recorder;
      recorder.addEventListener("dataavailable", (event) => {
        if (this.active !== capture || !capture.submit || event.data.size === 0) return;
        capture.sentBytes += event.data.size;
        if (capture.sentBytes > MAX_KIOSK_AUDIO_BYTES) {
          this.finish(false);
          return;
        }
        for (let offset = 0; offset < event.data.size; offset += MAX_KIOSK_AUDIO_CHUNK) {
          if (!this.deps.send(event.data.slice(offset, offset + MAX_KIOSK_AUDIO_CHUNK))) {
            this.finish(false);
            break;
          }
        }
      });
      recorder.addEventListener("stop", () => this.complete(capture));
      recorder.addEventListener("error", () => {
        this.finish(false);
        this.deps.status("failed");
      });
      recorder.start(250);
      capture.timer = this.deps.setTimer(() => this.finish(true), MAX_KIOSK_RECORDING_MS);
      this.deps.status("recording");
    } catch (error) {
      if (this.active !== capture) return;
      console.warn("kiosk: recording could not start", error instanceof Error ? error.name : "unknown");
      this.finish(false);
      this.deps.status("failed");
    }
  }

  finish(submit: boolean): void {
    const capture = this.active;
    if (capture === null) return;
    capture.submit &&= submit;
    if (capture.timer !== undefined) this.deps.clearTimer(capture.timer);
    if (capture.recorder === undefined || !submit) {
      // Cancel immediately so a late permission or dataavailable event is ignored.
      this.complete(capture);
      if (capture.recorder?.state !== undefined && capture.recorder.state !== "inactive") capture.recorder.stop();
    } else if (capture.recorder.state !== "inactive") {
      capture.recorder.stop();
      stopTracks(capture.stream);
    }
  }

  private complete(capture: Capture): void {
    if (this.active !== capture) return;
    this.active = null;
    if (capture.timer !== undefined) this.deps.clearTimer(capture.timer);
    stopTracks(capture.stream);
    if (capture.recorder === undefined) {
      this.deps.status("idle");
      return;
    }
    const submit = capture.submit && capture.sentBytes > 0;
    const sent = this.deps.send({ type: "voice_end", submit });
    this.deps.status(!sent ? "unavailable" : submit ? "submitted" : "idle");
  }
}
