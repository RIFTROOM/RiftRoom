import { randomUUIDv7 } from 'node:crypto';
import { describeCredentialRepositoryContract } from './credential-repository.contract.js';
import { describeEmailTokenRepositoryContract } from './email-token-repository.contract.js';
import { InMemoryCredentialRepository, InMemoryEmailTokenRepository, InMemorySessionCache, InMemorySessionRepository } from './fakes.js';
import { describeSessionCacheContract } from './session-cache.contract.js';
import { describeSessionRepositoryContract } from './session-repository.contract.js';

// The in-memory adapters the unit tests rely on behave as the port contracts say (L7).
const credentials = new InMemoryCredentialRepository();
const sessions = new InMemorySessionRepository();
const cache = new InMemorySessionCache();
const emailTokens = new InMemoryEmailTokenRepository();
// The in-memory adapters know no accounts: any id stands for an existing one.
const anyUser = async () => randomUUIDv7();

describeCredentialRepositoryContract('in-memory', () => credentials, anyUser);
describeSessionRepositoryContract('in-memory', () => sessions, anyUser);
describeSessionCacheContract('in-memory', () => cache);
describeEmailTokenRepositoryContract('in-memory', () => emailTokens, anyUser, async (userId, ms) => emailTokens.age(userId, ms));
