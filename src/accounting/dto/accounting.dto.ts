import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { PageQuery } from '../../common/paging';
import { PAYOUT_STAGES } from '../payout.rules';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;

export class PreviewQuery {
  @IsUUID() sellerId: string;
  /** Last shipping day to include, as YYYY-MM-DD (Malaysian date). Left out = everything shipped so far. */
  @IsOptional() @Matches(DAY) upTo?: string;
  @IsOptional() @Matches(CURRENCY) currency?: string;
  /** Only the orders that are due or late (shipped 21 or more days ago). */
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() dueOnly?: boolean;
}

export class CreateSettlementDto {
  @IsUUID() sellerId: string;
  @IsOptional() @Matches(DAY) upTo?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  @IsOptional() @Matches(CURRENCY) currency?: string;
  /** Pay these orders only ("pay by order"). Leave out to pay everything that is waiting ("pay the whole thing"). */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true }) orderIds?: string[];
  /** With no orderIds: pay only what is due or late, and leave the orders that are still being held. */
  @IsOptional() @IsBoolean() dueOnly?: boolean;
  /** When given, the payout is marked paid straight away with this bank reference. */
  @IsOptional() @IsString() @MinLength(3) @MaxLength(100) reference?: string;
  @IsOptional() @Matches(DAY) paidOn?: string;
}

export class SettlementQuery extends PageQuery {
  @IsOptional() @IsIn(['PENDING', 'PAID', 'CANCELLED']) status?: string;
  @IsOptional() @IsUUID() sellerId?: string;
  @IsOptional() @Matches(CURRENCY) currency?: string;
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
  @IsOptional() @Matches(CURRENCY) currency?: string;
  @IsOptional() @Matches(DAY) from?: string; // shipped on/after
  @IsOptional() @Matches(DAY) to?: string;
}

export class BalancesQuery {
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Matches(CURRENCY) currency?: string;
  @IsOptional() @Matches(/^[A-Za-z][A-Za-z0-9]{0,30}:(asc|desc)$/) sort?: string;
}

/** Payouts seen by their stage: holding, coming soon, due, late, in a payout, paid. */
export class LifecycleQuery extends PageQuery {
  @IsOptional() @IsUUID() sellerId?: string;
  /** A single stage, or ALL for every shipped order whatever its stage. */
  @IsOptional() @IsIn([...PAYOUT_STAGES, 'ALL']) stage?: string;
  @IsOptional() @Matches(CURRENCY) currency?: string;
}

/** What the marketplace earns, by month. Dates are Malaysian calendar days; left out = the last twelve months. */
export class IncomeQuery {
  @IsOptional() @Matches(DAY) from?: string;
  @IsOptional() @Matches(DAY) to?: string;
}
