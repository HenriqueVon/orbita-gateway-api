import { apiKeyAuth, bearerAuth, openApiRegistry } from '@docs/openapi/registry';
import { globalErrorResponses, responseRef } from '@docs/openapi/responses';
import { createAiRequestSchema, aiRequestResponseSchema, teamBudgetsResponseSchema } from './schemas';

const createAiRequestInput = openApiRegistry.register('CreateAiRequestInput', createAiRequestSchema);

// Synthetic values: no real team or content
const createExample = {
  teamId   : 'cm1234567890teamabcdefgh',
  taskType : 'summarize',
  input    : 'Replace with the text to summarize.',
};

openApiRegistry.registerPath({
  method      : 'post',
  path        : '/ai/requests',
  tags        : ['AI requests'],
  summary     : 'Send a request to the gateway',
  description : 'The gateway chooses the model for each request from the task type and the size of the input, and answers with the model, the reason and the simulated cost in cents. The cost is reserved in the monthly budget of the team before the model is called; a request that would pass the limit is refused, and the response warns from 80% of the limit on. The model receives the input with its CPFs and e-mails replaced by [CPF] and [EMAIL], and the response counts how many were masked, never their values. The user must belong to the team; a team the user is not in answers 404, whether or not it exists.',
  operationId : 'createAiRequest',
  security    : [{ [apiKeyAuth.name]: [], [bearerAuth.name]: [] }],
  request     : {
    body: {
      required : true,
      content  : {
        'application/json': {
          schema  : createAiRequestInput,
          example : createExample,
        },
      },
    },
  },
  responses: {
    200: {
      description : 'The simulated answer',
      content     : {
        'application/json': {
          schema  : aiRequestResponseSchema,
          example : {
            teamId     : createExample.teamId,
            taskType   : 'summarize',
            model      : 'orbita-lite',
            complexity : 1,
            reason     : 'complexidade 1 < 3: modelo econômico',
            costCents  : 3,
            output     : '[orbita-lite] Resposta simulada para uma tarefa de resumo com 36 caracteres.',
            masked     : { cpf: 0, email: 0 },
            budget     : { limitCents: 500, usedCents: 403, remainingCents: 97, warning: true },
          },
        },
      },
    },
    400 : responseRef('ValidationError'),
    ...globalErrorResponses,
    401 : responseRef('InvalidAccessToken'),
    403 : responseRef('BudgetNotConfigured'),
    404 : responseRef('NotFound'),
    429 : responseRef('BudgetExceeded'),
    504 : responseRef('ModelTimeout'),
  },
});

openApiRegistry.registerPath({
  method      : 'get',
  path        : '/ai/budgets',
  tags        : ['AI requests'],
  summary     : 'The monthly budget of each team of the user',
  description : 'For each team the user belongs to: the monthly limit, what the team spent this UTC month, what is left and whether the spending reached 80% of the limit. A team without a budget has a null limit and a null remainder, and its requests are refused. It only reads: it reserves nothing and writes nothing to the audit trail.',
  operationId : 'listTeamBudgets',
  security    : [{ [apiKeyAuth.name]: [], [bearerAuth.name]: [] }],
  responses   : {
    200: {
      description : 'The budgets of the teams of the user, by team name',
      content     : {
        'application/json': {
          schema  : teamBudgetsResponseSchema,
          example : {
            items: [
              { teamId: 'cm1234567890teamabcdefgh', teamName: 'Atendimento', limitCents: 500, usedCents: 403, remainingCents: 97, warning: true },
              { teamId: 'cm1234567890teamzyxwvuts', teamName: 'Jurídico', limitCents: null, usedCents: 0, remainingCents: null, warning: false },
            ],
          },
        },
      },
    },
    ...globalErrorResponses,
    401: responseRef('InvalidAccessToken'),
  },
});
