import { Global, Module } from '@nestjs/common';
import { AdminAuthProcedures } from './admin-auth.procedures.js';
import { AdminOrdersProcedures } from './admin-orders.procedures.js';
import { AdminProcedures } from './admin.procedures.js';
import { AuthProcedures } from './auth.procedures.js';
import { ChatProcedures } from './chat.procedures.js';
import { DeliveriesProcedures } from './deliveries.procedures.js';
import { EngagementProcedures } from './engagement.procedures.js';
import { MaintenanceProcedures } from './maintenance.procedures.js';
import { MediaProcedures } from './media.procedures.js';
import { NotificationsProcedures } from './notifications.procedures.js';
import { OrdersProcedures } from './orders.procedures.js';
import { PaymentsProcedures } from './payments.procedures.js';
import { PostsProcedures } from './posts.procedures.js';
import { ProcedureRunner } from './procedure-runner.js';
import { RoomsProcedures } from './rooms.procedures.js';
import { SellersProcedures } from './sellers.procedures.js';
import { ShopsProcedures } from './shops.procedures.js';
import { SafetyProcedures } from './safety.procedures.js';
import { StoriesProcedures } from './stories.procedures.js';
import { SystemProcedures } from './system.procedures.js';
import { UsersProcedures } from './users.procedures.js';

/** Typed stored-procedure wrappers (TRD §6.5). Services call these, never SQL strings. */
@Global()
@Module({
  providers: [ProcedureRunner, SystemProcedures, AuthProcedures, UsersProcedures, MediaProcedures, PostsProcedures, EngagementProcedures, NotificationsProcedures, SafetyProcedures,
    StoriesProcedures, ChatProcedures, RoomsProcedures, SellersProcedures, ShopsProcedures, AdminAuthProcedures, AdminProcedures, MaintenanceProcedures,
    OrdersProcedures, PaymentsProcedures, DeliveriesProcedures, AdminOrdersProcedures],
  exports: [ProcedureRunner, SystemProcedures, AuthProcedures, UsersProcedures, MediaProcedures, PostsProcedures, EngagementProcedures, NotificationsProcedures, SafetyProcedures,
    StoriesProcedures, ChatProcedures, RoomsProcedures, SellersProcedures, ShopsProcedures, AdminAuthProcedures, AdminProcedures, MaintenanceProcedures,
    OrdersProcedures, PaymentsProcedures, DeliveriesProcedures, AdminOrdersProcedures],
})
export class DbProceduresModule {}
