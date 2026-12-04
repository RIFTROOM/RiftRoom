// ALLOWED (B7): an inbound adapter (job processor) may use BullMQ.
import { Worker } from 'bullmq';
export const worker = Worker;
