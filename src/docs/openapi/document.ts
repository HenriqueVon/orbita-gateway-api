import './modules';
import { openApiTags } from './tags';
import { env } from '@config/env';

import {
  OpenApiGeneratorV3,
} from '@asteasolutions/zod-to-openapi';

import { apiKeyAuth, openApiRegistry } from './registry';

export function createOpenApiDocument() {
  const generator = new OpenApiGeneratorV3(
    openApiRegistry.definitions
  );

  return generator.generateDocument({
    openapi: '3.0.0',

    info: {
      title       : 'Órbita Gateway API',
      version     : '1.0.0',
      description : 'Órbita Gateway API documentation.\n\nEvery response, success or error, carries an `x-request-id` header with the id of the request in the logs of this API. A caller may send its own `x-request-id` (letters, digits, dot, underscore and hyphen, up to 100 characters) to correlate its logs; on AWS the API Gateway request id is used instead.\n\nAbove the throttle of the whole API (set in `serverless.yml`), API Gateway answers `429` before this API runs: that response is not produced by this API and carries neither its body nor its `x-request-id`.',
    },

    tags: openApiTags,

    servers: [
      {
        url         : `http://localhost:${env.app.port}/v1/api`,
        description : 'Local Development',
      },
    ],

    security: [
      {
        [apiKeyAuth.name]: [],
      },
    ],
  });
}
