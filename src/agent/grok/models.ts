import { chooseTextGrokModel } from "../grokProtocol";
import { explainXaiResult, xaiRequest } from "../xaiClient";
import { GROK_KEY_MISSING, canCallXai, resolveGrokLaunch } from "./config";

/**
 * GET /v1/models and pick a text Grok id.
 * Does not fetch when no key is available. Does not pin an id into the repo.
 */
export async function lookupGrokModel(args: {
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<{ model?: string; error?: string; fetched: boolean }> {
  const launch = await resolveGrokLaunch({ apiKey: args.apiKey });
  if (!canCallXai(launch.apiKey, launch.useHostKey)) {
    return { fetched: false, error: GROK_KEY_MISSING };
  }
  const result = await xaiRequest("/models", launch.apiKey ?? "", undefined, args.signal, launch.baseUrl, {
    useHostKey: launch.useHostKey,
  });
  const http = explainXaiResult(result, launch.apiKey ?? "");
  if (http) return { fetched: true, error: http };
  let payload: unknown;
  try {
    payload = JSON.parse(result.text) as unknown;
  } catch {
    return { fetched: true, error: "GET /v1/models was not JSON." };
  }
  const choice = chooseTextGrokModel(payload);
  if (!choice.model) return { fetched: true, error: choice.error ?? "No text model id." };
  return { fetched: true, model: choice.model };
}
