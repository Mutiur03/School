import { Type } from 'class-transformer';
import { IsArray, IsInt, Max, Min, ValidateNested } from 'class-validator';
import { ClassNumber } from '../../../common/query.dto.js';

export class PassRuleDto {
  @ClassNumber()
  class!: number;

  @IsInt()
  @Min(0)
  @Max(15)
  max_failed!: number;
}

export class PassRulesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PassRuleDto)
  rules!: PassRuleDto[];
}
