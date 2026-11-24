import { z } from 'zod';

/** Service identifier reported by the RIFTROOM API health endpoint. */
export const API_SERVICE_NAME = 'riftroom-api';

/** Response of `GET /api/health`: the API process is up and serving requests. */
export const HealthResponseSchema = z
  .object({
    status: z.literal('ok'),
    service: z.literal(API_SERVICE_NAME),
  })
  .strict();

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
