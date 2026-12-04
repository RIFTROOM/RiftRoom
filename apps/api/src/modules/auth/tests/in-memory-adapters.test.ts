import { describeCredentialRepositoryContract } from './credential-repository.contract.js';
import { InMemoryCredentialRepository, InMemorySessionCache, InMemorySessionRepository } from './fakes.js';
import { describeSessionCacheContract } from './session-cache.contract.js';
import { describeSessionRepositoryContract } from './session-repository.contract.js';

// The in-memory adapters the unit tests rely on behave as the port contracts say (L7).
const credentials = new InMemoryCredentialRepository();
const sessions = new InMemorySessionRepository();
const cache = new InMemorySessionCache();

describeCredentialRepositoryContract('in-memory', () => credentials);
describeSessionRepositoryContract('in-memory', () => sessions);
describeSessionCacheContract('in-memory', () => cache);
