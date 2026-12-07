import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { Role } from '../../generated/prisma/index.js';
import type { AuthenticatedUser } from '../../common/interfaces/jwt-payload.interface.js';
import type { WeeklyReportAccessRepository } from '../repositories/weekly-report-access.repository.js';
import { WeeklyReportAccessService } from '../services/weekly-report-access.service.js';

function setup(enabledIds: number[]) {
  const repository = {
    findEnabledPosConfigIds: vi.fn(async () => enabledIds),
    isEnabled: vi.fn(async (posConfigId: number) => enabledIds.includes(posConfigId)),
    upsertMany: vi.fn(async () => undefined),
  };
  return { service: new WeeklyReportAccessService(repository as unknown as WeeklyReportAccessRepository), repository };
}

const user = (role: Role, posConfigId: number | null = 1) => ({ id: 'u1', role, posConfigId }) as AuthenticatedUser;

describe('WeeklyReportAccessService', () => {
  it('el Vendedor solo lo ve si su tienda está habilitada', async () => {
    const { service } = setup([1]);
    expect(await service.isVisibleFor(user(Role.VENDEDOR, 1))).toBe(true);
    expect(await service.isVisibleFor(user(Role.VENDEDOR, 2))).toBe(false);
    expect(await service.isVisibleFor(user(Role.VENDEDOR, null))).toBe(false);
    await expect(service.assertVisibleFor(user(Role.VENDEDOR, 2))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('Admin y Finanzas no dependen de la habilitación', async () => {
    const { service, repository } = setup([]);
    expect(await service.isVisibleFor(user(Role.SUPER_ADMIN, null))).toBe(true);
    expect(await service.isVisibleFor(user(Role.FINANZAS, null))).toBe(true);
    expect(repository.isEnabled).not.toHaveBeenCalled();
  });

  it('cambia varias tiendas de una vez, sin repetir', async () => {
    const { service, repository } = setup([1, 2]);
    const result = await service.setEnabled([1, 2, 2], true, 'admin@xoco.com');
    expect(repository.upsertMany).toHaveBeenCalledWith([1, 2], true, 'admin@xoco.com');
    expect(result).toEqual({ enabledPosConfigIds: [1, 2] });
  });
});
