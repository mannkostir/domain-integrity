import { expectTypeOf, it } from 'vitest';
import type { DomainConfig } from '../../src/index';

type RemovedOption = 'aggregateBaseClasses' | 'auditFields' | 'eventMethods' | 'inertDecorators' | 'inertEventMethods' | 'inertMembers' | 'reportTestFileMutations';

it('omits the 0.2 config aliases from the public type', () => {
  expectTypeOf<Extract<keyof DomainConfig, RemovedOption>>().toBeNever();
});
