import {randomUUID} from 'node:crypto';

export const create = (): string => randomUUID();
