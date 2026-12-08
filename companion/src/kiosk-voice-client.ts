import { z } from "zod";
import type { CompletedKioskRecording } from "./kiosk-recording.ts";

const transcriptSchema = z.object({ text: z.string().trim().min(1).max(240) });
const readPlanSchema = z.object({ kind: z.literal("read"), summary: z.string().trim().min(1).max(240) });

/** The access broker supplies the kiosk credential. Audio and transcripts stay off the log. */
export class KioskVoiceClient {
  constructor(baseUrl: string, request: typeof fetch = fetch) {
    this.baseUrl = baseUrl;
    this.request = request;
  }

  private readonly baseUrl: string;
  private readonly request: typeof fetch;

  async record(recording: CompletedKioskRecording, confirmationId: string | null) {
    const { audio, lang, mime } = recording;
    const transcript = transcriptSchema.parse(await this.post("/api/stt", mime, new Uint8Array(audio), {
      "x-av-kiosk-language": lang,
    }));
    if (confirmationId !== null) return { kind: "confirmation" as const, text: transcript.text };

    const plan = readPlanSchema.parse(await this.post("/api/commands/plan", "application/json", JSON.stringify({
      text: transcript.text,
      context: { client: "kiosk", lang },
    })));
    return plan;
  }

  private async post(path: string, contentType: string, body: NonNullable<RequestInit["body"]>, headers: Record<string, string> = {}): Promise<unknown> {
    const timeoutMs = path === "/api/stt" ? 30_000 : 5_000;
    const response = await this.request(new URL(path, this.baseUrl), {
      method: "POST",
      body,
      headers: { ...headers, "content-type": contentType },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`Kiosk-API HTTP ${response.status}`);
    return response.json();
  }
}
