import {
  Controller,
  Post,
  Body,
  UseGuards,
  Req,
  UsePipes,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AiService, ChatMessage } from './ai.service';
import type { AuthenticatedRequest } from '../common/types/authenticated-request';

// The /v1/ai body limit is raised to 12 MB for image uploads, so the shape has
// to be bounded here: without caps an unauthenticated-in-size request could
// push megabytes of message text into the LLM and the process memory. Image
// data is base64, so 8 MB of encoded bytes is ~6 MB decoded.
const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant', 'system']),
        content: z.string().max(20_000),
        image: z
          .object({
            mimeType: z.enum([
              'image/png',
              'image/jpeg',
              'image/webp',
              'image/gif',
            ]),
            data: z.string().max(8_000_000),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(50),
  branchId: z.string().max(64).optional(),
  model: z.string().max(64).optional(),
});

export class ChatDto {
  messages: ChatMessage[];
  branchId?: string;
  model?: string;
}

type ExecuteActionPayload = Parameters<
  AiService['executeAction']
>[0]['actionPayload'];

export class ExecuteActionDto {
  branchId?: string;
  actionPayload: ExecuteActionPayload;
}

@UseGuards(JwtAuthGuard)
@Controller('v1/ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  // Every call is billed to the operator's own provider key (GEMINI_API_KEY /
  // OPENAI_API_KEY), so the app-wide 300/min is far too generous: one signed-in
  // account could burn a month of quota in minutes. Vision requests carry up to
  // 8 MB of base64, which is what the raised body limit exists for.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('chat')
  @UsePipes(new ZodValidationPipe(chatSchema))
  async chat(@Body() dto: ChatDto, @Req() req: AuthenticatedRequest) {
    const user = req.user;
    return this.aiService.processChat({
      user,
      messages: dto.messages || [],
      branchId: dto.branchId,
      model: dto.model,
    });
  }

  // Runs up to MAX_ACTIONS tool calls per request, each a real database
  // mutation, so it is throttled tighter than chat rather than looser.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('execute-action')
  async executeAction(
    @Body() dto: ExecuteActionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const user = req.user;
    return this.aiService.executeAction({
      user,
      branchId: dto.branchId,
      actionPayload: dto.actionPayload || {},
    });
  }
}
