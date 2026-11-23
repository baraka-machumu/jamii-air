// Request / response shapes for delivery agents and deliveries (design §9; BR-SH-17…19; Kidili K6f).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength,
  ValidateNested,
} from 'class-validator';
import { DELIVERY_STATUSES, OrderAddress, OrderPerson, ORDER_STATUSES } from '../orders/orders.dto.js';

const S = { nullable: true, type: String } as const;
const N = { nullable: true, type: Number } as const;
const AGENT_STATUSES = ['INVITED', 'ACTIVE', 'DECLINED', 'REMOVED'] as const;

export class InviteAgentDto {
  @ApiProperty({ description: 'The person’s Kidili username' }) @IsString() @MinLength(1) @MaxLength(40) username!: string;
}

export class ShopAgent {
  @ApiProperty() userId!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty({ enum: AGENT_STATUSES }) status!: string;
  @ApiProperty() invitedAt!: string;
  @ApiProperty(S) answeredAt!: string | null;
  @ApiProperty() openDeliveries!: number;
}

export class ShopAgents {
  @ApiProperty({ type: [ShopAgent] }) items!: ShopAgent[];
}

export class InvitedAgent {
  @ApiProperty() userId!: string;
  @ApiProperty({ enum: AGENT_STATUSES }) status!: string;
}

export class AgentShop {
  @ApiProperty() sellerId!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty({ enum: AGENT_STATUSES, description: 'INVITED: accept or decline' }) status!: string;
  @ApiProperty() invitedAt!: string;
  @ApiProperty(S) answeredAt!: string | null;
}

export class AgentShops {
  @ApiProperty({ type: [AgentShop] }) items!: AgentShop[];
}

export class AgentInviteAnswer {
  @ApiProperty() sellerId!: string;
  @ApiProperty({ enum: AGENT_STATUSES }) status!: string;
}

export class RemovedAgent {
  @ApiProperty({ description: 'Deliveries that came back to the shop' }) returned!: number;
}

export class AssignDto {
  @ApiPropertyOptional({ description: 'One of the shop’s active agents' }) @IsOptional() @IsUUID() agentId?: string;
  @ApiPropertyOptional({ description: 'The seller delivers it themselves' }) @IsOptional() @IsBoolean() self?: boolean;
}

export class DeliveriesQuery {
  @ApiPropertyOptional({ description: 'Include finished deliveries (default: open ones only)' })
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() all?: boolean;
}

export class DeliveryShop {
  @ApiProperty() sellerId!: string;
  @ApiProperty() shopName!: string;
}

export class MyDelivery {
  @ApiProperty() orderId!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ enum: DELIVERY_STATUSES }) deliveryStatus!: string;
  @ApiProperty({ enum: ORDER_STATUSES }) orderStatus!: string;
  @ApiProperty({ type: DeliveryShop, nullable: true }) shop!: DeliveryShop | null;
  @ApiProperty({ type: OrderPerson, nullable: true }) buyer!: OrderPerson | null;
  @ApiProperty({ ...S, description: 'While the delivery is open (SP-08)' }) phone!: string | null;
  @ApiProperty({ type: OrderAddress, nullable: true }) address!: OrderAddress | null;
  @ApiProperty() itemCount!: number;
  @ApiProperty(S) assignedAt!: string | null;
  @ApiProperty() updatedAt!: string;
}

export class MyDeliveries {
  @ApiProperty({ type: [MyDelivery] }) items!: MyDelivery[];
}

export class LocationPointDto {
  @ApiProperty({ example: '2026-11-20T14:32:05Z' }) @IsISO8601({ strict: true }) at!: string;
  @ApiProperty() @IsNumber() @Min(-90) @Max(90) lat!: number;
  @ApiProperty() @IsNumber() @Min(-180) @Max(180) lng!: number;
  @ApiProperty({ description: 'Metres; points less accurate than 200 m are dropped' }) @IsNumber() @Min(0) @Max(100000) accuracyM!: number;
}

export class LocationsDto {
  @ApiProperty({ type: [LocationPointDto], minItems: 1, maxItems: 20 })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => LocationPointDto) points!: LocationPointDto[];
}

export class LocationsKept {
  @ApiProperty({ description: 'Points kept; older than 2 minutes, in the future or inaccurate ones are dropped' }) kept!: number;
}

export class DeliveryLocation {
  @ApiProperty() orderId!: string;
  @ApiProperty({ enum: DELIVERY_STATUSES }) deliveryStatus!: string;
  @ApiProperty({ ...N, description: 'Null unless on the way' }) lat!: number | null;
  @ApiProperty(N) lng!: number | null;
  @ApiProperty(N) accuracyM!: number | null;
  @ApiProperty({ ...S, description: '"seen 20 s ago"' }) at!: string | null;
  @ApiProperty({ ...N, description: 'From the buyer’s delivery pin, when they set one: "about 1.2 km away"' }) distanceM!: number | null;
}

export class HandoverDto {
  @ApiProperty({ example: '4821' }) @IsString() @Matches(/^\d{4}$/) code!: string;
}

export class HandoverResult {
  @ApiProperty({ enum: ['DELIVERED', 'WRONG_CODE', 'LOCKED'] }) result!: string;
  @ApiProperty({ ...N, description: 'After a wrong code' }) triesLeft!: number | null;
}

export class FailedDto {
  @ApiProperty({ minLength: 3, maxLength: 300, example: 'The buyer did not answer the phone' })
  @IsString() @MinLength(3) @MaxLength(300) reason!: string;
}
