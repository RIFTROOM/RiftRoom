import { InMemoryUserRepository } from './in-memory-user.repository.js';
import { describeUserRepositoryContract } from './user-repository.contract.js';

const repository = new InMemoryUserRepository();

describeUserRepositoryContract('in-memory', () => repository);
