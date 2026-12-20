// Resolve one profile at a time. Never send an existing key to a new endpoint
// just because the endpoint variable changed.
export function modelSettings(env = process.env) {
  const custom = Boolean(env.GENPLAY_MODEL_KEY || env.GENPLAY_MODEL_URL || env.GENPLAY_MODEL);
  const apiKey = custom ? env.GENPLAY_MODEL_KEY : env.OPENAI_API_KEY;
  const baseURL = custom ? env.GENPLAY_MODEL_URL : env.OPENAI_BASE_URL;
  const model = custom ? env.GENPLAY_MODEL : env.OPENAI_MODEL;
  return {
    apiKey: apiKey || '',
    baseURL: (baseURL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: model || 'gpt-4o-mini',
  };
}
