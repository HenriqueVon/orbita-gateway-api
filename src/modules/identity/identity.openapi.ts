import { apiKeyAuth, bearerAuth, openApiRegistry } from '@docs/openapi/registry';
import { globalErrorResponses, responseRef } from '@docs/openapi/responses';
import { loginSchema, refreshTokenSchema, tokenResponseSchema, meResponseSchema } from './schemas';

const loginInput = openApiRegistry.register('LoginInput', loginSchema);
const refreshTokenInput = openApiRegistry.register('RefreshTokenInput', refreshTokenSchema);

// Synthetic values: no real account, token or secret
const tokenExample = {
  accessToken  : 'eyJhbGciOiJIUzI1NiJ9.example.signature',
  tokenType    : 'Bearer',
  expiresIn    : 900,
  refreshToken : 'cm1234567890abcdefghijkl.example-refresh-secret',
};

const refreshTokenExample = { refreshToken: tokenExample.refreshToken };

const refreshTokenBody = {
  required : true,
  content  : {
    'application/json': {
      schema  : refreshTokenInput,
      example : refreshTokenExample,
    },
  },
};

const tokenResponse = (description: string) => ({
  description,
  content: {
    'application/json': {
      schema  : tokenResponseSchema,
      example : tokenExample,
    },
  },
});

openApiRegistry.registerPath({
  method      : 'post',
  path        : '/auth/login',
  tags        : ['Authentication'],
  summary     : 'Sign in with email and password',
  description : 'Creates a session. Five failed logins for one email in 15 minutes block that email until the window ends.',
  operationId : 'login',
  request     : {
    body: {
      required : true,
      content  : {
        'application/json': {
          schema  : loginInput,
          example : { email: 'ana@example.com', password: 'replace-with-the-password' },
        },
      },
    },
  },
  responses: {
    200 : tokenResponse('Signed in: an access token and the refresh token of the new session'),
    400 : responseRef('ValidationError'),
    ...globalErrorResponses,
    401 : responseRef('InvalidCredentials'),
    429 : responseRef('TooManyRequests'),
  },
});

openApiRegistry.registerPath({
  method      : 'post',
  path        : '/auth/refresh',
  tags        : ['Authentication'],
  summary     : 'Renew the tokens',
  description : 'Answers a new refresh token; the one sent stops working. Sending a replaced refresh token again ends the session.',
  operationId : 'refreshToken',
  request     : {
    body: refreshTokenBody,
  },
  responses: {
    200 : tokenResponse('New tokens of the same session'),
    400 : responseRef('ValidationError'),
    ...globalErrorResponses,
    401 : responseRef('InvalidRefreshToken'),
  },
});

openApiRegistry.registerPath({
  method      : 'post',
  path        : '/auth/logout',
  tags        : ['Authentication'],
  summary     : 'Sign out',
  description : 'Ends the whole session of the refresh token, also a token that was already replaced. Always 204, so the caller cannot learn whether the session existed.',
  operationId : 'logout',
  request     : {
    body: refreshTokenBody,
  },
  responses: {
    204 : { description: 'Signed out' },
    400 : responseRef('ValidationError'),
    ...globalErrorResponses,
  },
});

openApiRegistry.registerPath({
  method      : 'post',
  path        : '/auth/logout-all',
  tags        : ['Authentication'],
  summary     : 'Sign out of every session',
  description : 'Ends every session of the user. Only the current refresh token of an active session is accepted.',
  operationId : 'logoutAll',
  request     : {
    body: refreshTokenBody,
  },
  responses: {
    204 : { description: 'Every session of the user ended' },
    400 : responseRef('ValidationError'),
    ...globalErrorResponses,
    401 : responseRef('InvalidRefreshToken'),
  },
});

openApiRegistry.registerPath({
  method      : 'get',
  path        : '/auth/me',
  tags        : ['Authentication'],
  summary     : 'The signed-in user',
  description : 'The user of the access token, its tenant and its teams.',
  operationId : 'getMe',
  security    : [{ [apiKeyAuth.name]: [], [bearerAuth.name]: [] }],
  responses   : {
    200: {
      description : 'The signed-in user',
      content     : {
        'application/json': {
          schema  : meResponseSchema,
          example : {
            id     : 'cm1234567890abcdefghijkl',
            name   : 'Ana Example',
            email  : 'ana@example.com',
            role   : 'TENANT_ADMIN',
            tenant : { id: 'cm1234567890tenantabcdef', name: 'Example Tenant' },
            teams  : [{ id: 'cm1234567890teamabcdefgh', name: 'Example Team' }],
          },
        },
      },
    },
    ...globalErrorResponses,
    401: responseRef('InvalidAccessToken'),
  },
});
