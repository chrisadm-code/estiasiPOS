/* eslint-disable @typescript-eslint/no-unsafe-return */
// Greek VAT guard on menu items and modifier options.
//
// A wrong rate used to be saved silently and only failed at the first myDATA
// submit, long after checkout — the cashier saw a rejected receipt instead of
// a menu problem. These tests pin the save-time rejection and, just as
// important, that a non-Greek branch still accepts its own rates.
import { BadRequestException } from '@nestjs/common';
import { MenuService } from './menu.service';

function setup(
  branch: {
    country?: string;
    myDataSettings?: { enabled: boolean } | null;
  } | null,
) {
  const prisma = {
    branch: { findUnique: jest.fn().mockResolvedValue(branch) },
    menuItem: {
      create: jest
        .fn()
        .mockImplementation(({ data }) => ({ id: 'm1', ...data })),
      update: jest
        .fn()
        .mockImplementation(({ data }) => ({ id: 'm1', ...data })),
      findFirst: jest
        .fn()
        .mockResolvedValue({ id: 'm1', branchId: 'b1', price: 5 }),
    },
    menuCategory: { findFirst: jest.fn().mockResolvedValue({ id: 'c1' }) },
    modifierGroup: {
      findFirst: jest.fn().mockResolvedValue({ id: 'g1' }),
      create: jest.fn().mockResolvedValue({ id: 'g1' }),
      update: jest.fn().mockResolvedValue({ id: 'g1' }),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ id: 'g1', minSelect: 0, maxSelect: 1 }),
    },
    modifier: { findMany: jest.fn().mockResolvedValue([]) },
    menuItemModifierGroup: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    orderItemModifier: { count: jest.fn().mockResolvedValue(0) },
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
    fn(prisma),
  );
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  return {
    svc: new MenuService(prisma as never, audit as never),
    prisma,
    audit,
  };
}

// A complete MenuItemDto: the service takes the validated DTO, so a partial
// literal would only pass with a type assertion that hides real drift.
const item = (taxRatePercent: number) => ({
  categoryId: 'c1',
  name: 'Souvlaki',
  price: 8,
  taxRatePercent,
  isVeg: true,
  isVegan: false,
  isJain: false,
  isHalal: false,
  isGlutenFree: false,
  spiceLevel: 'NONE' as const,
  allergens: [],
  isActive: true,
  modifierGroupIds: [],
});

describe('menu VAT rate guard (Greece)', () => {
  it('rejects a rate that does not exist in Greece on a GR branch', async () => {
    const { svc, prisma } = setup({ country: 'GR', myDataSettings: null });
    await expect(svc.createItem('b1', item(5))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.menuItem.create).not.toHaveBeenCalled();
  });

  it('names the rejected rate and the valid rates in the error', async () => {
    const { svc } = setup({ country: 'GR', myDataSettings: null });
    await expect(svc.createItem('b1', item(19))).rejects.toThrow(
      /19%.*0, 4, 6, 9, 13, 17, 24/s,
    );
  });

  it('accepts every Greek rate', async () => {
    for (const rate of [0, 4, 6, 9, 13, 17, 24]) {
      const { svc } = setup({ country: 'GR', myDataSettings: null });
      await expect(svc.createItem('b1', item(rate))).resolves.toBeDefined();
    }
  });

  it('treats an enabled myDATA connection as Greek even if country is wrong', async () => {
    const { svc } = setup({
      country: 'IN',
      myDataSettings: { enabled: true },
    });
    await expect(svc.createItem('b1', item(5))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('leaves a non-Greek branch alone', async () => {
    const { svc } = setup({
      country: 'IN',
      myDataSettings: { enabled: false },
    });
    await expect(svc.createItem('b1', item(5))).resolves.toBeDefined();
  });

  it('rejects a bad rate on update too', async () => {
    const { svc } = setup({ country: 'GR', myDataSettings: null });
    await expect(
      svc.updateItem('b1', 'm1', 'u1', { taxRatePercent: 5 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not re-check when the update carries no rate', async () => {
    const { svc, prisma } = setup({ country: 'GR', myDataSettings: null });
    await expect(
      svc.updateItem('b1', 'm1', 'u1', { name: 'Renamed' }),
    ).resolves.toBeDefined();
    expect(prisma.branch.findUnique).not.toHaveBeenCalled();
  });

  it('rejects an invalid rate on a modifier option', async () => {
    const { svc } = setup({ country: 'GR', myDataSettings: null });
    await expect(
      svc.createModifierGroup('b1', {
        name: 'Extras',
        minSelect: 0,
        maxSelect: 2,
        isRequired: false,
        modifiers: [
          {
            name: 'Extra cheese',
            priceAdjustment: 1,
            taxRatePercent: 5,
            isDefault: false,
            sortOrder: 0,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
