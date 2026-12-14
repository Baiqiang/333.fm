import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common'
import { ApiQuery } from '@nestjs/swagger'

import { CurrentUser } from '@/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/auth/guards/jwt.guard'
import { JwtRequiredGuard } from '@/auth/guards/jwt-required.guard'
import { PaginationDto } from '@/dtos/pagination.dto'
import { CompetitionType } from '@/entities/competitions.entity'
import { Users } from '@/entities/users.entity'
import { UserService } from '@/user/user.service'
import { compNow } from '@/utils'

import { ProfileService } from './profile.service'

@Controller('profile')
export class ProfileController {
  constructor(
    private readonly userService: UserService,
    private readonly profileService: ProfileService,
  ) {}

  @Get(':id')
  async userProfile(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return user
  }

  @Get(':id/records')
  async records(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserRecords(user)
  }

  @Get(':id/weekly')
  async weekly(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserResultsByType(user, CompetitionType.WEEKLY)
  }

  @Get(':id/daily')
  async daily(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserResultsByType(user, CompetitionType.DAILY)
  }

  @Get(':id/league')
  async league(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserResultsByType(user, CompetitionType.LEAGUE)
  }

  @Get(':id/league-stats')
  async leagueStats(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserLeagueStats(user)
  }

  @Get(':id/annual')
  async annual(@Param('id') id: string, @Query('year') year?: string, @Query('tz') tz?: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    if (tz) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz })
      } catch {
        throw new BadRequestException('Invalid timezone')
      }
    }
    const current = compNow().year() + 1
    const y = year ? parseInt(year) : compNow().year()
    if (!Number.isInteger(y) || y < 2000 || y > current) {
      throw new BadRequestException('Invalid year')
    }
    return this.profileService.getUserAnnualSummary(user, y, tz || undefined)
  }

  @Get(':id/practice')
  async practice(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserPracticeResults(user)
  }

  @Get(':id/endless')
  @UseGuards(JwtAuthGuard)
  async endless(@Param('id') id: string, @Query('challenge') challenge: string, @CurrentUser() currentUser: Users) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserEndlessSubmissions(user, currentUser, challenge)
  }

  @Get(':id/move-stats')
  @UseGuards(JwtRequiredGuard)
  async moveStats(@Param('id') id: string, @CurrentUser() currentUser: Users) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    if (user.id !== currentUser.id) {
      throw new ForbiddenException()
    }
    return this.profileService.getUserMoveStats(user)
  }

  @Get(':id/joined-endless')
  async joinedEndless(@Param('id') id: string) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserJoinedEndlesses(user)
  }

  @Get(':id/submissions')
  @UseGuards(JwtAuthGuard)
  @ApiQuery({ type: PaginationDto })
  async submissions(
    @Param('id') id: string,
    @CurrentUser() currentUser: Users,
    @Query() paginationOption: PaginationDto,
    @Query('type') type?: number,
  ) {
    const user = await this.userService.findOne(id)
    if (!user) {
      throw new NotFoundException()
    }
    return this.profileService.getUserSubmissions(user, type, paginationOption, currentUser)
  }
}
