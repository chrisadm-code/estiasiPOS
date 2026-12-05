import { Module } from '@nestjs/common';
import { BranchAccessService } from '../common/services/branch-access.service';
import { OrdersModule } from '../modules/orders/orders.module';
import { MonthlyLockModule } from '../modules/accounting/monthly-lock.module';
import { StandaloneController } from './standalone.controller';
import { StandaloneReservationsService } from './standalone-reservations.service';
import { StandaloneBooksService } from './standalone-books.service';
import { StandaloneService } from './standalone.service';

@Module({
  imports: [OrdersModule, MonthlyLockModule],
  controllers: [StandaloneController],
  providers: [
    StandaloneService,
    StandaloneBooksService,
    StandaloneReservationsService,
    BranchAccessService,
  ],
})
export class StandaloneModule {}
