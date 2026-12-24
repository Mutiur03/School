import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Activity } from '../../../common/activity/activity.decorator.js';
import { line, money, sumOf, of } from '../../../common/activity/targets.js';
import { values } from '../../../common/activity/values.js';
import { Auth } from '../../../common/auth.guard.js';
import { SchoolId } from '../../../common/school-id.decorator.js';
import { CreateVoucherDto } from './dto/create-voucher.dto.js';
import { ListVouchersQueryDto } from './dto/list-vouchers-query.dto.js';
import { UpdateVoucherDto } from './dto/update-voucher.dto.js';
import { VoucherService } from './voucher.service.js';

@Controller('vouchers')
@UseGuards(Auth('admin'))
export class VoucherController {
  constructor(private readonly vouchers: VoucherService) {}

  @Get()
  findAll(@SchoolId() schoolId: number, @Query() query: ListVouchersQueryDto) {
    return this.vouchers.findAll(schoolId, query);
  }

  @Get(':id')
  findOne(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.vouchers.findOne(schoolId, id);
  }

  @Post()
  @Activity('accounts', 'added', 'Added a voucher', {
    detail: ({ body, result }) =>
      line(result?.id && `No. ${result.id}`, money(sumOf(body.lines, 'debit')), body.narration),
    values: values.voucher,
  })
  create(@SchoolId() schoolId: number, @Body() dto: CreateVoucherDto) {
    return this.vouchers.create(schoolId, dto);
  }

  @Patch(':id')
  @Activity('accounts', 'changed', 'Changed a voucher', {
    target: of.voucher,
    values: values.voucher,
  })
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateVoucherDto,
  ) {
    return this.vouchers.update(schoolId, id, dto);
  }

  @Delete(':id')
  @Activity('accounts', 'deleted', 'Deleted a voucher', {
    target: of.voucher,
    values: values.voucher,
  })
  remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.vouchers.remove(schoolId, id);
  }
}
