// /api/v1/admin/payment-settings (owner, 2026-12-02; Schema §33). Super admin only. The addresses the
// gateway's callbacks may come from, Kidili's wait for the gateway's answer, and how long a PIN prompt is
// waited for. Empty or null = the server's own. A change needs a reason, is audit-logged by its
// procedure, and applies in this process at once and in every other within 30 seconds.
import { Body, Controller, Get, Injectable, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, IsIP, IsOptional, Max, Min } from 'class-validator';
import { AdminAuth, type AuthAdmin, CurrentAdmin } from '../../common/admin-auth/admin-auth.js';
import { AppConfig } from '../../config/app-config.js';
import { AdminProcedures } from '../../infrastructure/db-procedures/admin.procedures.js';
import { PaymentSettings } from '../../infrastructure/payments/payment-settings.js';
import { NoteDto } from './admin.dto.js';

export class PaymentSettingValues {
  @ApiProperty({ type: [String], description: 'Addresses the gateway’s callbacks may come from' }) callbackAllowedIps!: string[];
  @ApiProperty({ description: 'How long Kidili waits for the gateway to answer a call, in milliseconds' }) gatewayTimeoutMs!: number;
  @ApiProperty({ description: 'How long a PIN prompt is waited for, in seconds' }) pushWaitSeconds!: number;
}

export class PortalPaymentSettingValues {
  @ApiProperty({ type: [String], description: 'Empty: the server’s list' }) callbackAllowedIps!: string[];
  @ApiProperty({ type: Number, nullable: true, description: 'Null: the server’s 15 000' }) gatewayTimeoutMs!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Null: the server’s 180' }) pushWaitSeconds!: number | null;
}

export class RefusedCallbackSource {
  @ApiProperty() ip!: string;
  @ApiProperty({ description: 'The latest refusal from this address' }) at!: string;
}

export class AdminPaymentSettings {
  @ApiProperty({ enum: ['fake', 'jamii', 'off'] }) provider!: 'fake' | 'jamii' | 'off';
  @ApiProperty({ type: PaymentSettingValues, description: 'What is in force now' }) effective!: PaymentSettingValues;
  @ApiProperty({ type: PortalPaymentSettingValues, description: 'What was set here' }) portal!: PortalPaymentSettingValues;
  @ApiProperty({ type: PaymentSettingValues, description: 'The server’s own, used where nothing is set here' }) serverDefaults!: PaymentSettingValues;
  @ApiProperty({ type: String, nullable: true }) updatedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) updatedByName!: string | null;
  @ApiProperty({ type: [RefusedCallbackSource], description: 'Callbacks refused in the last week for coming from an address not allowed' })
  refusedCallbackSources!: RefusedCallbackSource[];
}

export class UpdatePaymentSettingsDto extends NoteDto {
  @ApiProperty({ type: [String], maxItems: 20, description: 'Empty: use the server’s list' })
  @IsArray() @ArrayMaxSize(20) @IsIP(undefined, { each: true }) callbackAllowedIps!: string[];

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 5000, maximum: 60000, description: 'Null: the server’s 15 000 ms' })
  @IsOptional() @IsInt() @Min(5000) @Max(60000) gatewayTimeoutMs?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 60, maximum: 600, description: 'Null: the server’s 180 s' })
  @IsOptional() @IsInt() @Min(60) @Max(600) pushWaitSeconds?: number | null;
}

@Injectable()
export class AdminPaymentSettingsService {
  constructor(
    private readonly config: AppConfig,
    private readonly procedures: AdminProcedures,
    private readonly settings: PaymentSettings,
  ) {}

  async get(): Promise<AdminPaymentSettings> {
    await this.settings.refresh();
    const row = this.settings.portal();
    return {
      provider: this.config.payments.provider,
      effective: this.settings.current(),
      portal: {
        callbackAllowedIps: row?.callback_allowed_ips ?? [],
        gatewayTimeoutMs: row?.gateway_timeout_ms ?? null,
        pushWaitSeconds: row?.push_wait_seconds ?? null,
      },
      serverDefaults: this.settings.serverDefaults(),
      updatedAt: row?.updated_at?.toISOString() ?? null,
      updatedByName: row?.updated_by_name ?? null,
      refusedCallbackSources: await this.settings.refusedSources(),
    };
  }

  async update(adminId: string, dto: UpdatePaymentSettingsDto): Promise<AdminPaymentSettings> {
    await this.procedures.updatePaymentSettings(adminId, dto.callbackAllowedIps, dto.gatewayTimeoutMs ?? null, dto.pushWaitSeconds ?? null, dto.note);
    return this.get();
  }
}

@ApiTags('admin')
@ApiBearerAuth('admin')
@Controller('admin/payment-settings')
export class AdminPaymentSettingsController {
  constructor(private readonly service: AdminPaymentSettingsService) {}

  @Get()
  @AdminAuth('SUPER_ADMIN')
  @ApiOperation({ summary: 'Super admin only: the payment settings in force, what was set here, and callbacks refused for their address' })
  @ApiResponse({ status: 200, type: AdminPaymentSettings })
  get(): Promise<AdminPaymentSettings> {
    return this.service.get();
  }

  @Put()
  @AdminAuth('SUPER_ADMIN')
  @ApiOperation({ summary: 'Super admin only: change the payment settings (reason required, audit-logged); in force within 30 seconds' })
  @ApiResponse({ status: 200, type: AdminPaymentSettings })
  update(@CurrentAdmin() a: AuthAdmin, @Body() dto: UpdatePaymentSettingsDto): Promise<AdminPaymentSettings> {
    return this.service.update(a.id, dto);
  }
}
