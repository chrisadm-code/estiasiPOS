import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { MonthlyLockService } from './monthly-lock.service';

@Module({
  imports: [PrismaModule],
  providers: [MonthlyLockService],
  exports: [MonthlyLockService],
})
export class MonthlyLockModule {}
