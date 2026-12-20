/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument */
// Red-proof spec for BSI-BUGHUNT 2026-12-20 V6: the payslip endpoint must
// enforce userId === currentUser. On the pre-fix code any staff.payroll.view
// holder could read every colleague's slip by iterating userId.

import { ForbiddenException } from '@nestjs/common';
import { HrController } from './hr.controller';

function build() {
  const hr: any = { slip: jest.fn().mockResolvedValue({ employee: 'me' }) };
  const branchAccess = { assertAccess: jest.fn().mockResolvedValue(undefined) };
  const controller = new HrController(hr, branchAccess as never);
  const u = {
    id: 'user-1',
    restaurantId: 'r1',
    name: 'Self',
    roleId: 'role-1',
    roleName: 'STAFF',
    permissions: ['staff.payroll.view'],
  } as never;
  return { controller, hr, u };
}

describe('payslip self-check (BSI-BUGHUNT 2026-12-20 V6)', () => {
  it('allows the own slip', async () => {
    const { controller, hr, u } = build();
    await expect(controller.slip(u, 'br1', 'run1', 'user-1')).resolves.toEqual({
      employee: 'me',
    });
    expect(hr.slip).toHaveBeenCalledWith('br1', 'run1', 'user-1');
  });

  it('refuses another person’s slip with Forbidden', async () => {
    const { controller, hr, u } = build();
    await expect(
      controller.slip(u, 'br1', 'run1', 'user-2'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(hr.slip).not.toHaveBeenCalled();
  });
});
