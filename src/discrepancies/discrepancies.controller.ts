import { Controller, Get } from '@nestjs/common';
import { Permission } from '../common/roles.decorator';
import { DiscrepanciesService } from './discrepancies.service';

@Controller('discrepancies')
export class DiscrepanciesController {
  constructor(private discrepancies: DiscrepanciesService) {}

  @Permission('reports.view') @Get() run() { return this.discrepancies.run(); }
}
