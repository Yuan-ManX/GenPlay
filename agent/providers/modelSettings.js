// Resolve one profile at a time. Never send an existing key to a new endpoint
// just because the endpoint variable changed.
export function modelSettings(env = process.env) {
  const custom = Boolean(env.GENPLAY_MODEL_KEY || env.GENPLAY_MODEL_URL || env.GENPLAY_MODEL);
  // A shared shell can contain credentials intended for an unrelated project.
  const legacy = !custom && env.GENPLAY_USE_LEGACY_MODEL === '1';
  const apiKey = legacy ? env.OPENAI_API_KEY : env.GENPLAY_MODEL_KEY;
  const baseURL = legacy ? env.OPENAI_BASE_URL : env.GENPLAY_MODEL_URL;
  const model = legacy ? env.OPENAI_MODEL : env.GENPLAY_MODEL;
  return {
    apiKey: apiKey || '',
    baseURL: (baseURL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: model || 'gpt-4o-mini',
  };
}
