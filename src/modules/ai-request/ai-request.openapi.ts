import { apiKeyAuth, bearerAuth, openApiRegistry } from '@docs/openapi/registry';
import { globalErrorResponses, responseRef } from '@docs/openapi/responses';
import { createAiRequestSchema, aiRequestResponseSchema } from './schemas';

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
  description : 'The gateway chooses the model for each request from the task type and the size of the input, and answers with the model, the reason and the simulated cost in cents. The cost is reserved in the monthly budget of the team before the model is called; a request that would pass the limit is refused, and the response warns from 80% of the limit on. The user must belong to the team; a team the user is not in answers 404, whether or not it exists.',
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
            reason     : 'complexity 1 < 3: economic model',
            costCents  : 3,
            output     : '[orbita-lite] Simulated answer for a summarize task over 36 characters.',
            budget     : { limitCents: 500, usedCents: 403, remainingCents: 97, warning: true },
          },
        },
      },
    },
    400 : responseRef('ValidationError'),
    ...globalErrorResponses,
    401 : responseRef('InvalidAccessToken'),
    403 : responseRef('ForbiddenOrNoBudget'),
    404 : responseRef('NotFound'),
    429 : responseRef('BudgetExceeded'),
    504 : responseRef('ModelTimeout'),
  },
});
