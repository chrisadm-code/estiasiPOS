/**
 * Small, dependency-free lock provider. Lives in its own module so both the
 * accounting module (writes locks) and the orders module (enforces them on
 * refunds) can import it without a circular module dependency.
 *
 * License: AGPL-3.0-only (same as OrderRestro)
 */

import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { localDate } from '../../common/time';

export const MONTH = /^\d{4}-\d{2}$/;

/** First and last local calendar day (YYYY-MM-DD) of a `YYYY-MM` month. */
export function monthBounds(month: string): { from: string; to: string } {
  if (!MONTH.test(month))
    throw new BadRequestException('Month must look like 2026-11');
  const [y, m] = month.split('-').map(Number);
  return {
    from: `${month}-01`,
    to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
  };
}

@Injectable()
export class MonthlyLockService {
  constructor(private readonly prisma: PrismaService) {}

  async get(branchId: string, month: string) {
    return this.prisma.monthlyClosing.findUnique({
      where: { branchId_month: { branchId, month } },
    });
  }

  /** True when `date` (YYYY-MM-DD) falls into an already closed month. */
  async isDayLocked(branchId: string, date: string): Promise<boolean> {
    const lock = await this.get(branchId, date.slice(0, 7));
    return !!lock;
  }

  /** Thrown by refund paths that must not touch a closed month. */
  async assertDayOpen(branchId: string, date: string): Promise<void> {
    if (await this.isDayLocked(branchId, date)) {
      throw new BadRequestException(
        `That day falls into closed month ${date.slice(0, 7)} — booking is no longer allowed`,
      );
    }
  }

  /**
   * Same check for an instant: the business date is cut in the restaurant's
   * own calendar, not UTC — an Athens bill billed at 01:00 local still belongs
   * to the previous day, and the month follows that day, not the UTC date.
   */
  async assertInstantOpen(branchId: string, instant: Date): Promise<void> {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { restaurant: { select: { timezone: true } } },
    });
    const tz = branch?.restaurant?.timezone ?? 'Asia/Kolkata';
    const date = localDate(instant, tz);
    if (await this.isDayLocked(branchId, date)) {
      throw new BadRequestException(
        `That day falls into closed month ${date.slice(0, 7)} — booking is no longer allowed`,
      );
    }
  }
}
