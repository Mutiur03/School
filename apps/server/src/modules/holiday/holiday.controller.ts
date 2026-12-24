import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Activity } from '../../common/activity/activity.decorator.js';
import { line, of } from '../../common/activity/targets.js';
import { values } from '../../common/activity/values.js';
import { Auth } from '../../common/auth.guard.js';
import { SchoolId } from '../../common/school-id.decorator.js';
import { CreateHolidayDto } from './dto/create-holiday.dto.js';
import { UpdateHolidayDto } from './dto/update-holiday.dto.js';
import { HolidayService } from './holiday.service.js';

@Controller('holidays')
export class HolidayController {
  constructor(private readonly holidays: HolidayService) {}

  @Get()
  findAll(@SchoolId() schoolId: number) {
    return this.holidays.getHolidays(schoolId);
  }

  @Post()
  @Activity('events', 'added', 'Added a holiday', {
    detail: ({ body }) => line(body.title, body.start_date),
  })
  @UseGuards(Auth('admin'))
  create(@SchoolId() schoolId: number, @Body() dto: CreateHolidayDto) {
    return this.holidays.createHoliday(schoolId, dto);
  }

  @Patch(':id')
  @Activity('events', 'changed', 'Changed a holiday', {
    target: of.holiday,
    values: values.holiday,
  })
  @UseGuards(Auth('admin'))
  update(
    @SchoolId() schoolId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateHolidayDto,
  ) {
    return this.holidays.updateHoliday(schoolId, id, dto);
  }

  @Delete(':id')
  @Activity('events', 'deleted', 'Deleted a holiday', { target: of.holiday })
  @UseGuards(Auth('admin'))
  remove(@SchoolId() schoolId: number, @Param('id', ParseIntPipe) id: number) {
    return this.holidays.deleteHoliday(schoolId, id);
  }
}
