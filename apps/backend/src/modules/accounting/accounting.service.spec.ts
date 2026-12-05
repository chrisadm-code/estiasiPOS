/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-member-access -- hand-built Prisma/jest mocks */
/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call */
import { AccountingService } from './accounting.service';

// Guards the bug where report windows were cut at UTC midnight instead of
// the restaurant's local midnight.
describe('AccountingService day windows', () => {
  function setup() {
    const prisma = {
      payment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      refund: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      expense: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      cashMovement: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        findUnique: jest.fn(),
      },
    };
    const time = { tzForBranch: jest.fn().mockResolvedValue('Asia/Kolkata') };
    return {
      svc: new AccountingService(prisma as never, time as never, { } as never),
      prisma,
    };
  }

  it('cuts the cash-close window at local (IST) midnight', async () => {
    const { svc, prisma } = setup();
    await svc.closingPreview('b1', '2026-10-04');
    const range = prisma.payment.aggregate.mock.calls[0][0].where.createdAt;
    expect(range.gte.toISOString()).toBe('2026-10-03T18:30:00.000Z');
    expect(range.lt.toISOString()).toBe('2026-10-04T18:30:00.000Z');
    expect(prisma.refund.aggregate.mock.calls[0][0].where.createdAt).toEqual(
      range,
    );
  });
});

describe('AccountingService reports', () => {
  function setup() {
    const prisma = {
      order: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { totalAmount: 1000, tipAmount: 0, taxAmount: 0 },
          _count: { _all: 1 },
        }),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'o1',
            totalAmount: 100,
            subtotal: 100,
            discountAmount: 0,
            loyaltyDiscountAmount: 0,
            items: [{ lineTotal: 100, taxRateSnapshot: 18 }],
          },
        ]),
      },
      refund: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
        groupBy: jest
          .fn()
          .mockResolvedValue([{ orderId: 'o1', _sum: { amount: 50 } }]),
      },
      expense: {
        groupBy: jest.fn().mockResolvedValue([]),
        create: jest.fn(async (a: any) => a.data),
      },
      cashClosing: { findUnique: jest.fn().mockResolvedValue(null) },
      payrollRun: {
        findMany: jest.fn().mockResolvedValue([
          {
            lines: [
              {
                netPay: 100,
                tipShare: 10,
                basePay: 80,
                unpaidLeaveDeduction: 0,
              },
            ],
          },
        ]),
      },
    };
    const time = { tzForBranch: jest.fn().mockResolvedValue('Asia/Kolkata') };
    return {
      svc: new AccountingService(prisma as never, time as never, { } as never),
      prisma,
    };
  }

  it('keeps paid payroll in P&L and uses net pay net of tips', async () => {
    const { svc, prisma } = setup();
    const r = await svc.profitAndLoss('b1', '2026-10-01', '2026-10-31');
    expect(prisma.payrollRun.findMany.mock.calls[0][0].where.status).toEqual({
      in: ['FINALIZED', 'PAID'],
    });
    expect(r.payrollCost).toBe(90);
  });

  it('reduces GST taxable value and tax by refunded amounts', async () => {
    const { svc } = setup();
    const r = await svc.gstReport('b1', '2026-10-01', '2026-10-31');
    expect(r.totalTaxable).toBe(42.37);
    expect(r.totalTax).toBe(7.63);
  });

  it('refuses a cash expense on an already closed day', async () => {
    const { svc, prisma } = setup();
    prisma.cashClosing.findUnique.mockResolvedValue({ id: 'close1' });
    await expect(
      svc.createExpense('b1', 'u1', {
        spentOn: '2026-10-04',
        category: 'Other',
        amount: 500,
        note: null,
        paidFromCash: true,
      } as never),
    ).rejects.toThrow(/already closed/);
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });
});


describe('AccountingService cash movements', () => {
  function setup(closing: unknown = null) {
    const prisma = {
      payment: { aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }) },
      refund: { aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }) },
      expense: { aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }) },
      cashClosing: {
        findUnique: jest.fn().mockResolvedValue(closing),
      },
      cashMovement: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => ({
          id: 'cm1',
          createdAt: new Date('2026-12-04T10:00:00Z'),
          ...data,
        })),
      },
      $transaction: jest
        .fn()
        .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({ cashMovement: prisma.cashMovement }),
        ),
    };
    const time = { tzForBranch: jest.fn().mockResolvedValue('Asia/Kolkata') };
    const mydata = {
      recordCashMovement: jest.fn().mockResolvedValue(undefined),
      isEnabled: true,
    };
    return {
      svc: new AccountingService(
        prisma as never,
        time as never,
        mydata as never,
      ),
      prisma,
      mydata,
    };
  }

  it('books movements as a signed total in the closing preview', async () => {
    const { svc, prisma } = setup();
    prisma.cashMovement.findMany.mockResolvedValue([
      { direction: 'IN', amount: '100.00' },
      { direction: 'OUT', amount: '30.00' },
    ]);
    const p = await svc.closingPreview('b1', '2026-10-04', 50);
    expect(p.cashMovements).toBe(70); // 100 IN - 30 OUT
    // expectedCash = openingFloat (50) + cash net (0) - expenses (0) + 70
    expect(p.expectedCash).toBe(120);
  });

  it('rejects a movement on an already closed day', async () => {
    const { svc } = setup({ id: 'closed' });
    await expect(
      svc.createMovement('b1', 'u1', {
        occurredOn: '2026-10-04',
        direction: 'OUT',
        amount: 10,
        reason: 'tips',
      } as never),
    ).rejects.toThrow('already closed');
  });

  it('fiscalises the movement in the same transaction', async () => {
    const { svc, mydata } = setup(null);
    await svc.createMovement('b1', 'u1', {
      occurredOn: '2026-10-04',
      direction: 'OUT',
      amount: 25,
      reason: 'cash to safe',
    } as never);
    expect(mydata.recordCashMovement).toHaveBeenCalledWith(
      expect.anything(),
      'b1',
      'cm1',
      'OUT',
      25,
      'cash to safe',
      expect.any(Date),
    );
  });

  it('returns the existing row on a replayed clientRequestId', async () => {
    const { svc, prisma } = setup(null);
    (prisma.cashMovement.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'already',
    });
    const row = (await svc.createMovement('b1', 'u1', {
      occurredOn: '2026-10-04',
      direction: 'IN',
      amount: 5,
      reason: 'float top-up',
      clientRequestId: 'evt-12345678',
    } as never)) as { id: string };
    expect(row.id).toBe('already');
    expect(prisma.cashMovement.create).not.toHaveBeenCalled();
  });
});
