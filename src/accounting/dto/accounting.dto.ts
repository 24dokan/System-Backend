import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { PageQuery } from '../../common/paging';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class PreviewQuery {
  @IsUUID() sellerId: string;
  /** Last shipping day to include, as YYYY-MM-DD (Malaysian date). Left out = everything shipped so far. */
  @IsOptional() @Matches(DAY) upTo?: string;
}

export class CreateSettlementDto {
  @IsUUID() sellerId: string;
  @IsOptional() @Matches(DAY) upTo?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class SettlementQuery extends PageQuery {
  @IsOptional() @IsIn(['PENDING', 'PAID', 'CANCELLED']) status?: string;
  @IsOptional() @IsUUID() sellerId?: string;
  @IsOptional() @Matches(DAY) from?: string; // created or paid on/after, by "when"
  @IsOptional() @Matches(DAY) to?: string;
}

export class PayDto {
  /** The bank transfer reference, so the payment can be found in the bank statement. */
  @IsString() @MinLength(3) @MaxLength(100) reference: string;
  @IsOptional() @Matches(DAY) paidOn?: string;
}

export class CancelSettlementDto {
  @IsString() @MinLength(3) @MaxLength(300) reason: string;
}

export class CommissionQuery extends PageQuery {
  @IsOptional() @IsUUID() sellerId?: string; // admin only
  @IsOptional() @IsIn(['unsettled', 'pending', 'paid']) payout?: string;
  @IsOptional() @Matches(DAY) from?: string; // shipped on/after
  @IsOptional() @Matches(DAY) to?: string;
}
