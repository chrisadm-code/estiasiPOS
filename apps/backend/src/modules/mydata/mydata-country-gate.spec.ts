// Red-proof spec for BSI-BUGHUNT 2026-12-20 V1: myDATA is Greece-only.
// A branch outside GR must never create a fiscal record — not even a
// FAILED stub — and saveSettings must refuse to enable it.
//
// On the pre-fix code there was no country check at all: a DE/ES branch
// with settings rows signed GR receipt cases and submitted turnovers to
// the AADE queue. This spec fails red there.

import { BadRequestException } from '@nestjs/common';
import { MyDataService } from './mydata.service';

const SANDBOX_URL = 'https://pos-api-sandbox.fiskaltrust.cloud';

function config(over: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    MYDATA_ENABLED: 'true',
    MYDATA_PROVIDER_URL: SANDBOX_URL,
    MYDATA_API_KEY: 'test-api-key',
    MYDATA_VAT_NUMBER: 'EL123456789',
    JWT_SECRET: 'test-jwt-secret',
    ...over,
  };
  return {
    get: (k: string) => values[k],
    getOrThrow: (k: string) => {
      const v = values[k];
      if (v === undefined) throw new Error(`missing ${k}`);
      return v;
    },
  } as never;
}

const orderDE = {
  id: 'o1',
  orderNumber: 'ORD-1001',
  branchId: 'bDE',
  totalAmount: 100,
  table: null,
  items: [{ nameSnapshot: 'Brezel', lineTotal: 100, taxRateSnapshot: 19 }],
  payments: [{ method: 'CASH', amount: 100 }],
};

function buildWithCountry(country: string) {
  const create = jest.fn().mockResolvedValue({});
  const findFirst = jest.fn().mockResolvedValue(null);
  const tx = {
    order: { findUniqueOrThrow: jest.fn().mockResolvedValue(orderDE) },
    myDataReceipt: { create, findFirst },
  } as never;
  const prisma = {
    myDataSettings: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({}),
    },
    myDataReceipt: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(0),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    orderItem: { findMany: jest.fn().mockResolvedValue([]) },
    branch: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue({ country }),
      // saveSettings resolves the branch (and its country) via findFirst.
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'b1', restaurantId: 'r1', country }),
    },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const svc = new MyDataService(prisma as never, config(), audit as never);
  return { svc, tx, create, prisma };
}

describe('myDATA country gate (BSI-BUGHUNT 2026-12-20 V1)', () => {
  it('recordPaidOrder never writes a receipt for a non-GR branch', async () => {
    const de = buildWithCountry('DE');
    await de.svc.recordPaidOrder(de.tx, 'o1');
    expect(de.create).not.toHaveBeenCalled();
  });

  it('recordCashMovement never writes a movement for a non-GR branch', async () => {
    const de = buildWithCountry('DE');
    await de.svc.recordCashMovement(
      de.tx,
      'bDE',
      'm1',
      'IN',
      50,
      'float',
      new Date('2026-12-20T10:00:00Z'),
    );
    expect(de.create).not.toHaveBeenCalled();
  });

  it('saveSettings refuses to enable myDATA for a non-GR branch', async () => {
    const de = buildWithCountry('ES');
    await expect(
      de.svc.saveSettings('r1', 'u1', 'bES', {
        enabled: true,
        cashboxId: 'cb',
        accessToken: 'tok',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('saveSettings accepts a GR branch', async () => {
    const gr = buildWithCountry('GR');
    await expect(
      gr.svc.saveSettings('r1', 'u1', 'bGR', {
        enabled: true,
        cashboxId: 'cb',
        accessToken: 'tok',
      }),
    ).resolves.toBeDefined();
  });
});
