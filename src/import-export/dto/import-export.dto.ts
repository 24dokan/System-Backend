import { Transform } from 'class-transformer';
import { IsOptional, IsUUID, Matches } from 'class-validator';

/** Query string shared by the template, the import and the export. */
export class CurrencyFileQuery {
  /** The currency prices are in: the default for rows with no currency cell on import, and the one written on export and in the template. */
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value)) @Matches(/^[A-Z]{3}$/)
  currency?: string;

  /** Use semicolons between columns, which is what Excel set to Turkish expects. */
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true)
  semicolons?: boolean;

  /** Export only: staff choose whose products. */
  @IsOptional() @IsUUID() sellerId?: string;
}
