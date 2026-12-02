import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Permission } from '../common/roles.decorator';
import { CustomersService } from './customers.service';
import { CartQuery, CreateCustomerDto, CustomerQuery, GroupDto, UpdateCustomerDto, UpdateGroupDto } from './dto/customers.dto';

@Controller()
export class CustomersController {
  constructor(private customers: CustomersService) {}

  @Permission('customers.view') @Get('customers') list(@Query() q: CustomerQuery) { return this.customers.list(q); }
  @Permission('customers.manage') @Post('customers') create(@Body() dto: CreateCustomerDto) { return this.customers.create(dto); }
  @Permission('customers.view') @Get('customers/:id') get(@Param('id', ParseUUIDPipe) id: string) { return this.customers.get(id); }
  @Permission('customers.manage') @Patch('customers/:id') update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto) { return this.customers.update(id, dto); }

  @Permission('customers.view') @Get('customer-groups') groups() { return this.customers.groups(); }
  @Permission('customers.manage') @Post('customer-groups') createGroup(@Body() dto: GroupDto) { return this.customers.createGroup(dto); }
  @Permission('customers.manage') @Patch('customer-groups/:id') updateGroup(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGroupDto) { return this.customers.updateGroup(id, dto); }
  @Permission('customers.manage') @Delete('customer-groups/:id') @HttpCode(204) deleteGroup(@Param('id', ParseUUIDPipe) id: string) { return this.customers.deleteGroup(id); }

  @Permission('customers.view') @Get('carts/abandoned') abandoned(@Query() q: CartQuery) { return this.customers.abandoned(q); }
  @Permission('customers.view') @Get('carts/:id') cart(@Param('id', ParseUUIDPipe) id: string) { return this.customers.cart(id); }
  @Permission('customers.manage') @Post('carts/:id/remind') @HttpCode(200) remind(@Param('id', ParseUUIDPipe) id: string) { return this.customers.remind(id); }
}
