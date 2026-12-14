// Register one repository per module (import { container } from 'tsyringe'):
//   container.registerSingleton<I<Module>Repository>(<MODULE>_REPOSITORY, <Module>Repository);
// Controllers and use cases are not registered: tsyringe resolves them by class.

