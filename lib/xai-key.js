// Vercel stores this key as xai_api_key. The code also reads XAI_API_KEY.
export function xaiApiKey(env = process.env) {
  return String((env && (env.XAI_API_KEY || env.xai_api_key)) || '').trim();
}
