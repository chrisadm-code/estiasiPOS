/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
// Red-proof spec for BSI-BUGHUNT 2026-12-20 V5: merging orders must not
// bypass the online-order acceptance gate, and the merge must leave an
// audit row. On the pre-fix code a WAITER could merge an un-accepted
// ONLINE order into a staff order with no audit trail at all.

import { BadRequestException } from '@nestjs/common';
import { OrdersService } from './orders.service';

// -- hand-built Prisma fakes; every method the merge path touches --
function build(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
) {
  const findFirstCalls: Record<string, unknown>[] = [];
  const prisma: any = {
    order: {
      findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) => {
        findFirstCalls.push(where);
        if (where.id === 'oTarget') return target;
        if (where.id === 'oSource') return source;
        return updated;
      }),
    },
    $transaction: jest.fn(async (cb: (t: unknown) => Promise<unknown>) =>
      cb(tx),
    ),
  };
  const updated = { ...target, id: 'oTarget', items: [] };
  const tx = {
    order: {
      // CAS-style still-open claim
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue(updated),
    },
    orderItem: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([
        {
          quantity: 2,
          lineTotal: 100,
          taxRateSnapshot: 13,
        },
      ]),
    },
    kot: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
    table: { update: jest.fn().mockResolvedValue({}) },
  };
  const realtime: any = { emitToBranch: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const svc = new OrdersService(
    prisma,
    realtime,
    { assertOpenMonthOrThrow: jest.fn() } as never,
    {} as never,
    {} as never,
    audit as never,
    {} as never,
    {} as never,
    {} as never,
    { recordPaidOrder: jest.fn(), recordRefund: jest.fn() } as never,
    { recordPaidOrder: jest.fn(), recordRefund: jest.fn() } as never,
    {} as never,
  );
  return { svc, audit, prisma, realtime, tx, findFirstCalls };
}

const openOrder = (over: Record<string, unknown> = {}) => ({
  id: 'oSource',
  orderNumber: 'ORD-2',
  status: 'OPEN',
  channel: 'STAFF',
  acceptance: 'NOT_REQUIRED',
  tableId: null,
  payments: [],
  ...over,
});

describe('mergeOrders acceptance gate + audit (BSI-BUGHUNT 2026-12-20 V5)', () => {
  it('refuses to merge an un-accepted ONLINE order', async () => {
    const { svc, audit } = build(
      openOrder({ id: 'oTarget', orderNumber: 'ORD-1' }),
      openOrder({ channel: 'ONLINE', acceptance: 'PENDING' }),
    );
    await expect(
      svc.mergeOrders('br1', 'oTarget', 'oSource', 'u1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('merges an ACCEPTED online order and writes an audit row', async () => {
    const { svc, audit } = build(
      openOrder({ id: 'oTarget', orderNumber: 'ORD-1' }),
      openOrder({ channel: 'ONLINE', acceptance: 'ACCEPTED' }),
    );
    await expect(
      svc.mergeOrders('br1', 'oTarget', 'oSource', 'u1'),
    ).resolves.toBeDefined();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'order.merged',
        entityId: 'oTarget',
        metadata: expect.objectContaining({ sourceOrderId: 'oSource' }),
      }),
    );
  });

  it('still merges two plain staff orders (no regression)', async () => {
    const { svc, audit } = build(
      openOrder({ id: 'oTarget', orderNumber: 'ORD-1' }),
      openOrder(),
    );
    await expect(
      svc.mergeOrders('br1', 'oTarget', 'oSource', 'u1'),
    ).resolves.toBeDefined();
    expect(audit.record).toHaveBeenCalledTimes(1);
  });
});
