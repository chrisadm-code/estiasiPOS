/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { BadRequestException } from '@nestjs/common';
import { WasteEntriesService } from './waste-entries.service';

// Red-proof spec for BSI-BUGHUNT 2026-12-20 V2: the PENDING->POSTED claim and
// the stock consume must live in ONE transaction. The fake $transaction tracks
// whether it is running when the claim executes; a consume failure must
// reject approve() without leaving a WasteLog or audit row.
//
// On the pre-fix code the claim ran before $transaction — `insideTx` is
// false there and this spec fails red.

function build(consumeImpl?: () => never) {
  const state = { txActive: false };
  const claimCalls: boolean[] = [];
  const wasteLogCreate = jest.fn().mockResolvedValue({});
  const tx = {
    wasteEntry: {
      updateMany: jest.fn(() => {
        claimCalls.push(state.txActive);
        return Promise.resolve({ count: 1 });
      }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        status: 'POSTED',
        ingredientId: 'i1',
        quantity: 2,
        reason: 'spoiled',
        note: null,
        deviceId: null,
        idempotencyKey: null,
      }),
    },
    wasteLog: { create: wasteLogCreate },
    $queryRaw: jest.fn().mockResolvedValue([]),
  };
  const prisma: any = {
    wasteEntry: {
      // entry pre-check (segregation of duties): entry from someone else
      findFirst: jest.fn().mockResolvedValue({
        status: 'PENDING_APPROVAL',
        createdById: 'someone-else',
      }),
      // get() at the end of approve
      findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'w1' }),
    },
    $transaction: jest.fn(async (cb: (t: unknown) => Promise<unknown>) => {
      state.txActive = true;
      try {
        return await cb(tx);
      } finally {
        state.txActive = false;
      }
    }),
  };
  const stock: any = {
    consumeStock: consumeImpl
      ? jest.fn(consumeImpl)
      : jest
          .fn()
          .mockResolvedValue([{ batchId: 'b1', quantity: 2, unitCost: 1.5 }]),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const svc = new WasteEntriesService(prisma, stock, audit as never);
  return { svc, prisma, stock, audit, tx, claimCalls, wasteLogCreate, state };
}

describe('waste approve atomicity (BSI-BUGHUNT 2026-12-20 V2)', () => {
  it('claims POSTED inside the transaction, not before it', async () => {
    const { svc, claimCalls } = build();
    await svc.approve('br1', 'approver', 'w1', 'ok');
    expect(claimCalls.length).toBeGreaterThan(0);
    expect(claimCalls.every((inside) => inside === true)).toBe(true);
  });

  it('a failed consume rejects approve and writes no audit row', async () => {
    const { svc, audit, claimCalls, wasteLogCreate } = build(() => {
      throw new BadRequestException('Insufficient stock');
    });
    await expect(
      svc.approve('br1', 'approver', 'w1', 'ok'),
    ).rejects.toBeInstanceOf(BadRequestException);
    // The claim ran inside the tx (and rolls back with it); the failed
    // consume must leave no WasteLog and no audit row.
    expect(claimCalls.every((inside) => inside === true)).toBe(true);
    expect(wasteLogCreate).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('successful approve writes WasteLog and audit', async () => {
    const { svc, audit, wasteLogCreate, stock } = build();
    await svc.approve('br1', 'approver', 'w1', 'ok');
    expect(stock.consumeStock).toHaveBeenCalledTimes(1);
    expect(wasteLogCreate).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'waste.approve' }),
    );
  });
});
