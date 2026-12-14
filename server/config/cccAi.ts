/**
 * AI helpers for the CCC module, using the Anthropic API.
 *
 * Optional: everything here needs ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN)
 * in the server environment. Without it, `cccAiEnabled()` is false and the
 * CCC screens fall back to the manual tools (template minutes, heading index,
 * human review of submissions).
 *
 * The active bylaws text goes in a cached system block, so repeated checks
 * against the same edition reuse it.
 */

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { BylawChapter, BylawDocument } from "./cccEngine";
import type { ValidationVerdict } from "./cccEngine";
import type { RuleCheck } from "@shared/ccc/voteRules";

const MODEL = "claude-opus-5-5";
// Fallback routing when the model declines a request (refusal stop reason).
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export function cccAiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export class CccAiError extends Error {}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!cccAiEnabled()) {
    throw new CccAiError("AI is not configured. Ask the administrator to set ANTHROPIC_API_KEY on the server.");
  }
  client ??= new Anthropic();
  return client;
}

function bylawsSystem(doc: BylawDocument, role: string) {
  return [
    { type: "text" as const, text: role },
    {
      type: "text" as const,
      text: `<bylaws title="${doc.title}" edition="${doc.edition}">\n${doc.textContent}\n</bylaws>`,
      cache_control: { type: "ephemeral" as const },
    },
  ];
}

async function run<T extends z.ZodType>(opts: {
  system: Anthropic.Beta.BetaTextBlockParam[];
  prompt: string;
  schema: T;
  effort: "low" | "medium" | "high";
}): Promise<z.infer<T>> {
  const stream = getClient().beta.messages.stream({
    model: MODEL,
    max_tokens: 32000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: opts.effort, format: zodOutputFormat(opts.schema) },
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
  } as Parameters<Anthropic["beta"]["messages"]["stream"]>[0]);

  let message: Anthropic.Beta.BetaMessage;
  try {
    message = await stream.finalMessage();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new CccAiError("The server's Anthropic API key was rejected.");
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new CccAiError("The AI service is busy. Try again in a minute.");
    }
    if (err instanceof Anthropic.APIError) {
      throw new CccAiError(`The AI service returned an error (${err.status ?? "network"}).`);
    }
    throw err;
  }

  if (message.stop_reason === "refusal") {
    throw new CccAiError("The AI declined this request. Review it by hand instead.");
  }
  if (message.stop_reason === "max_tokens") {
    throw new CccAiError("The AI answer was cut off. Try a shorter submission.");
  }
  const text = message.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("");
  const parsed = opts.schema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new CccAiError("The AI answer was not in the expected format.");
  return parsed.data;
}

// ── Validate a submission against the bylaws ─────────────────────────────

const CheckSchema = z.object({
  clause: z.string().describe("Bylaws clause number, e.g. 'Bylaws 8.4.5(b)'"),
  requirement: z.string().describe("What the clause requires, in one sentence"),
  status: z.enum(["pass", "fail", "unclear"]),
  finding: z.string().describe("What the submission does against that requirement"),
});

const VerdictSchema = z.object({
  verdict: z.enum(["valid", "invalid", "needs_review"]),
  summary: z.string().describe("Two or three sentences for the committee"),
  checks: z.array(CheckSchema),
});

export async function validateSubmission(input: {
  bylaw: BylawDocument;
  itemType: string;
  title: string;
  text: string;
}): Promise<{ verdict: ValidationVerdict; summary: string; checks: RuleCheck[] }> {
  return run({
    system: bylawsSystem(
      input.bylaw,
      "You are the Constitution Credential Committee (CCC) of the Medical Students' Association of Pakistan. " +
        "You check submissions against the bylaws below and nothing else. Cite the exact clause for every check. " +
        "Mark a check 'unclear' when the bylaws or the submission do not settle it, rather than guessing. " +
        "Verdict: 'valid' only when every relevant check passes; 'invalid' when any check clearly fails; otherwise 'needs_review'."
    ),
    prompt: `Check this ${input.itemType} against the bylaws.\n\nTitle: ${input.title || "(untitled)"}\n\n<submission>\n${input.text}\n</submission>`,
    schema: VerdictSchema,
    effort: "high",
  });
}

// ── Ask the bylaws ───────────────────────────────────────────────────────

const AnswerSchema = z.object({
  answer: z.string().describe("Plain-language answer, citing clause numbers inline"),
  clauses: z.array(z.string()).describe("Clause numbers relied on"),
  found: z.boolean().describe("False when the bylaws do not answer the question"),
});

export async function askBylaws(bylaw: BylawDocument, question: string) {
  return run({
    system: bylawsSystem(
      bylaw,
      "You answer questions about the bylaws below for MSA Pakistan officials. Answer only from the text, " +
        "cite clause numbers, and say plainly when the bylaws do not cover the question."
    ),
    prompt: question,
    schema: AnswerSchema,
    effort: "medium",
  });
}

// ── Index chapters and articles ──────────────────────────────────────────

const StructureSchema = z.object({
  chapters: z.array(
    z.object({
      part: z.string().describe("'Constitution' or 'Bylaws'"),
      number: z.string(),
      title: z.string(),
      articles: z.array(z.string()).describe("'<number> <short heading>' for each article"),
    })
  ),
});

export async function indexBylaws(bylaw: BylawDocument): Promise<BylawChapter[]> {
  const out = await run({
    system: bylawsSystem(bylaw, "You build a table of contents for the document below."),
    prompt: "List every chapter with its articles, in document order.",
    schema: StructureSchema,
    effort: "low",
  });
  return out.chapters;
}

// ── Draft minutes ────────────────────────────────────────────────────────

const MinutesSchema = z.object({
  markdown: z.string().describe("The full minutes in Markdown"),
});

export async function draftMinutes(facts: string, bylaw: BylawDocument | null): Promise<string> {
  const system = bylaw
    ? bylawsSystem(bylaw, "You are the secretary of the MSA Pakistan National General Assembly.")
    : [{ type: "text" as const, text: "You are the secretary of the MSA Pakistan National General Assembly." }];
  const out = await run({
    system,
    prompt:
      "Write formal minutes from these records only. Do not invent attendance, speakers or results; " +
      "write 'not recorded' where a fact is missing. Use numbered sections: session and quorum, agenda, roll call and attendance, " +
      "elections, plenary motions, CCC validations, close.\n\n<records>\n" +
      facts +
      "\n</records>",
    schema: MinutesSchema,
    effort: "medium",
  });
  return out.markdown;
}
