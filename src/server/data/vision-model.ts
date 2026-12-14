import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import type { Provider } from "../../shared/api.js";
import { type Secret, secretFrom, storedSecret } from "./secret.js";

export interface Question<S extends z.ZodType> {
  system: string;
  images: Buffer[];
  text: string;
  answer: S;
}

export interface VisionModel {
  name: string;
  isLocal: boolean;
  ask<S extends z.ZodType>(question: Question<S>): Promise<z.infer<S>>;
}

const maxAnswerTokens = 4000;
const localHosts = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function isLocalUrl(url: string): boolean {
  return localHosts.has(new URL(url).hostname);
}

export function visionModel(
  provider: Provider,
  storedKey: () => Promise<string | null>,
): VisionModel {
  if (provider.type === "anthropic") {
    return anthropicModel(
      provider.model,
      provider.keyCommand
        ? secretFrom(provider.keyCommand)
        : storedSecret(
            storedKey,
            "There is no Anthropic key. Enter it in Model settings",
          ),
    );
  }
  return openAiCompatibleModel(
    provider.baseUrl,
    provider.model,
    provider.keyCommand ? secretFrom(provider.keyCommand) : storedKey,
  );
}

function hasServerSideFallback(model: string): boolean {
  return /^claude-(opus-5|fable-5|sonnet-5-5)/.test(model);
}

function anthropicModel(model: string, key: Secret): VisionModel {
  return {
    name: model,
    isLocal: false,
    async ask({ system, images, text, answer }) {
      const client = new Anthropic({ apiKey: await key() });
      const response = await client.beta.messages.parse({
        model,
        max_tokens: maxAnswerTokens,
        ...(hasServerSideFallback(model)
          ? {
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default" as const,
            }
          : {}),
        system,
        output_config: { effort: "low", format: betaZodOutputFormat(answer) },
        messages: [
          {
            role: "user",
            content: [
              ...images.map((image) => ({
                type: "image" as const,
                source: {
                  type: "base64" as const,
                  media_type: "image/jpeg" as const,
                  data: image.toString("base64"),
                },
              })),
              { type: "text" as const, text },
            ],
          },
        ],
      });
      if (response.parsed_output === null) {
        throw new Error(
          `${model} gave no answer (${response.stop_reason}). Try again.`,
        );
      }
      return response.parsed_output;
    },
  };
}

const chatResponseSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string() }) }))
    .min(1),
});

export function parseAnswer<S extends z.ZodType>(
  content: string,
  answer: S,
): z.infer<S> {
  const json = content
    .trim()
    .replace(/^```(?:json)?\s*/, "")
    .replace(/\s*```$/, "");
  return answer.parse(JSON.parse(json));
}

function openAiCompatibleModel(
  baseUrl: string,
  model: string,
  key: () => Promise<string | null>,
): VisionModel {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
  return {
    name: model,
    isLocal: isLocalUrl(baseUrl),
    async ask({ system, images, text, answer }) {
      const token = await key();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          model,
          max_tokens: maxAnswerTokens,
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: [
                ...images.map((image) => ({
                  type: "image_url",
                  image_url: {
                    url: `data:image/jpeg;base64,${image.toString("base64")}`,
                  },
                })),
                { type: "text", text },
              ],
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "answer",
              strict: true,
              schema: z.toJSONSchema(answer),
            },
          },
        }),
      });
      if (!response.ok) {
        throw new Error(
          `${model} at ${baseUrl} answered ${response.status}: ${(await response.text()).slice(0, 200)}. Check the model settings.`,
        );
      }
      const { choices } = chatResponseSchema.parse(await response.json());
      return parseAnswer(choices[0]?.message.content ?? "", answer);
    },
  };
}
