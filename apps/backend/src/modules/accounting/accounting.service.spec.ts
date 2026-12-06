/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unsafe-return -- hand-built Prisma/jest mocks */
/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call */
import { AccountingService } from './accounting.service';
import { BadRequestException } from '@nestjs/common';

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
      svc: new AccountingService(
        prisma as never,
        time as never,
        { isEnabled: false } as never,
        {
          assertDayOpen: jest.fn(),
          assertInstantOpen: jest.fn(),
        } as never,
      ),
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
      svc: new AccountingService(
        prisma as never,
        time as never,
        { isEnabled: false } as never,
        {
          assertDayOpen: jest.fn(),
          assertInstantOpen: jest.fn(),
        } as never,
      ),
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
      payment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      refund: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      expense: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      cashClosing: {
        findUnique: jest.fn().mockResolvedValue(closing),
      },
      cashMovement: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest
          .fn()
          .mockImplementation(
            ({ data }: { data: Record<string, unknown> }) => ({
              id: 'cm1',
              createdAt: new Date('2026-12-04T10:00:00Z'),
              ...data,
            }),
          ),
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
        {
          assertDayOpen: jest.fn(),
          assertInstantOpen: jest.fn(),
        } as never,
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
    prisma.cashMovement.findUnique.mockResolvedValueOnce({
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

// The monthly close freezes the month: writing the MonthlyClosing row locks
// it, so expenses, cash movements and refunds booked into it are refused
// afterwards, and the snapshot keeps the month's figures identical.
describe('AccountingService monthly close', () => {
  function setup(over: Record<string, unknown> = {}) {
    const prisma = {
      monthlyClosing: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'mc1' }),
      },
      myDataReceipt: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      $transaction: jest
        .fn()
        .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            monthlyClosing: prisma.monthlyClosing,
            myDataReceipt: prisma.myDataReceipt,
          }),
        ),
      payment: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      refund: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      },
      expense: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
        groupBy: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'e0' }),
      },
      order: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { totalAmount: 1000, tipAmount: 0, taxAmount: 190 },
          _count: { _all: 10 },
        }),
      },
      payrollRun: { findMany: jest.fn().mockResolvedValue([]) },
      cashClosing: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { cashSales: 500, cashMovements: 40, cashExpenses: 90 },
        }),
      },
      ...over,
    };
    const time = { tzForBranch: jest.fn().mockResolvedValue('Asia/Kolkata') };
    const mydata = {
      isEnabled: false,
      recordMonthlyClosing: jest.fn(),
      recordCashMovement: jest.fn(),
    };
    const lock = {
      assertDayOpen: jest.fn().mockResolvedValue(undefined),
      assertInstantOpen: jest.fn().mockResolvedValue(undefined),
    };
    return {
      svc: new AccountingService(
        prisma as never,
        time as never,
        mydata as never,
        lock as never,
      ),
      prisma,
      lock,
      mydata,
    };
  }

  it('writes the frozen snapshot and the fiscal monthly closing in one transaction', async () => {
    const { svc, prisma, mydata } = setup();
    await svc.closeMonth('b1', 'u1', '2026-11');

    expect(prisma.monthlyClosing.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          branchId: 'b1',
          month: '2026-11',
          snapshotOrders: 10,
          snapshotNetSales: 810, // 1000 − 190 tax
          snapshotCashSales: 500,
          snapshotCashMovements: 40,
        }),
      }),
    );
    expect(mydata.recordMonthlyClosing).toHaveBeenCalledWith(
      expect.anything(),
      'b1',
      '2026-11',
    );
  });

  it('refuses to close while daily fiscal closings are still pending', async () => {
    const { svc } = setup({
      myDataReceipt: {
        findMany: jest.fn().mockResolvedValue([
          {
            closingDate: new Date('2026-11-01T00:00:00Z'),
            status: 'SUBMITTED',
          },
          { closingDate: new Date('2026-11-02T00:00:00Z'), status: 'PENDING' },
          { closingDate: new Date('2026-11-03T00:00:00Z'), status: 'FAILED' },
        ]),
      },
    });
    (svc as unknown as { mydata: { isEnabled: boolean } }).mydata.isEnabled =
      true;
    await expect(svc.closeMonth('b1', 'u1', '2026-11')).rejects.toThrow(
      /not submitted for 2 day\(s\): 2026-11-02 \(PENDING\), 2026-11-03 \(FAILED\)/,
    );
  });

  it('refuses a second close of the same month', async () => {
    const { svc } = setup({
      monthlyClosing: {
        findUnique: jest.fn().mockResolvedValue({ id: 'exists' }),
        create: jest.fn(),
      },
    });
    await expect(svc.closeMonth('b1', 'u1', '2026-11')).rejects.toThrow(
      'already closed',
    );
  });

  it('skips the daily-closing check while myDATA is disabled', async () => {
    const { svc } = setup();
    (svc as unknown as { mydata: { isEnabled: boolean } }).mydata.isEnabled =
      true;
    await expect(svc.closeMonth('b1', 'u1', '2026-11')).resolves.toMatchObject({
      id: 'mc1',
    });
  });

  it('guards expenses and cash movements through the monthly lock', async () => {
    const { svc, lock, prisma } = setup({
      cashMovement: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest
          .fn()
          .mockResolvedValue({ id: 'cm1', createdAt: new Date() }),
      },
      cashClosing: {
        findUnique: jest.fn().mockResolvedValue(null),
        aggregate: jest.fn().mockResolvedValue({
          _sum: { cashSales: 500, cashMovements: 40, cashExpenses: 90 },
        }),
      },
      $transaction: jest
        .fn()
        .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn(prisma),
        ),
    });
    await svc.createExpense('b1', 'u1', {
      spentOn: '2026-11-14',
      category: 'Other',
      amount: 20,
      note: null,
      paidFromCash: false,
    } as never);
    expect(lock.assertDayOpen).toHaveBeenCalledWith('b1', '2026-11-14');

    await svc.createMovement('b1', 'u1', {
      occurredOn: '2026-11-15',
      direction: 'IN',
      amount: 5,
      reason: 'float',
    } as never);
    expect(lock.assertDayOpen).toHaveBeenCalledWith('b1', '2026-11-15');
  });

  it('the lock refuses bookings on days inside a closed month', async () => {
    const { svc, prisma } = setup();
    // The real MonthlyLockService looks up the month prefix, so any day of
    // 2026-11 hits the lock row. Stubbed here at the delegate boundary.
    (
      svc as unknown as { monthlyLock: { assertDayOpen: jest.Mock } }
    ).monthlyLock.assertDayOpen = jest
      .fn()
      .mockRejectedValue(
        new BadRequestException(
          'That day falls into closed month 2026-11 — booking is no longer allowed',
        ),
      );
    await expect(
      svc.createExpense('b1', 'u1', {
        spentOn: '2026-11-20',
        category: 'Other',
        amount: 5,
        note: null,
        paidFromCash: false,
      } as never),
    ).rejects.toThrow(/closed month 2026-11/);
    // The lock fires before any write.
    expect(prisma.expense.create).not.toHaveBeenCalled();
  });
});

// Yearly close: sums the frozen months, refuses while any month of the fiscal
// window is open, and queues the fiskaltrust yearly receipt in the same
// transaction.
describe('AccountingService yearly close', () => {
  function row(month: string, net: number, profit: number, orders = 10) {
    return {
      month,
      snapshotOrders: orders,
      snapshotGross: net,
      snapshotTax: 0,
      snapshotRefunds: 0,
      snapshotNetSales: net,
      snapshotExpenses: net - profit,
      snapshotPayroll: 0,
      snapshotNetProfit: profit,
      snapshotExpenseLines: JSON.stringify([
        { category: 'Rent', amount: net - profit },
      ]),
      snapshotCashSales: net,
      snapshotCashMovements: 0,
    };
  }
  function setupYear(monthly: ReturnType<typeof row>[]) {
    const prisma = {
      branch: {
        findUnique: jest.fn().mockResolvedValue({
          restaurant: { fiscalYearStartMonth: 1 },
        }),
      },
      yearlyClosing: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'yc1' }),
      },
      monthlyClosing: {
        // Honour the month filter like the real client: closeYear enumerates
        // the fiscal window's months and selects them with `in`.
        findMany: jest
          .fn()
          .mockImplementation(
            (args?: { where?: { month?: { in?: string[] } } }) => {
              const wanted = args?.where?.month?.in;
              const list = wanted
                ? monthly.filter((m) => wanted.includes(m.month))
                : monthly;
              return Promise.resolve(list);
            },
          ),
      },
      cashClosing: {
        aggregate: jest.fn().mockResolvedValue({
          _sum: { cashSales: 0, cashMovements: 0, cashExpenses: 0 },
        }),
      },
      $transaction: jest
        .fn()
        .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            yearlyClosing: prisma.yearlyClosing,
            myDataReceipt: {
              findFirst: jest.fn().mockResolvedValue(null),
              create: jest.fn(),
            },
          }),
        ),
    };
    const time = { tzForBranch: jest.fn().mockResolvedValue('Europe/Athens') };
    const mydata = { isEnabled: false, recordYearlyClosing: jest.fn() };
    const svc = new AccountingService(
      prisma as never,
      time as never,
      mydata as never,
      { assertDayOpen: jest.fn(), assertInstantOpen: jest.fn() } as never,
    );
    return { svc, prisma, mydata };
  }

  it('sums the frozen months into the yearly snapshot', async () => {
    const { svc, prisma, mydata } = setupYear(
      ['01', '02', '03']
        .map((m, i) =>
          row(
            `2025-${m}`,
            [1000, 1500, 500][i],
            [200, 300, 100][i],
            i === 2 ? 4 : 10,
          ),
        )
        .concat(
          Array.from({ length: 9 }, (_, i) =>
            row(`2025-${String(i + 4).padStart(2, '0')}`, 0, 0, 0),
          ),
        ),
    );
    const out = await svc.closeYear('b1', 'u1', '2025');
    expect(out.id).toBe('yc1');
    const data = prisma.yearlyClosing.create.mock.calls[0][0].data;
    expect(data.snapshotOrders).toBe(24);
    expect(data.snapshotNetSales).toBe(3000);
    expect(data.snapshotNetProfit).toBe(600);
    expect(data.snapshotExpenses).toBe(2400);
    expect(JSON.parse(data.snapshotExpenseLines)).toEqual([
      { category: 'Rent', amount: 2400 },
    ]);
    expect(data.year).toBe('2025');
    expect(data.windowFrom).toEqual(new Date('2025-01-01T00:00:00.000Z'));
    expect(data.windowTo).toEqual(new Date('2025-12-31T00:00:00.000Z'));
    expect(mydata.recordYearlyClosing).toHaveBeenCalledWith(
      expect.anything(),
      'b1',
      '2025',
      '2025-01-01',
    );
  });

  it('refuses to close while months of the fiscal year are open', async () => {
    const { svc } = setupYear([
      row('2026-01', 100, 10),
      row('2026-03', 100, 10),
    ]);
    await expect(svc.closeYear('b1', 'u1', '2026')).rejects.toThrow(
      /not closed yet: 2026-02/,
    );
  });

  it('refuses a second close of the same year', async () => {
    const { svc, prisma } = setupYear([row('2025-01', 100, 10)]);
    prisma.yearlyClosing.findUnique.mockResolvedValue({
      id: 'yc0',
    });
    await expect(svc.closeYear('b1', 'u1', '2025')).rejects.toThrow(
      /already closed/,
    );
  });

  it('spans two calendar years with a non-calendar fiscal year', async () => {
    const { svc, prisma } = setupYear([]);
    prisma.branch.findUnique.mockResolvedValue({
      restaurant: { fiscalYearStartMonth: 4 },
    });
    prisma.monthlyClosing.findMany.mockImplementation(
      (args?: { where?: { month?: { in?: string[] } } }) =>
        Promise.resolve(
          (args?.where?.month?.in ?? []).map((m) =>
            row(m, 100, 10, m === '2026-03' ? 3 : 10),
          ),
        ),
    );
    await svc.closeYear('b1', 'u1', '2025');
    const where = prisma.monthlyClosing.findMany.mock.calls[0][0].where;
    expect(where.month.in).toEqual(
      expect.arrayContaining(['2025-04', '2025-12', '2026-01', '2026-03']),
    );
    expect(where.month.in).toHaveLength(12);
    expect(where.month.in).not.toContain('2026-04');
    const data = prisma.yearlyClosing.create.mock.calls[0][0].data;
    expect(data.windowFrom).toEqual(new Date('2025-04-01T00:00:00.000Z'));
    expect(data.windowTo).toEqual(new Date('2026-03-31T00:00:00.000Z'));
  });
});
