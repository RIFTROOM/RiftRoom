/*
 * Limits of the realtime endpoint (Stage 7.1, SECURITY §5 and "DoS через WS"). One place, so tests can shorten the
 * timers through REALTIME_OPTIONS and nothing else differs.
 */
export interface RealtimeLimits {
  /** Most open sockets one account may hold at once, over all API instances. */
  readonly maxConnectionsPerUser: number;
  /** A socket's entry in the connection registry lives this long without a heartbeat (instance crash → it expires). */
  readonly connectionLeaseMs: number;
  /** How often each instance renews the leases of its own sockets. */
  readonly connectionHeartbeatMs: number;
  /** Commands one socket may send in a burst… */
  readonly commandBurst: number;
  /** …and per second, sustained. */
  readonly commandsPerSecond: number;
  /**
   * How often every open socket's session is validated again. Revocation disconnects sockets at once (Stage 7.5); this
   * is the backstop for a session that ended without a revocation (expiry) or a missed disconnect broadcast.
   */
  readonly sessionRecheckMs: number;
  /** How often the offset of this instance's clock to Redis TIME is measured again (Stage 7.3). */
  readonly clockCalibrationMs: number;
}

export const DEFAULT_REALTIME_LIMITS: RealtimeLimits = Object.freeze({
  maxConnectionsPerUser: 16,
  connectionLeaseMs: 90_000,
  connectionHeartbeatMs: 30_000,
  commandBurst: 20,
  commandsPerSecond: 10,
  sessionRecheckMs: 5 * 60_000,
  clockCalibrationMs: 60_000,
});

/** Options of RealtimeModule.forRoot that are not secrets and not limits. */
export interface RealtimeOptions {
  /** Exact origins a browser may open the socket from (RIFTROOM_ALLOWED_ORIGINS). Empty: none. */
  readonly allowedOrigins: readonly string[];
  readonly limits: RealtimeLimits;
}

/** Nest injection token of RealtimeOptions. */
export const REALTIME_OPTIONS = Symbol('RealtimeOptions');
