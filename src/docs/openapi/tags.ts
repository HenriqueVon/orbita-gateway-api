export type OpenApiTag = {
  name: string;
  description?: string;
};

// One tag per module, the plural title of the resource. Every tag must be used by an operation.
export const openApiTags: OpenApiTag[] = [
  {
    name        : 'Authentication',
    description : 'Sessions of the users: sign in, renew the tokens, sign out, and who is signed in',
  },
  {
    name        : 'AI requests',
    description : 'Requests to the gateway, which chooses the model for each one',
  },
  {
    name        : 'Audit logs',
    description : 'The trail of the requests of a tenant, read by its administrators',
  },
];
