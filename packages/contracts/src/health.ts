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

/**
 * State of one dependency in `GET /api/health/ready`:
 * - `up` — answered its check in time;
 * - `down` — activated, but failed or did not answer in time;
 * - `inactive` — not activated in this API process (no module uses it yet).
 *
 * Only the state: never an error message, host, port or URL.
 */
export const DependencyStateSchema = z.enum(['up', 'down', 'inactive']);

export type DependencyState = z.infer<typeof DependencyStateSchema>;

/**
 * Response of `GET /api/health/ready` (HTTP 200 when `ready`, 503 when `not_ready`): whether the API can
 * serve requests that need its data stores. Ready only when every dependency is `up`.
 */
export const ReadinessResponseSchema = z
  .object({
    status: z.enum(['ready', 'not_ready']),
    service: z.literal(API_SERVICE_NAME),
    checks: z
      .object({
        postgres: DependencyStateSchema,
        redis: DependencyStateSchema,
      })
      .strict(),
  })
  .strict()
  .refine((response) => (response.status === 'ready') === Object.values(response.checks).every((state) => state === 'up'), {
    error: 'status must be ready exactly when every check is up',
  });

export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;

/** The dependencies `GET /api/health/ready` checks. */
export type ReadinessDependency = keyof ReadinessResponse['checks'];
