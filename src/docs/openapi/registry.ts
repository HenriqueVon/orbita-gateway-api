import { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';

export const openApiRegistry = new OpenAPIRegistry();

export const apiKeyAuth = openApiRegistry.registerComponent(
  'securitySchemes',
  'ApiKeyAuth',
  {
    type : 'apiKey',
    in   : 'header',
    name : 'x-api-key',
  }
);

// The access token of a signed-in user (POST /auth/login), sent with the API key
export const bearerAuth = openApiRegistry.registerComponent(
  'securitySchemes',
  'BearerAuth',
  {
    type         : 'http',
    scheme       : 'bearer',
    bearerFormat : 'JWT',
  }
);
