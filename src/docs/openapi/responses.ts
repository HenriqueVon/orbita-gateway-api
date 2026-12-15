import { openApiRegistry } from './registry';
import {
  appErrorResponseSchema,
  validationErrorResponseSchema,
  internalErrorResponseSchema,
} from '@shared/schemas/error-response.schema';

type ResponseName =
  | 'ValidationError'
  | 'Unauthorized'
  | 'NotFound'
  | 'Conflict'
  | 'PayloadTooLarge'
  | 'TooManyRequests'
  | 'InvalidCredentials'
  | 'InvalidRefreshToken'
  | 'InvalidAccessToken'
  | 'BudgetNotConfigured'
  | 'InsufficientRole'
  | 'BudgetExceeded'
  | 'ModelTimeout'
  | 'InternalError';

openApiRegistry.register('AppErrorResponse', appErrorResponseSchema);
openApiRegistry.register('ValidationErrorResponse', validationErrorResponseSchema);
openApiRegistry.register('InternalErrorResponse', internalErrorResponseSchema);

type SchemaReference = { $ref: string };

const schemaRef = (name: string): SchemaReference => ({ $ref: `#/components/schemas/${name}` });

// Set by requestIdMiddleware on every response, success or error (see shared/http/middlewares/request-id.middleware.ts).
// It is documented on the shared error responses; the description of the document says that the success responses
// carry it too, so that each operation does not repeat it.
export const requestIdHeader = {
  'x-request-id': {
    description : 'Id of the request in the logs of this API. It is the API Gateway request id, the x-request-id sent by the caller (letters, digits, dot, underscore and hyphen, up to 100 characters) or a new UUID.',
    schema      : { type: 'string' as const },
  },
};

function registerJsonResponse(
  name: ResponseName,
  description: string,
  schema: SchemaReference | { oneOf: SchemaReference[] }
) {
  openApiRegistry.registerComponent('responses', name, {
    description,
    headers : requestIdHeader,
    content : {
      'application/json': { schema },
    },
  });
}

registerJsonResponse(
  'ValidationError',
  'Request validation failed (ValidationErrorResponse) or the JSON body is malformed (AppErrorResponse with code BAD_REQUEST)',
  { oneOf: [schemaRef('ValidationErrorResponse'), schemaRef('AppErrorResponse')] }
);

registerJsonResponse(
  'Unauthorized',
  'Missing or invalid x-api-key header (code UNAUTHORIZED)',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'NotFound',
  'Resource not found',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'Conflict',
  'A resource with the same unique values already exists, or the operation conflicts with related records.',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'PayloadTooLarge',
  'The JSON body is larger than the limit of the body parser',
  schemaRef('AppErrorResponse')
);

openApiRegistry.registerComponent('responses', 'TooManyRequests', {
  description : 'Too many failed logins for this email (code RATE_LIMITED). Retry-After says when to try again.',
  headers     : {
    ...requestIdHeader,
    'Retry-After': {
      description : 'Seconds until a new attempt is accepted',
      schema      : { type: 'integer' as const },
    },
  },
  content: {
    'application/json': { schema: schemaRef('AppErrorResponse') },
  },
});

registerJsonResponse(
  'InvalidCredentials',
  'Missing or invalid x-api-key header (code UNAUTHORIZED), or a wrong email or password (code AUTH_INVALID_CREDENTIALS). The response does not say which.',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'InvalidRefreshToken',
  'Missing or invalid x-api-key header (code UNAUTHORIZED), an unknown or malformed refresh token (code AUTH_TOKEN_INVALID), or a session that ended (code AUTH_SESSION_REVOKED). Using a refresh token that was already replaced ends its session.',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'InvalidAccessToken',
  'Missing or invalid x-api-key header (code UNAUTHORIZED), an expired access token (code AUTH_TOKEN_EXPIRED: refresh and retry), an invalid one (code AUTH_TOKEN_INVALID), or a session that ended (code AUTH_SESSION_REVOKED).',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'BudgetNotConfigured',
  'The team has no budget (code BUDGET_NOT_CONFIGURED): its requests are refused until it gets one.',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'InsufficientRole',
  'The user is not an administrator of the tenant (code INSUFFICIENT_ROLE).',
  schemaRef('AppErrorResponse')
);

openApiRegistry.registerComponent('responses', 'BudgetExceeded', {
  description : 'The request would pass the monthly limit of the team (code BUDGET_EXCEEDED). Nothing was charged. Retry-After says when the next UTC month starts.',
  headers     : {
    ...requestIdHeader,
    'Retry-After': {
      description : 'Seconds until the next UTC month, when the budget starts again',
      schema      : { type: 'integer' as const },
    },
  },
  content: {
    'application/json': { schema: schemaRef('AppErrorResponse') },
  },
});

registerJsonResponse(
  'ModelTimeout',
  'The model did not answer in time (code MODEL_TIMEOUT). The budget reservation of the request was released, so nothing was charged.',
  schemaRef('AppErrorResponse')
);

registerJsonResponse(
  'InternalError',
  'Unexpected error',
  schemaRef('InternalErrorResponse')
);

export const responseRef = (name: ResponseName) => ({ $ref: `#/components/responses/${name}` });

// Responses that every endpoint can return, produced by the global middlewares. There is no global 403: a wrong API key is a 401
export const globalErrorResponses = {
  401 : responseRef('Unauthorized'),
  413 : responseRef('PayloadTooLarge'),
  500 : responseRef('InternalError'),
};
