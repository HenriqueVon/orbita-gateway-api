import { apiKeyAuth, bearerAuth, openApiRegistry } from '@docs/openapi/registry';
import { globalErrorResponses, responseRef } from '@docs/openapi/responses';
import { listAuditLogsQuerySchema, auditLogPageSchema } from './schemas';

// Synthetic values: no real team, user or content
const pageExample = {
  items: [
    {
      id          : 'cm1234567890auditabcdefg',
      teamId      : 'cm1234567890teamabcdefgh',
      teamName    : 'Atendimento',
      userId      : 'cm1234567890userabcdefgh',
      userName    : 'Membro Alfa',
      status      : 'SUCCESS',
      taskType    : 'summarize',
      model       : 'orbita-lite',
      complexity  : 1,
      inputLength : 36,
      costCents   : 3,
      createdAt   : '2026-12-14T15:00:00.000Z',
      completedAt : '2026-12-14T15:00:00.120Z',
    },
  ],
  nextCursor: null,
};

openApiRegistry.registerPath({
  method      : 'get',
  path        : '/audit-logs',
  tags        : ['Audit logs'],
  summary     : 'List the audit trail of the tenant',
  description : 'One row per request to the gateway, refused ones included: who asked, for which team, when, which model, the complexity, the size of the input, the cost and the status. The prompt and the answer are never stored. The newest come first; pass the nextCursor of a page to read the next one. Only an administrator of the tenant reads it, and only the trail of its own tenant: the tenant comes from the session, never from the request. A request still in progress, or one whose process stopped, shows as PENDING.',
  operationId : 'listAuditLogs',
  security    : [{ [apiKeyAuth.name]: [], [bearerAuth.name]: [] }],
  request     : { query: listAuditLogsQuerySchema },
  responses   : {
    200: {
      description : 'A page of the trail',
      content     : {
        'application/json': {
          schema  : auditLogPageSchema,
          example : pageExample,
        },
      },
    },
    400 : responseRef('ValidationError'),
    ...globalErrorResponses,
    401 : responseRef('InvalidAccessToken'),
    403 : responseRef('ForbiddenOrInsufficientRole'),
  },
});
