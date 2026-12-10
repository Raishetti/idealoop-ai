import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, Matches, MaxLength } from 'class-validator';

export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{10,128}$/;
export const PASSWORD_MESSAGE = 'Password must be 10–128 characters with at least one letter and one digit.';

export class LoginDto {
  @ApiProperty({ example: 'neha.iyer@northwind.demo' }) @IsEmail() @MaxLength(254)
  email!: string;

  @ApiProperty() @IsString() @Length(1, 128)
  password!: string;
}

export class ForgotPasswordDto {
  @ApiProperty() @IsEmail() @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty() @IsString() @Length(20, 200)
  token!: string;

  @ApiProperty() @IsString() @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  newPassword!: string;
}
