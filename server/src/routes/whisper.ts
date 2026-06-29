import type { FastifyInstance } from "fastify";
import { config } from "../config.js";

const WHISPER_URL = process.env.WHISPER_URL ?? "http://localhost:8000";

export function whisperRoutes(app: FastifyInstance, _: unknown, done: () => void) {
  app.post("/transcribe", async (req, reply) => {
    try {
      const data = await req.file({ limits: { fileSize: 50 * 1024 * 1024 } });
      if (!data) {
        reply.status(400).send("No audio file uploaded");
        return;
      }

      const buffer = await data.toBuffer();
      const filename = data.filename || "recording.wav";
      const mimetype = data.mimetype || "audio/wav";

      const form = new FormData();
      form.append("file", new Blob([buffer], { type: mimetype }), filename);
      form.append("model", config.whisperModel);

      const res = await fetch(`${WHISPER_URL}/v1/audio/transcriptions`, {
        method: "POST",
        body: form,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => res.statusText);
        reply.status(res.status).send(text);
        return;
      }

      const transcription = (await res.json()) as { text?: string };
      reply.send({ text: transcription.text ?? "" });
      return;
    } catch (err: any) {
      reply.status(502).send(`Whisper ASR unavailable: ${err.message}`);
      return;
    }
  });

  done();
}
