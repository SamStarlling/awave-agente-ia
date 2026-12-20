import { z } from "zod";

export const createInstanceSchema = z.object({
  // Vai no caminho das URLs da Evolution.
  instance_name: z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/, "Use only letters, numbers, - and _"),
});

export const updateInstanceSchema = z.object({
  active_agent_id: z.string().uuid().nullable().optional(),
});

// looseObject mantém os campos não declarados (url e mimetype das mídias, por exemplo).
export const evolutionWebhookPayloadSchema = z.object({
  event: z.string(),
  instance: z.string(),
  data: z.looseObject({
    key: z.looseObject({
      remoteJid: z.string(),
      // Telefone real quando remoteJid vem como "...@lid".
      remoteJidAlt: z.string().nullish(),
      fromMe: z.boolean(),
      id: z.string(),
    }),
    message: z.looseObject({
      conversation: z.string().nullish(),
      imageMessage: z.looseObject({ caption: z.string().nullish() }).nullish(),
      audioMessage: z.looseObject({}).nullish(),
      videoMessage: z.looseObject({ caption: z.string().nullish() }).nullish(),
      documentMessage: z.looseObject({ fileName: z.string().nullish() }).nullish(),
      stickerMessage: z.looseObject({}).nullish(),
      locationMessage: z.looseObject({
        degreesLatitude: z.number().nullish(),
        degreesLongitude: z.number().nullish(),
      }).nullish(),
    }).nullish(),
    messageType: z.string(),
    pushName: z.string().nullish(),
    messageTimestamp: z.number().nullish(),
  }),
});
