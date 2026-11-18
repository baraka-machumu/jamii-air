// Every `error.code` the API can return (TRD API-05). Published in the OpenAPI spec as the enum of
// ApiErrorBody, so the apps can translate each one (mobile: src/i18n, with a test for coverage).
// error-codes.spec.ts fails when a code is raised in src/ or a procedure without being listed here.
// An unexpected status maps to `HTTP_<status>`; clients treat unknown codes generically.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const ERROR_CODES = [
  'ACCOUNT_NOT_ACTIVE', 'ALREADY_SELLER', 'ALREADY_VOTED', 'APPLICATION_INVALID', 'APPLICATION_NOT_FOUND', 'APPLICATION_PENDING', 'ACCOUNT_PENDING_DELETION', 'ACCOUNT_SUSPENDED',
  'ADMIN_FORBIDDEN', 'ADMIN_LOCKED', 'ADMIN_NOT_FOUND',
  'APP_VERSION_UNSUPPORTED',
  'BLOCKED', 'CANNOT_BLOCK_SELF', 'CANNOT_FOLLOW_SELF', 'CANNOT_MESSAGE_SELF', 'CANNOT_REMOVE_HOST', 'CANNOT_REPORT_SELF',
  'CAPTION_TOO_LONG', 'CHALLENGE_EXPIRED', 'COMMENT_NOT_FOUND', 'CONVERSATION_NOT_FOUND', 'CSRF_CHECK_FAILED', 'DELIVERY_FEE_INVALID',
  'EMAIL_TAKEN', 'FOLLOW_REQUEST_NOT_FOUND', 'FORBIDDEN', 'HOST_CANNOT_LEAVE', 'ID_PHOTO_NOT_FOUND',
  'IDEMPOTENCY_KEY_REUSED', 'INTERNAL_ERROR',
  'INVALID_ACTION', 'INVALID_CREDENTIALS', 'INVALID_CURSOR', 'INVALID_FILTER', 'INVALID_IDEMPOTENCY_KEY', 'INVALID_PASSWORD',
  'INVALID_STATE', 'INVALID_TOTP', 'INVALID_VARIANT_KEY',
  'INVITE_INVALID', 'INVITE_NOT_FOUND',
  'MEDIA_KINDS_MIXED', 'MEDIA_NOT_ATTACHABLE', 'MEDIA_NOT_FOUND', 'MEDIA_NOT_UPLOADED',
  'MEMBER_NOT_FOUND', 'MERCHANT_CHECK_EXPIRED', 'MERCHANT_IN_USE', 'MERCHANT_LOGIN_FAILED', 'MERCHANT_UNAVAILABLE', 'MESSAGE_EMPTY', 'MESSAGE_NOT_FOUND', 'MESSAGE_REQUEST_PENDING', 'MESSAGE_TOO_LONG',
  'NOT_A_MEMBER', 'NOT_A_SELLER', 'NOT_FOUND', 'NOT_OWNER', 'NOT_ROOM_HOST', 'NOTE_REQUIRED',
  'PASSWORD_TOO_COMMON', 'PASSWORD_TOO_SHORT', 'PAYLOAD_TOO_LARGE', 'POLL_OPTION_INVALID', 'POLL_OPTIONS_INVALID', 'POST_NOT_FOUND',
  'PRODUCT_INVALID', 'PRODUCT_NOT_FOUND', 'PRODUCT_OPTIONS_INVALID',
  'RATE_LIMITED', 'REPORT_ALREADY_HANDLED', 'REPORT_NOT_FOUND',
  'RESET_CODE_EXPIRED', 'RESET_CODE_INVALID', 'RESET_CODE_LOCKED',
  'ROOM_ABOUT_TOO_LONG', 'ROOM_CLOSED', 'ROOM_LIMIT', 'ROOM_NAME_INVALID', 'ROOM_NAME_TAKEN', 'ROOM_NOT_FOUND',
  'ROOM_POST_INVALID', 'ROOM_POST_NOT_FOUND', 'RULES_NOT_ACCEPTED', 'SELLER_NOT_FOUND', 'SELLER_SUSPENDED',
  'SERVICE_UNAVAILABLE', 'SESSION_EXPIRED', 'SESSION_INVALID', 'SESSION_REUSE_DETECTED', 'SHOP_NOT_FOUND',
  'STORY_NOT_FOUND', 'STORY_TEXT_TOO_LONG',
  'TAG_INVALID', 'TOKEN_INVALID', 'UNAUTHORIZED', 'UNDER_MINIMUM_AGE',
  'UNSUPPORTED_MEDIA_TYPE', 'USER_NOT_FOUND', 'USERNAME_TAKEN',
  'VALIDATION_FAILED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

class ApiErrorDetail {
  @ApiProperty({ enum: ERROR_CODES, description: 'Stable: translate this, not `message`' }) code!: ErrorCode;
  @ApiProperty({ description: 'English, for developers' }) message!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true, description: 'e.g. { fields: [...] } for VALIDATION_FAILED, { minVersion } for APP_VERSION_UNSUPPORTED' })
  details?: Record<string, unknown>;
}

/** The error envelope of every failed request (TRD API-05). */
export class ApiErrorBody {
  @ApiProperty({ type: ApiErrorDetail }) error!: ApiErrorDetail;
  @ApiProperty({ description: 'Same as the X-Request-Id header' }) requestId!: string;
}
