import { z } from "zod";

export const createInstanceSchema = z.object({
  instance_name: z.string().min(1).max(100),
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
      remoteJidAlt: z.string().optional(),
      fromMe: z.boolean(),
      id: z.string(),
    }),
    message: z.looseObject({
      conversation: z.string().optional(),
      imageMessage: z.looseObject({ caption: z.string().optional() }).optional(),
      audioMessage: z.looseObject({}).optional(),
      videoMessage: z.looseObject({ caption: z.string().optional() }).optional(),
      documentMessage: z.looseObject({ fileName: z.string().optional() }).optional(),
      stickerMessage: z.looseObject({}).optional(),
      locationMessage: z.looseObject({
        degreesLatitude: z.number().optional(),
        degreesLongitude: z.number().optional(),
      }).optional(),
    }).optional(),
    messageType: z.string(),
    pushName: z.string().optional(),
    messageTimestamp: z.number().optional(),
  }),
});
