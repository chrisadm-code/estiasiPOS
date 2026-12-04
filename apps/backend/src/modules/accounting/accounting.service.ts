import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CashClosingDto,
  CashMovementDto,
  ExpenseDto,
} from '@nodedr-restaurant/types';
import { zonedRange } from '../../common/time';
import { BranchTimeService } from '../../common/services/branch-time.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MyDataService } from '../mydata/mydata.service';
import { expectedCash, gstSummary, round2 } from './accounting.calc';

const dayStart = (d: string) => new Date(`${d}T00:00:00.000Z`);
const dayAfter = (d: string) => new Date(dayStart(d).getTime() + 86_400_000);

@Injectable()
export class AccountingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly time: BranchTimeService,
    private readonly mydata: MyDataService,
  ) {}

  // --- Expenses ------------------------------------------------------------

  listExpenses(branchId: string, from: string, to: string) {
    return this.prisma.expense.findMany({
      where: { branchId, spentOn: { gte: dayStart(from), lte: dayStart(to) } },
      orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }

  async createExpense(branchId: string, userId: string, dto: ExpenseDto) {
    if (dto.paidFromCash) {
      const closed = await this.prisma.cashClosing.findUnique({
        where: {
          branchId_businessDate: {
            branchId,
            businessDate: dayStart(dto.spentOn),
          },
        },
      });
      if (closed)
        throw new BadRequestException(
          'That day is already closed - the cash count includes its expenses',
        );
    }
    return this.prisma.expense.create({
      data: {
        branchId,
        createdById: userId,
        spentOn: dayStart(dto.spentOn),
        category: dto.category,
        amount: dto.amount,
        note: dto.note,
        paidFromCash: dto.paidFromCash,
      },
    });
  }

  async deleteExpense(branchId: string, id: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id, branchId },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    const closed = await this.prisma.cashClosing.findUnique({
      where: {
        branchId_businessDate: { branchId, businessDate: expense.spentOn },
      },
    });
    if (closed && expense.paidFromCash)
      throw new BadRequestException(
        'That day is already closed — the cash count includes this expense',
      );
    await this.prisma.expense.delete({ where: { id } });
    return { ok: true };
  }

  // --- Cash movements (no sale) --------------------------------------------

  /** Float top-ups, cash to safe/bank, owner withdrawals — all signed by direction. */
  listMovements(branchId: string, from: string, to: string) {
    return this.prisma.cashMovement.findMany({
      where: {
        branchId,
        occurredOn: { gte: dayStart(from), lte: dayStart(to) },
      },
      orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
      take: 500,
    });
  }

  async createMovement(branchId: string, userId: string, dto: CashMovementDto) {
    const occurredOn = dayStart(dto.occurredOn);
    const closed = await this.prisma.cashClosing.findUnique({
      where: {
        branchId_businessDate: { branchId, businessDate: occurredOn },
      },
    });
    if (closed)
      throw new BadRequestException(
        'That day is already closed — its cash count no longer accepts movements',
      );
    // A movement must not run through a day whose closing exists on either
    // side silently; the day-close balance only counts movements recorded
    // before the closing, so rejects happen at record time, not audit time.
    const signed = dto.direction === 'IN' ? dto.amount : -dto.amount;
    const data = {
      branchId,
      occurredOn,
      direction: dto.direction,
      amount: dto.amount,
      reason: dto.reason,
      note: dto.note,
      createdById: userId,
      clientRequestId: dto.clientRequestId,
    };
    if (dto.clientRequestId) {
      const existing = await this.prisma.cashMovement.findUnique({
        where: { clientRequestId: dto.clientRequestId },
      });
      if (existing) return existing;
    }
    // Writing the fiscal record in the same transaction as the movement gives
    // the same guarantee as a sale: money may not move without a fiscal record.
    // The receipt itself is queued (PENDING) and sent by the myDATA cron.
    const created = await this.prisma.$transaction(async (tx) => {
      const movement = await tx.cashMovement.create({ data });
      await this.mydata.recordCashMovement(
        tx,
        branchId,
        movement.id,
        dto.direction,
        dto.amount,
        dto.reason,
        movement.createdAt,
      );
      return movement;
    });
    return created;
  }

  /** Cash-movement total (signed) for a business date — feeds the day close. */
  async movementsTotal(branchId: string, date: string): Promise<number> {
    const rows = await this.prisma.cashMovement.findMany({
      where: { branchId, occurredOn: dayStart(date) },
      select: { direction: true, amount: true },
    });
    return round2(
      rows.reduce(
        (sum, m) => sum + (m.direction === 'IN' ? Number(m.amount) : -Number(m.amount)),
        0,
      ),
    );
  }

  // --- Daily cash closing --------------------------------------------------

  /** What the till should hold for a day, before anyone counts it. */
  async closingPreview(branchId: string, date: string, openingFloat = 0) {
    const from = dayStart(date); // @db.Date column: a plain calendar date
    const range = zonedRange(date, date, await this.time.tzForBranch(branchId));
    const [sales, refunds, expenses, movementsTotal] = await Promise.all([
      this.prisma.payment.aggregate({
        where: {
          method: 'CASH',
          createdAt: range,
          order: { branchId },
        },
        _sum: { amount: true },
      }),
      this.prisma.refund.aggregate({
        where: {
          method: 'CASH',
          createdAt: range,
          order: { branchId },
        },
        _sum: { amount: true },
      }),
      this.prisma.expense.aggregate({
        where: { branchId, spentOn: from, paidFromCash: true },
        _sum: { amount: true },
      }),
      this.movementsTotal(branchId, date),
    ]);
    const cashSales = Number(sales._sum.amount ?? 0);
    const cashRefunds = Number(refunds._sum.amount ?? 0);
    const cashExpenses = Number(expenses._sum.amount ?? 0);
    const cashMovements = movementsTotal;
    return {
      businessDate: date,
      openingFloat,
      cashSales: round2(cashSales - cashRefunds),
      cashExpenses: round2(cashExpenses),
      cashMovements,
      expectedCash: round2(
        expectedCash(openingFloat, cashSales, cashRefunds, cashExpenses) +
          cashMovements,
      ),
    };
  }

  async closeDay(branchId: string, userId: string, dto: CashClosingDto) {
    const existing = await this.prisma.cashClosing.findUnique({
      where: {
        branchId_businessDate: {
          branchId,
          businessDate: dayStart(dto.businessDate),
        },
      },
    });
    if (existing) throw new BadRequestException('This day is already closed');
    const p = await this.closingPreview(
      branchId,
      dto.businessDate,
      dto.openingFloat,
    );
    return this.prisma.cashClosing.create({
      data: {
        branchId,
        businessDate: dayStart(dto.businessDate),
        openingFloat: dto.openingFloat,
        cashSales: p.cashSales,
        cashExpenses: p.cashExpenses,
        cashMovements: p.cashMovements,
        expectedCash: p.expectedCash,
        countedCash: dto.countedCash,
        variance: round2(dto.countedCash - p.expectedCash),
        note: dto.note,
        closedById: userId,
      },
    });
  }

  listClosings(branchId: string) {
    return this.prisma.cashClosing.findMany({
      where: { branchId },
      orderBy: { businessDate: 'desc' },
      take: 60,
    });
  }

  // --- Reports -------------------------------------------------------------

  /** Profit & loss for a period (cash-basis on bills paid in the period). */
  async profitAndLoss(branchId: string, from: string, to: string) {
    const f = dayStart(from); // date columns (expenses, payroll periods)
    const t = dayAfter(to);
    const range = zonedRange(from, to, await this.time.tzForBranch(branchId));
    const [orders, refunds, expenses, runs] = await Promise.all([
      this.prisma.order.aggregate({
        where: { branchId, status: 'PAID', billedAt: range },
        _sum: { totalAmount: true, tipAmount: true, taxAmount: true },
        _count: { _all: true },
      }),
      this.prisma.refund.aggregate({
        where: { createdAt: range, order: { branchId } },
        _sum: { amount: true },
      }),
      this.prisma.expense.groupBy({
        by: ['category'],
        where: { branchId, spentOn: { gte: f, lt: t } },
        _sum: { amount: true },
        orderBy: { category: 'asc' },
      }),
      this.prisma.payrollRun.findMany({
        where: {
          branchId,
          // A run disappears from the P&L the moment it is paid if only
          // FINALIZED is selected. Approved runs stay a cost after payment.
          status: { in: ['FINALIZED', 'PAID'] },
          periodEnd: { gte: f, lt: t },
        },
        include: { lines: true },
      }),
    ]);

    // Tips belong to staff, not the restaurant, so they are excluded from
    // revenue (and from payroll cost below).
    const collected =
      Number(orders._sum.totalAmount ?? 0) - Number(orders._sum.tipAmount ?? 0);
    const tax = Number(orders._sum.taxAmount ?? 0);
    const refunded = Number(refunds._sum.amount ?? 0);
    const netSales = round2(collected - tax - refunded);
    const expenseRows = expenses.map((e) => ({
      category: e.category,
      amount: round2(Number(e._sum.amount ?? 0)),
    }));
    const totalExpenses = round2(expenseRows.reduce((s, e) => s + e.amount, 0));
    const payrollCost = round2(
      runs
        .flatMap((r) => r.lines)
        .reduce(
          // netPay is the authoritative figure after approved allowances,
          // bonus, late/absence and other deductions. Tips are staff money,
          // already excluded from revenue above, so exclude them here too.
          (s, l) => s + Number(l.netPay) - Number(l.tipShare),
          0,
        ),
    );
    return {
      from,
      to,
      orders: orders._count._all,
      grossCollected: round2(collected),
      taxCollected: round2(tax),
      refunds: round2(refunded),
      netSales,
      expenses: expenseRows,
      totalExpenses,
      payrollCost,
      netProfit: round2(netSales - totalExpenses - payrollCost),
    };
  }

  async gstReport(branchId: string, from: string, to: string) {
    const range = zonedRange(from, to, await this.time.tzForBranch(branchId));
    const [orders, refunds] = await Promise.all([
      this.prisma.order.findMany({
        where: { branchId, status: 'PAID', billedAt: range },
        select: {
          id: true,
          totalAmount: true,
          subtotal: true,
          discountAmount: true,
          loyaltyDiscountAmount: true,
          items: { select: { lineTotal: true, taxRateSnapshot: true } },
        },
      }),
      this.prisma.refund.groupBy({
        by: ['orderId'],
        where: { createdAt: range, order: { branchId } },
        _sum: { amount: true },
      }),
    ]);
    const refunded = new Map(
      refunds.map((r) => [r.orderId, Number(r._sum.amount ?? 0)]),
    );
    const lines = orders.flatMap((o) => {
      const subtotal = Number(o.subtotal);
      const charged =
        subtotal - Number(o.discountAmount) - Number(o.loyaltyDiscountAmount);
      // A refund reverses the taxable sale for GST purposes just as it does
      // for P&L. Prorate every line by how much of this bill was refunded.
      const refundRatio = Math.min(
        1,
        (refunded.get(o.id) ?? 0) / Math.max(Number(o.totalAmount), 0.01),
      );
      const factor =
        (subtotal > 0 ? Math.max(0, charged) / subtotal : 1) *
        (1 - refundRatio);
      return o.items.map((i) => ({
        lineTotal: Number(i.lineTotal),
        taxRatePercent: Number(i.taxRateSnapshot),
        factor,
      }));
    });
    return { from, to, orders: orders.length, ...gstSummary(lines) };
  }

  /** Cross-branch snapshot for the whole restaurant. */
  async branchOverview(restaurantId: string, from: string, to: string) {
    const range = zonedRange(
      from,
      to,
      await this.time.tzForRestaurant(restaurantId),
    );
    const branches = await this.prisma.branch.findMany({
      where: { restaurantId, isActive: true },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return Promise.all(
      branches.map(async (b) => {
        const [sales, open, ingredients] = await Promise.all([
          this.prisma.order.aggregate({
            where: {
              branchId: b.id,
              status: 'PAID',
              billedAt: range,
            },
            _sum: { totalAmount: true },
            _count: { _all: true },
          }),
          this.prisma.order.count({
            where: { branchId: b.id, status: 'OPEN' },
          }),
          this.prisma.ingredient.findMany({
            where: { branchId: b.id },
            select: {
              currentStock: true,
              reorderLevel: true,
              costPerUnit: true,
            },
          }),
        ]);
        return {
          branchId: b.id,
          name: b.name,
          orders: sales._count._all,
          sales: round2(Number(sales._sum.totalAmount ?? 0)),
          openOrders: open,
          lowStockItems: ingredients.filter(
            (i) =>
              Number(i.reorderLevel) > 0 &&
              Number(i.currentStock) <= Number(i.reorderLevel),
          ).length,
          inventoryValue: round2(
            ingredients.reduce(
              (s, i) => s + Number(i.currentStock) * Number(i.costPerUnit),
              0,
            ),
          ),
        };
      }),
    );
  }
}
