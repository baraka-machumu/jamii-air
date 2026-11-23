// Delivery agents and deliveries (design §8.3, §9; BR-SH-17…19; Kidili K6f). User token required.
//   Seller:  /me/shop/agents, POST /orders/:id/assign, /mark-sent, /handover/unlock
//   Agent:   /me/agent-invites, /me/deliveries, POST /deliveries/:orderId/collected, /start, /locations,
//            /handover, /failed (the seller uses /handover too, at pick-up)
//   Buyer and seller: GET /orders/:id/location
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { Order } from '../orders/orders.dto.js';
import {
  AgentInviteAnswer, AgentShops, AssignDto, DeliveriesQuery, DeliveryLocation, FailedDto, HandoverDto, HandoverResult, InviteAgentDto,
  InvitedAgent, LocationsDto, LocationsKept, MyDeliveries, RemovedAgent, ShopAgents,
} from './deliveries.dto.js';
import { DeliveriesService } from './deliveries.service.js';

const MINUTE = 60_000;
const HOUR = 3_600_000;

@ApiTags('deliveries')
@ApiBearerAuth()
@Controller()
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  // ── The seller's agents ──

  @Get('me/shop/agents')
  @ApiOperation({ summary: 'My shop → Delivery agents' })
  @ApiResponse({ status: 200, type: ShopAgents })
  agents(@CurrentUser() user: AuthUser): Promise<ShopAgents> {
    return this.deliveries.agents(user.id);
  }

  @Post('me/shop/agents')
  @HttpCode(201)
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @ApiOperation({ summary: 'Add a delivery agent by username: they are invited and accept or decline (up to 20 per shop)' })
  @ApiResponse({ status: 201, type: InvitedAgent })
  invite(@CurrentUser() user: AuthUser, @Body() dto: InviteAgentDto): Promise<InvitedAgent> {
    return this.deliveries.invite(user.id, dto.username);
  }

  @Delete('me/shop/agents/:userId')
  @ApiOperation({ summary: 'Remove an agent; their open deliveries come back to the shop' })
  @ApiResponse({ status: 200, type: RemovedAgent })
  remove(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string): Promise<RemovedAgent> {
    return this.deliveries.remove(user.id, userId);
  }

  // ── The agent ──

  @Get('me/agent-invites')
  @ApiOperation({ summary: 'Shops that added me as a delivery agent, and their invitations' })
  @ApiResponse({ status: 200, type: AgentShops })
  myShops(@CurrentUser() user: AuthUser): Promise<AgentShops> {
    return this.deliveries.myShops(user.id);
  }

  @Post('me/agent-invites/:sellerId/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept a shop’s invitation to deliver for it' })
  @ApiResponse({ status: 200, type: AgentInviteAnswer })
  accept(@CurrentUser() user: AuthUser, @Param('sellerId', ParseUUIDPipe) sellerId: string): Promise<AgentInviteAnswer> {
    return this.deliveries.answer(user.id, sellerId, true);
  }

  @Post('me/agent-invites/:sellerId/decline')
  @HttpCode(200)
  @ApiOperation({ summary: 'Decline it, or stop delivering for that shop' })
  @ApiResponse({ status: 200, type: AgentInviteAnswer })
  decline(@CurrentUser() user: AuthUser, @Param('sellerId', ParseUUIDPipe) sellerId: string): Promise<AgentInviteAnswer> {
    return this.deliveries.answer(user.id, sellerId, false);
  }

  @Get('me/deliveries')
  @ApiOperation({ summary: 'Deliveries assigned to me: address and phone only while the delivery is open (SP-08)' })
  @ApiResponse({ status: 200, type: MyDeliveries })
  mine(@CurrentUser() user: AuthUser, @Query() q: DeliveriesQuery): Promise<MyDeliveries> {
    return this.deliveries.mine(user.id, q.all ?? false);
  }

  // ── A delivery ──

  @Post('orders/:id/assign')
  @HttpCode(200)
  @ApiOperation({ summary: 'The seller hands a paid delivery order to an agent ({ agentId }) or delivers it ({ self: true })' })
  @ApiResponse({ status: 200, type: Order })
  assign(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto): Promise<Order> {
    return this.deliveries.assign(user.id, id, dto);
  }

  @Post('orders/:id/mark-sent')
  @HttpCode(200)
  @ApiOperation({ summary: 'The seller sent it without the app: no live location; the handover code still closes the order' })
  @ApiResponse({ status: 200, type: Order })
  markSent(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.deliveries.markSent(user.id, id);
  }

  @Post('orders/:id/handover/unlock')
  @HttpCode(200)
  @ApiOperation({ summary: 'The seller unlocks the handover after five wrong codes' })
  @ApiResponse({ status: 200, type: Order })
  unlock(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.deliveries.unlockHandover(user.id, id);
  }

  @Get('orders/:id/location')
  @ApiOperation({ summary: 'Where the parcel was last seen, while on the way: for the buyer and the seller only (SP-15)' })
  @ApiResponse({ status: 200, type: DeliveryLocation })
  location(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<DeliveryLocation> {
    return this.deliveries.location(user.id, id);
  }

  @Post('deliveries/:orderId/collected')
  @HttpCode(200)
  @ApiOperation({ summary: 'The agent: I’ve collected it — the order is SENT' })
  @ApiResponse({ status: 200, type: Order })
  collected(@CurrentUser() user: AuthUser, @Param('orderId', ParseUUIDPipe) orderId: string): Promise<Order> {
    return this.deliveries.collected(user.id, orderId);
  }

  @Post('deliveries/:orderId/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'The agent: Start trip — location sharing begins (foreground only, P-5)' })
  @ApiResponse({ status: 200, type: Order })
  start(@CurrentUser() user: AuthUser, @Param('orderId', ParseUUIDPipe) orderId: string): Promise<Order> {
    return this.deliveries.start(user.id, orderId);
  }

  @Post('deliveries/:orderId/locations')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE } })
  @ApiOperation({ summary: 'A batch of up to 20 positions while on the way (every 15 s or 50 m)' })
  @ApiResponse({ status: 200, type: LocationsKept })
  locations(@CurrentUser() user: AuthUser, @Param('orderId', ParseUUIDPipe) orderId: string, @Body() dto: LocationsDto): Promise<LocationsKept> {
    return this.deliveries.addLocations(user.id, orderId, dto.points);
  }

  @Post('deliveries/:orderId/handover')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: HOUR } })
  @ApiOperation({ summary: 'The buyer’s 4-digit code marks it delivered; five wrong codes lock it (SP-16)' })
  @ApiResponse({ status: 200, type: HandoverResult })
  handover(@CurrentUser() user: AuthUser, @Param('orderId', ParseUUIDPipe) orderId: string, @Body() dto: HandoverDto): Promise<HandoverResult> {
    return this.deliveries.handover(user.id, orderId, dto.code);
  }

  @Post('deliveries/:orderId/failed')
  @HttpCode(200)
  @ApiOperation({ summary: 'The agent couldn’t deliver, and says why; the seller assigns it again or cancels' })
  @ApiResponse({ status: 200, type: Order })
  failed(@CurrentUser() user: AuthUser, @Param('orderId', ParseUUIDPipe) orderId: string, @Body() dto: FailedDto): Promise<Order> {
    return this.deliveries.failed(user.id, orderId, dto.reason);
  }
}
