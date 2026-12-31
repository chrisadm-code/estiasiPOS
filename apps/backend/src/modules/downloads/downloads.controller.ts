import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DownloadsService } from './downloads.service';

// Deliberately unauthenticated and public — these are the marketing site's
// "Download" / "Get started" buttons. No @Auth() here on purpose.
@ApiTags('downloads')
@Controller('v1/downloads')
export class DownloadsController {
  constructor(private readonly downloads: DownloadsService) {}

  // A public, honest counter — never pre-seeded, only ever incremented by
  // a real click through /go/:channel below. See COMPLIANCE-EU.md for why
  // this deliberately avoids the "fake urgency / fabricated social proof"
  // dark pattern the EU's Digital Services Act and consumer-protection
  // practice prohibit.
  //
  // Throttled like /go/:channel below (OWASP L-3, 2026-12-31): it is the last
  // unauthenticated route outside the deliberately public guest pages that sat
  // on the app-wide 300/min alone. Cheap and read-only, so this is hygiene
  // rather than a hole — but an anonymous caller should not get a free 300/min
  // query budget against the database either.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('stats')
  stats() {
    return this.downloads.stats();
  }

  // Throttled well below the app-wide default — this is unauthenticated
  // and its only job is a cheap counter increment + redirect, an easy spam
  // target if left at the generous 300/min global limit.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('go/:channel')
  async go(@Param('channel') channel: string, @Res() res: Response) {
    const url = await this.downloads.recordAndResolve(channel);
    res.redirect(302, url);
  }
}
