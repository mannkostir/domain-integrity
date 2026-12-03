import { describe, expect, it } from 'vitest';
import { run } from '../../src/cli/run';
import { TICKET_SOURCES, captureIo, writeProject } from '../helpers/disk';

const config = (options: string, transition: string): string => `import { defineDomain, lifecycle } from 'domain-integrity';
import { Ticket, TicketStatus } from './src/ticket';
export default defineDomain({
  ${options},
  lifecycles: [lifecycle(Ticket, { states: { status: { terminal: [TicketStatus.closed], transitions: { close: ${transition} } } } })],
});
`;

const OLD_CONFIG = config("eventMethods: ['addEvent']", '[TicketStatus.open]');
const NEW_CONFIG = config("events: { raiseMethods: ['addEvent'] }", '{ from: [TicketStatus.open] }');

const EVENT_METHODS_REMOVED = 'domain.config.ts:4 "eventMethods" was removed; use "events.raiseMethods".';

const runIn = async (files: Readonly<Record<string, string>>, args: readonly string[]) => {
  const { io, stdout, stderr } = captureIo(writeProject(files));
  const code = await run([...args], io);
  return { code, stdout: stdout(), stderr: stderr() };
};

describe('a config that uses old option names', () => {
  it.each([
    ['aggregateBaseClasses', '[]', 'aggregates.baseClasses'],
    ['auditFields', '[]', 'aggregates.auditFields'],
    ['eventMethods', '[]', 'events.raiseMethods'],
    ['inertDecorators', '[]', 'inert.decorators'],
    ['inertEventMethods', '[]', 'inert.raiseMethods'],
    ['inertMembers', '[]', 'inert.members'],
    ['reportTestFileMutations', 'true', "rules['outside-mutation'].testFiles"],
  ])('rejects %s and points to its replacement', async (name, value, replacement) => {
    const source = config(`'${name}': ${value}`, '{ from: [TicketStatus.open] }');
    const { code, stderr } = await runIn({ ...TICKET_SOURCES, 'domain.config.ts': source }, ['check']);

    expect({ code, migration: stderr.includes(`"${name}" was removed; use "${replacement}"`) }).toEqual({ code: 2, migration: true });
  });

  it('rejects a bare transitions array with migration guidance', async () => {
    const source = config("events: { raiseMethods: ['addEvent'] }", '[TicketStatus.open]');
    const { code, stderr } = await runIn({ ...TICKET_SOURCES, 'domain.config.ts': source }, ['check']);

    expect({ code, migration: stderr.includes('use "transitions.close: { from: [...] }"') }).toEqual({ code: 2, migration: true });
  });

  it('names the replacement for a computed literal legacy key', async () => {
    const source = config("['eventMethods']: ['addEvent']", '{ from: [TicketStatus.open] }');
    const { code, stderr } = await runIn({ ...TICKET_SOURCES, 'domain.config.ts': source }, ['check']);

    expect({ code, migration: stderr.includes(EVENT_METHODS_REMOVED) }).toEqual({ code: 2, migration: true });
  });

  it('accepts the migrated config and still reports the finding', async () => {
    const { code, stderr } = await runIn({ ...TICKET_SOURCES, 'domain.config.ts': NEW_CONFIG }, ['check']);

    expect({ code, stderr }).toEqual({ code: 1, stderr: '' });
  });

  it.each([['show'], ['context'], ['init', '--yes'], ['init', '--yes', '--base-class', 'Model']])('rejects legacy options via %s', async (...args) => {
    const { code, stderr } = await runIn({ ...TICKET_SOURCES, 'domain.config.ts': OLD_CONFIG }, args);

    expect({ code, migration: stderr.includes(EVENT_METHODS_REMOVED) }).toEqual({ code: 2, migration: true });
  });
});
