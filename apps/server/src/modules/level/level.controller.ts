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
import { line, classText, of } from '../../common/activity/targets.js';
import { Auth } from '../../common/auth.guard.js';
import { CreateLevelDto } from './dto/create-level.dto.js';
import { UpdateLevelDto } from './dto/update-level.dto.js';
import { LevelService } from './level.service.js';

/** Class-teacher assignments (admin). */
@Controller('levels')
@UseGuards(Auth('admin'))
export class LevelController {
  constructor(private readonly levels: LevelService) {}

  @Get()
  findAll() {
    return this.levels.getAllLevels();
  }

  @Post()
  @Activity('classes', 'added', 'Assigned a class teacher', {
    detail: ({ body }) => line(classText(body.class_name, body.section), body.year),
  })
  create(@Body() dto: CreateLevelDto) {
    return this.levels.addLevel(dto);
  }

  @Patch(':id')
  @Activity('classes', 'changed', 'Changed a class teacher', { target: of.level })
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLevelDto) {
    return this.levels.updateLevel(id, dto);
  }

  @Delete(':id')
  @Activity('classes', 'deleted', 'Removed a class teacher', { target: of.level })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.levels.deleteLevel(id);
  }
}
