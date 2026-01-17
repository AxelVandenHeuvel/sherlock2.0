// Supabase Edge Function: verify-claim
// Orchestrates fact-checking using LangChain, Tavily, and GPT-4o with semantic caching

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { ChatOpenAI, OpenAIEmbeddings } from "npm:@langchain/openai@0.3";
import { TavilySearchResults } from "npm:@langchain/community@0.3/tools/tavily_search";
import { z } from "npm:zod@3";

// Environment variables (stored as Supabase Secrets)
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY")!;
const TAVILY_API_KEY = Deno.env.get("TAVILY_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Initialize Supabase client with service role for database operations
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// Initialize OpenAI Embeddings (text-embedding-3-small)
const embeddings = new OpenAIEmbeddings({
  openAIApiKey: OPENAI_API_KEY,
  modelName: "text-embedding-3-small",
});

// Initialize Tavily Search Tool
const tavilySearch = new TavilySearchResults({
  apiKey: TAVILY_API_KEY,
  maxResults: 5,
  // @ts-ignore - Tavily types may not include all options
  searchDepth: "advanced",
  includeAnswer: true,
});

// Initialize GPT-4o for reasoning
const llm = new ChatOpenAI({
  openAIApiKey: OPENAI_API_KEY,
  modelName: "gpt-4o",
  temperature: 0,
});

// Verification result schema
const VerificationResultSchema = z.object({
  status: z.enum(["true", "false", "misleading", "unverifiable"]),
  summary: z
    .string()
    .describe("A clear, concise explanation of the verdict with key evidence"),
  sources: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      snippet: z.string().optional(),
    })
  ),
});

type VerificationResult = z.infer<typeof VerificationResultSchema>;

// Cognitive Verifier System Prompt
const SYSTEM_PROMPT = `You are a rigorous fact-checker called "Sherlock". Your task is to verify claims using provided evidence.

## Analysis Framework

1. **Claim Decomposition**: Break the claim into verifiable components
2. **Evidence Extraction**: Identify relevant facts from the search results
3. **Source Evaluation**: Assess source credibility and recency
4. **Logical Analysis**: Check for logical fallacies or misleading framing
5. **Verdict Determination**: Reach a conclusion based on evidence

## Verdict Categories

- **true**: The claim is factually accurate and well-supported by credible evidence
- **false**: The claim is factually incorrect or contradicted by credible evidence
- **misleading**: The claim contains some truth but is presented in a deceptive or out-of-context manner
- **unverifiable**: Insufficient evidence exists to verify or refute the claim

## Response Requirements

1. Provide a clear, balanced summary explaining your verdict
2. Cite specific evidence from the sources
3. Acknowledge any limitations or uncertainties
4. Be objective and avoid political bias

You MUST respond with a valid JSON object matching this schema:
{
  "status": "true" | "false" | "misleading" | "unverifiable",
  "summary": "string - your explanation with evidence",
  "sources": [{ "title": "string", "url": "string", "snippet": "string (optional)" }]
}`;

// CORS headers
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const startTime = Date.now();

  try {
    // Verify authentication
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Get user from JWT
    const token = authHeader.replace("Bearer ", "");
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(token);

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Invalid or expired token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Parse request body
    const { claim, sourceUrl } = await req.json();

    if (!claim || typeof claim !== "string") {
      return new Response(
        JSON.stringify({ error: "Missing or invalid claim" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const trimmedClaim = claim.trim();
    if (trimmedClaim.length < 10) {
      return new Response(
        JSON.stringify({ error: "Claim too short (minimum 10 characters)" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (trimmedClaim.length > 1000) {
      return new Response(
        JSON.stringify({ error: "Claim too long (maximum 1000 characters)" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    console.log(`Processing claim: "${trimmedClaim.substring(0, 100)}..."`);

    // Step 1: Generate embedding for semantic cache lookup
    const claimEmbedding = await embeddings.embedQuery(trimmedClaim);

    // Step 2: Check semantic cache for similar claims
    const { data: cachedResults, error: cacheError } = await supabase.rpc(
      "match_fact_checks",
      {
        query_embedding: claimEmbedding,
        match_threshold: 0.92, // High threshold for near-exact matches
        match_count: 1,
      }
    );

    if (!cacheError && cachedResults && cachedResults.length > 0) {
      const cached = cachedResults[0];
      console.log(`Cache hit! Similarity: ${cached.similarity}`);

      const processingTimeMs = Date.now() - startTime;

      return new Response(
        JSON.stringify({
          status: cached.status,
          summary: cached.summary,
          sources: cached.sources,
          cached: true,
          processingTimeMs,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    console.log("Cache miss - performing full verification");

    // Step 3: Search for evidence using Tavily
    let searchResults: string;
    try {
      searchResults = await tavilySearch.invoke(trimmedClaim);
    } catch (searchError) {
      console.error("Tavily search error:", searchError);
      searchResults = "No search results available due to an error.";
    }

    // Step 4: Use GPT-4o to analyze the claim
    const llmWithStructuredOutput = llm.withStructuredOutput(
      VerificationResultSchema,
      {
        name: "fact_check_verdict",
      }
    );

    const userPrompt = `## Claim to Verify
"${trimmedClaim}"

## Search Results (Evidence)
${searchResults}

## Instructions
Analyze the claim against the evidence provided. Follow the Cognitive Verifier framework to reach a verdict. Respond with a JSON object containing your verdict, summary, and sources.`;

    const result = await llmWithStructuredOutput.invoke([
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ]);

    const processingTimeMs = Date.now() - startTime;

    // Step 5: Store result in database for caching
    const { error: insertError } = await supabase.from("fact_checks").insert({
      user_id: user.id,
      claim: trimmedClaim,
      claim_embedding: claimEmbedding,
      status: result.status,
      summary: result.summary,
      sources: result.sources,
      source_url: sourceUrl,
      processing_time_ms: processingTimeMs,
      model_used: "gpt-4o",
      cached: false,
    });

    if (insertError) {
      console.error("Error storing fact check:", insertError);
      // Don't fail the request, just log the error
    }

    console.log(`Verification complete in ${processingTimeMs}ms`);

    return new Response(
      JSON.stringify({
        status: result.status,
        summary: result.summary,
        sources: result.sources,
        cached: false,
        processingTimeMs,
      } as VerificationResult & { cached: boolean; processingTimeMs: number }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Error processing request:", error);

    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Internal server error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
