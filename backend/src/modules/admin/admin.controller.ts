// /api/v1/admin (TRD §5.2). Any admin role, unless the summary says "Super admin only".
// Responses are the portal shapes produced by AdminService.toPortal (procedure columns in camelCase, media as URLs).
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AdminAuth, type AuthAdmin, CurrentAdmin } from '../../common/admin-auth/admin-auth.js';
import { PageQuery } from '../users/users.dto.js';
import {
  AuditQuery, CreateAdminDto, CreatedAdmin, CreateInviteDto, DashboardQuery, ModerationDto, NoteDto, ReportsQuery,
  ProductsQuery, RevokeInviteDto, RoomsQuery, SellerApplicationsQuery, SetAdminPasswordDto, SetUserPasswordDto, UpdateAdminDto, UpdateReportDto, UsersQuery,
} from './admin.dto.js';
import {
  AdminAccountList, AdminAccountState, AdminDashboard, AdminPost, AdminReportDetail, AdminReportPage, AdminUserDetail, AdminUserPage,
  AdminRoomDetail, AdminRoomPage, AuditPage, CommentState, CreatedInvite, InvitePage, PostState, MessageState, ReportState, RevokedInvite,
  RevokedSessions, RoomPostState, RoomState, RoomVerifiedState, StoryState, UserState, UserVerifiedState,
  AdminSellerApplication, AdminSellerApplicationPage, SellerApplicationDecision, SellerIdPhoto, SellerState,
  AdminProduct, AdminProductPage, ProductHiddenState,
} from './admin.responses.js';
import { AdminService } from './admin.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@AdminAuth()
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'KPIs per day (BR-DI-01) + open reports, suspended users, invites remaining' })
  @ApiResponse({ status: 200, type: AdminDashboard })
  dashboard(@CurrentAdmin() a: AuthAdmin, @Query() q: DashboardQuery) {
    return this.admin.dashboard(a.id, q.from, q.to);
  }

  @Get('reports')
  @ApiOperation({ summary: 'Moderation queue, oldest first (default: OPEN and REVIEWING)' })
  @ApiResponse({ status: 200, type: AdminReportPage })
  reports(@CurrentAdmin() a: AuthAdmin, @Query() q: ReportsQuery) {
    return this.admin.reports(a.id, q);
  }

  @Get('reports/:id')
  @ApiOperation({ summary: 'Report + target preview + other reports + user history (opening moves OPEN → REVIEWING)' })
  @ApiResponse({ status: 200, type: AdminReportDetail })
  report(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.report(a.id, id);
  }

  @Patch('reports/:id')
  @ApiOperation({ summary: 'REVIEWING, or close as RESOLVED / DISMISSED with a note (409 if already closed)' })
  @ApiResponse({ status: 200, type: ReportState })
  updateReport(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReportDto) {
    return this.admin.updateReport(a.id, id, dto.status, dto.note);
  }

  @Get('users')
  @ApiOperation({ summary: 'Search users (every status)' })
  @ApiResponse({ status: 200, type: AdminUserPage })
  users(@CurrentAdmin() a: AuthAdmin, @Query() q: UsersQuery) {
    return this.admin.users(a.id, q);
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'User detail: account, recent posts, reports against, moderation history' })
  @ApiResponse({ status: 200, type: AdminUserDetail })
  user(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.user(a.id, id);
  }

  @Post('users/:id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend: signs them out, hides their content' })
  @ApiResponse({ status: 200, type: UserState })
  suspend(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.suspend(a.id, id, dto.note, dto.reportId);
  }

  @Post('users/:id/reinstate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reinstate a suspended user' })
  @ApiResponse({ status: 200, type: UserState })
  reinstate(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.reinstate(a.id, id, dto.note, dto.reportId);
  }

  @Post('users/:id/revoke-sessions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign a user out everywhere without suspending' })
  @ApiResponse({ status: 200, type: RevokedSessions })
  revokeSessions(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.admin.revokeSessions(a.id, id, dto.note);
  }

  @Post('users/:id/password')
  @AdminAuth('SUPER_ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Super admin only: set a user’s password and sign them out everywhere (only with ADMIN_SET_PASSWORDS=true, never in production)' })
  @ApiResponse({ status: 200, type: RevokedSessions })
  setUserPassword(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetUserPasswordDto) {
    return this.admin.setUserPassword(a.id, id, dto);
  }

  @Get('posts/:id')
  @ApiOperation({ summary: 'Any post, including hidden and deleted' })
  @ApiResponse({ status: 200, type: AdminPost })
  post(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.post(a.id, id);
  }

  @Post('posts/:id/hide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hide a post for every app user' })
  @ApiResponse({ status: 200, type: PostState })
  hidePost(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setPostHidden(a.id, id, true, dto.note, dto.reportId);
  }

  @Post('posts/:id/unhide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a hidden post' })
  @ApiResponse({ status: 200, type: PostState })
  unhidePost(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setPostHidden(a.id, id, false, dto.note, dto.reportId);
  }

  @Post('comments/:id/hide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hide a comment' })
  @ApiResponse({ status: 200, type: CommentState })
  hideComment(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setCommentHidden(a.id, id, true, dto.note, dto.reportId);
  }

  @Post('comments/:id/unhide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a hidden comment' })
  @ApiResponse({ status: 200, type: CommentState })
  unhideComment(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setCommentHidden(a.id, id, false, dto.note, dto.reportId);
  }

  @Post('stories/:id/remove')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a story for every app user (BR-ST-08); it cannot be restored' })
  @ApiResponse({ status: 200, type: StoryState })
  removeStory(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.removeStory(a.id, id, dto.note, dto.reportId);
  }

  @Post('messages/:id/remove')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a reported message: deleted for both people (BR-CH-08)' })
  @ApiResponse({ status: 200, type: MessageState })
  removeMessage(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.removeMessage(a.id, id, dto.note, dto.reportId);
  }

  @Get('seller-applications')
  @ApiOperation({ summary: 'Seller applications by state: pending oldest first (App Flow §16.11)' })
  @ApiResponse({ status: 200, type: AdminSellerApplicationPage })
  sellerApplications(@CurrentAdmin() a: AuthAdmin, @Query() q: SellerApplicationsQuery) {
    return this.admin.sellerApplications(a.id, q);
  }

  @Get('seller-applications/:id')
  @ApiOperation({ summary: 'One application: shop, payout number, the name on the ID, the NIDA number masked' })
  @ApiResponse({ status: 200, type: AdminSellerApplication })
  sellerApplication(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.sellerApplication(a.id, id);
  }

  @Post('seller-applications/:id/id-photo')
  @HttpCode(200)
  @ApiOperation({ summary: 'Show ID photo: a 5-minute link; every look is written to the audit log (NFR-11)' })
  @ApiResponse({ status: 200, type: SellerIdPhoto })
  sellerIdPhoto(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.sellerIdPhoto(a.id, id);
  }

  @Post('seller-applications/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve: the applicant becomes a seller and is told (BR-SH-03)' })
  @ApiResponse({ status: 200, type: SellerApplicationDecision })
  approveSeller(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.admin.decideSeller(a.id, id, true, dto.note);
  }

  @Post('seller-applications/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject: the note is the reason the applicant reads; the NIDA number and ID photo are deleted' })
  @ApiResponse({ status: 200, type: SellerApplicationDecision })
  rejectSeller(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.admin.decideSeller(a.id, id, false, dto.note);
  }

  @Post('sellers/:userId/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend a seller: their products are hidden; open orders continue (D-17)' })
  @ApiResponse({ status: 200, type: SellerState })
  suspendSeller(@CurrentAdmin() a: AuthAdmin, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: NoteDto) {
    return this.admin.setSellerSuspended(a.id, userId, true, dto.note);
  }

  @Post('sellers/:userId/reinstate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Let a suspended seller sell again' })
  @ApiResponse({ status: 200, type: SellerState })
  reinstateSeller(@CurrentAdmin() a: AuthAdmin, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: NoteDto) {
    return this.admin.setSellerSuspended(a.id, userId, false, dto.note);
  }

  @Get('products')
  @ApiOperation({ summary: 'Products, newest first, with their shop and open reports (BR-SH-15, App Flow §16.11)' })
  @ApiResponse({ status: 200, type: AdminProductPage })
  products(@CurrentAdmin() a: AuthAdmin, @Query() q: ProductsQuery) {
    return this.admin.products(a.id, q);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'A product in any state: photos, options, shop, open reports, moderation history' })
  @ApiResponse({ status: 200, type: AdminProduct })
  product(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.product(a.id, id);
  }

  @Post('products/:id/hide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hide a product from Shops (BR-SH-15); the seller sees the note as the reason' })
  @ApiResponse({ status: 200, type: ProductHiddenState })
  hideProduct(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setProductHidden(a.id, id, true, dto.note, dto.reportId);
  }

  @Post('products/:id/unhide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Put a hidden product back on sale' })
  @ApiResponse({ status: 200, type: ProductHiddenState })
  unhideProduct(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setProductHidden(a.id, id, false, dto.note, dto.reportId);
  }

  @Get('rooms')
  @ApiOperation({ summary: 'Udaku rooms, newest first, with members and open reports (App Flow §16.11)' })
  @ApiResponse({ status: 200, type: AdminRoomPage })
  rooms(@CurrentAdmin() a: AuthAdmin, @Query() q: RoomsQuery) {
    return this.admin.rooms(a.id, q);
  }

  @Get('rooms/:id')
  @ApiOperation({ summary: 'A room: host, latest posts in any state, open reports, moderation history' })
  @ApiResponse({ status: 200, type: AdminRoomDetail })
  room(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.room(a.id, id);
  }

  @Post('rooms/:id/close')
  @HttpCode(200)
  @ApiOperation({ summary: 'Close a room for breaking the rules (BR-UD-09); the host sees the note as the reason' })
  @ApiResponse({ status: 200, type: RoomState })
  closeRoom(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setRoomClosed(a.id, id, true, dto.note, dto.reportId);
  }

  @Post('rooms/:id/reopen')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reopen a closed room' })
  @ApiResponse({ status: 200, type: RoomState })
  reopenRoom(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setRoomClosed(a.id, id, false, dto.note, dto.reportId);
  }

  @Post('rooms/:id/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Give a room the verified mark (BR-UD-11)' })
  @ApiResponse({ status: 200, type: RoomVerifiedState })
  verifyRoom(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.admin.setRoomVerified(a.id, id, true, dto.note);
  }

  @Post('rooms/:id/unverify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a room’s verified mark' })
  @ApiResponse({ status: 200, type: RoomVerifiedState })
  unverifyRoom(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.admin.setRoomVerified(a.id, id, false, dto.note);
  }

  @Post('room-posts/:id/hide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hide a room post from its members (BR-UD-09); the host sees the note as the reason' })
  @ApiResponse({ status: 200, type: RoomPostState })
  hideRoomPost(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setRoomPostHidden(a.id, id, true, dto.note, dto.reportId);
  }

  @Post('room-posts/:id/unhide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a hidden room post' })
  @ApiResponse({ status: 200, type: RoomPostState })
  unhideRoomPost(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerationDto) {
    return this.admin.setRoomPostHidden(a.id, id, false, dto.note, dto.reportId);
  }

  @Post('users/:id/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Give an account the verified mark (BR-UD-11)' })
  @ApiResponse({ status: 200, type: UserVerifiedState })
  verifyUser(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.admin.setUserVerified(a.id, id, true, dto.note);
  }

  @Post('users/:id/unverify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove an account’s verified mark' })
  @ApiResponse({ status: 200, type: UserVerifiedState })
  unverifyUser(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.admin.setUserVerified(a.id, id, false, dto.note);
  }

  @Get('invites')
  @ApiOperation({ summary: 'Invite codes, newest first' })
  @ApiResponse({ status: 200, type: InvitePage })
  invites(@CurrentAdmin() a: AuthAdmin, @Query() q: PageQuery) {
    return this.admin.invites(a.id, q.cursor, q.limit);
  }

  @Post('invites')
  @ApiOperation({ summary: 'Create an invite code (XXXX-XXXX-XXXX)' })
  @ApiResponse({ status: 201, type: CreatedInvite })
  createInvite(@CurrentAdmin() a: AuthAdmin, @Body() dto: CreateInviteDto) {
    return this.admin.createInvite(a.id, dto);
  }

  @Delete('invites/:id')
  @ApiOperation({ summary: 'Revoke an invite code (idempotent; registered users keep their accounts)' })
  @ApiResponse({ status: 200, type: RevokedInvite })
  revokeInvite(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RevokeInviteDto) {
    return this.admin.revokeInvite(a.id, id, dto.note);
  }

  @Get('audit-log')
  @ApiOperation({ summary: 'Moderation actions and admin events, newest first' })
  @ApiResponse({ status: 200, type: AuditPage })
  audit(@CurrentAdmin() a: AuthAdmin, @Query() q: AuditQuery) {
    return this.admin.audit(a.id, q);
  }

  @Get('admins')
  @AdminAuth('SUPER_ADMIN')
  @ApiOperation({ summary: 'Super admin only: admin accounts' })
  @ApiResponse({ status: 200, type: AdminAccountList })
  admins(@CurrentAdmin() a: AuthAdmin) {
    return this.admin.admins(a.id);
  }

  @Post('admins')
  @AdminAuth('SUPER_ADMIN')
  @ApiOperation({ summary: 'Super admin only: create an admin; returns a temporary password once; 2FA is set up at first sign-in' })
  @ApiResponse({ status: 201, type: CreatedAdmin })
  createAdmin(@CurrentAdmin() a: AuthAdmin, @Body() dto: CreateAdminDto) {
    return this.admin.createAdmin(a.id, dto);
  }

  @Patch('admins/:id')
  @AdminAuth('SUPER_ADMIN')
  @ApiOperation({ summary: 'Super admin only: change role and / or status (you cannot demote or disable yourself)' })
  @ApiResponse({ status: 200, type: AdminAccountState })
  updateAdmin(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAdminDto) {
    return this.admin.updateAdmin(a.id, id, dto);
  }

  @Post('admins/:id/password')
  @AdminAuth('SUPER_ADMIN')
  @HttpCode(204)
  @ApiOperation({ summary: 'Super admin only: set another admin’s password; ends their sessions and unlocks the account (only with ADMIN_SET_PASSWORDS=true, never in production)' })
  setAdminPassword(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetAdminPasswordDto): Promise<void> {
    return this.admin.setAdminPassword(a.id, id, dto);
  }

  @Post('admins/:id/reset-2fa')
  @AdminAuth('SUPER_ADMIN')
  @HttpCode(204)
  @ApiOperation({ summary: 'Super admin only: reset 2FA; ends their sessions, forces re-enrollment' })
  resetTotp(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto): Promise<void> {
    return this.admin.resetAdminTotp(a.id, id, dto.note);
  }
}
