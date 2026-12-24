import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** What an administrator types to open a vendor account. The password is made by the server, not typed. */
export class CreateVendorDto {
  @IsString() @MinLength(2) @MaxLength(100) brandName: string;
  @IsEmail() @MaxLength(200) email: string;
  @IsString() @MinLength(2) @MaxLength(120) ownerName: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  /** Approve it straight away (the default), so the vendor can start. When false it waits in the pending list. */
  @IsOptional() @IsBoolean() approve?: boolean;
}
