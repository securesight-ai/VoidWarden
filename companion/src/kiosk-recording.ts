import {
  MAX_KIOSK_AUDIO_BYTES,
  MAX_KIOSK_AUDIO_CHUNK,
  MAX_KIOSK_RECORDING_MS,
  type KioskVoiceStart,
} from "../../protocol/src/kiosk-recording.ts";

export type CompletedKioskRecording = Pick<KioskVoiceStart, "lang" | "mime"> & { audio: Buffer };

interface BufferedRecording {
  start: KioskVoiceStart;
  deadlineMs: number;
  audio: Buffer[];
  bytes: number;
}

export class KioskRecording {
  private pending: BufferedRecording | null = null;

  start(start: KioskVoiceStart, nowMs: number): boolean {
    if (this.pending !== null) return false;
    // Allow the final MediaRecorder event to cross the local link after the
    // browser's 30-second cutoff. The byte limit applies throughout.
    this.pending = { start, deadlineMs: nowMs + MAX_KIOSK_RECORDING_MS + 1000, audio: [], bytes: 0 };
    return true;
  }

  append(data: Uint8Array, nowMs: number): boolean {
    const pending = this.pending;
    if (pending === null) return false;
    if (nowMs > pending.deadlineMs || data.length === 0 || data.length > MAX_KIOSK_AUDIO_CHUNK ||
        pending.bytes + data.length > MAX_KIOSK_AUDIO_BYTES) {
      this.cancel();
      return false;
    }
    pending.audio.push(Buffer.from(data));
    pending.bytes += data.length;
    return true;
  }

  finish(submit: boolean, nowMs: number): CompletedKioskRecording | null {
    const pending = this.pending;
    this.cancel();
    if (!submit || pending === null || nowMs > pending.deadlineMs || pending.bytes === 0) return null;
    return { lang: pending.start.lang, mime: pending.start.mime, audio: Buffer.concat(pending.audio, pending.bytes) };
  }

  cancel(): void {
    this.pending = null;
  }
}
