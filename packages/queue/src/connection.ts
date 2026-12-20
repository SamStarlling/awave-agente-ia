import { setTimeout } from "node:timers/promises";
import IORedis, { type RedisOptions } from "ioredis";

let workerConnection: IORedis | null = null;
let queueConnection: IORedis | null = null;

function connect(options: RedisOptions) {
  return new IORedis(process.env.REDIS_URL || "redis://localhost:6379", options);
}

// Para os workers: espera o Redis voltar, pelo tempo que for (exigência do BullMQ).
export function getRedisConnection(): IORedis {
  return (workerConnection ??= connect({ maxRetriesPerRequest: null }));
}

// Para quem enfileira: se a conexão caiu, o comando falha na hora em vez de ficar esperando.
export function getQueueConnection(): IORedis {
  return (queueConnection ??= connect({ enableOfflineQueue: false }));
}

// Cobre o caso em que o Redis nunca chegou a conectar, quando o BullMQ espera sem limite.
export function withRedisTimeout<T>(operation: Promise<T>, ms = 5000): Promise<T> {
  const timeout = setTimeout(ms, undefined, { ref: false }).then(() => {
    throw new Error(`Redis did not respond in ${ms}ms`);
  });
  return Promise.race([operation, timeout]);
}
