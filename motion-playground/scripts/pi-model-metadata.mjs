import { pathToFileURL } from 'node:url';

// Run inside the installed Pi SDK; only return public model and auth-presence fields.
const { ModelRuntime } = await import(pathToFileURL(process.argv[2]).href);
const runtime = await ModelRuntime.create({ refreshOnCreate: false, allowModelNetwork: false, signal: AbortSignal.timeout(10000) });
const credentials = await runtime.listCredentials({ signal: AbortSignal.timeout(5000) });
const providers = runtime.getProviders().map(provider => ({
  id: provider.id, name: provider.name || provider.id,
  configured: credentials.some(info => info.providerId === provider.id) || runtime.getProviderAuthStatus(provider.id)?.configured === true,
  oauth: !!provider.auth?.oauth, apiKey: !!provider.auth?.apiKey,
}));
const models = runtime.getModels().map(model => ({
  id: model.id, provider: model.provider, name: model.name || model.id,
  supportsImages: model.input?.includes('image'), contextWindow: model.contextWindow,
  configured: providers.find(provider => provider.id === model.provider)?.configured ?? false,
}));
process.stdout.write('OVERLAY_PI_METADATA:' + JSON.stringify({ providers, models }) + '\n');
