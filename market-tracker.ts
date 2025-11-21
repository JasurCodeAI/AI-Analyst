import { ChangeDetectionStrategy, Component, signal, WritableSignal } from '@angular/core';
import { CommonModule } from '@angular/common';

// --- API CONFIGURATION (Keep empty) ---
const API_KEY = "";
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${API_KEY}`;

// Interface for storing the LLM's analysis data
interface AnalysisResult {
  text: string;
  sources: { uri: string, title: string }[];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="min-h-screen bg-gray-50 flex flex-col items-center p-4 sm:p-8 font-sans">
      
      <!-- Header and Description -->
      <header class="text-center mb-8 max-w-2xl">
        <h1 class="text-4xl sm:text-5xl font-extrabold text-gray-900 mb-2">
          Market Indicator (AI Analyst)
        </h1>
        <p class="text-lg text-gray-600">
          Enter a stock ticker or cryptocurrency name to get a real-time analysis.
        </p>
        <p class="text-sm text-gray-500 mt-2">
            Uses Google Search for up-to-date data grounding.
        </p>
      </header>

      <!-- Main Input Panel -->
      <div class="bg-white p-6 sm:p-8 rounded-xl shadow-2xl w-full max-w-xl">
        <div class="flex flex-col sm:flex-row gap-4">
          <!-- Input Field -->
          <input
            #queryInput
            [value]="querySignal()"
            (input)="querySignal.set(queryInput.value)"
            (keyup.enter)="analyzeMarket(queryInput.value)"
            type="text"
            placeholder="e.g.: Tesla stock, Bitcoin price, Apple earnings"
            class="flex-grow p-3 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 text-gray-800 transition duration-150 ease-in-out"
            [disabled]="isLoading()"
          />
          <!-- Analysis Button -->
          <button
            (click)="analyzeMarket(queryInput.value)"
            [disabled]="isLoading() || !querySignal()"
            class="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-6 rounded-lg shadow-md transition duration-200 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {{ isLoading() ? 'Analyzing...' : 'Get Analysis' }}
          </button>
        </div>
      </div>

      <!-- Results Output Section -->
      <section class="mt-8 w-full max-w-xl">
        
        <!-- Loading/Error Message -->
        @if (errorSignal()) {
          <div class="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-xl relative mb-6" role="alert">
            <strong class="font-bold">Error:</strong>
            <span class="block sm:inline ml-2">{{ errorSignal() }}</span>
          </div>
        } 
        
        @if (analysisResult().text) {
          <!-- Result Card -->
          <div class="bg-white p-6 sm:p-8 rounded-xl shadow-2xl transition-opacity duration-500">
            <h2 class="text-2xl font-bold text-gray-900 mb-4 border-b pb-2">AI Market Analysis</h2>
            
            <!-- AI Result Text -->
            <div class="analysis-output space-y-4">
              <p class="text-gray-700 whitespace-pre-wrap">{{ analysisResult().text }}</p>
            </div>

            <!-- Sources -->
            @if (analysisResult().sources.length > 0) {
              <div class="mt-6 pt-4 border-t border-gray-200">
                <h3 class="text-sm font-semibold text-gray-600 mb-2">Sources (Grounding):</h3>
                <ul class="list-disc list-inside space-y-1">
                  @for (source of analysisResult().sources; track source.uri) {
                    <li>
                      <a [href]="source.uri" target="_blank" class="text-blue-500 hover:text-blue-700 text-sm truncate block" title="{{ source.title }}">
                        {{ source.title }}
                      </a>
                    </li>
                  }
                </ul>
              </div>
            }
          </div>
        } @else if (isLoading()) {
          <!-- Loading Indicator (Spinner) -->
          <div class="flex justify-center items-center h-48">
            <div class="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
          </div>
        }
      </section>

    </div>
  `,
  styles: [`
    /* For correctly truncating long links */
    .truncate {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  // Signals for managing application state
  querySignal: WritableSignal<string> = signal('');
  isLoading: WritableSignal<boolean> = signal(false);
  errorSignal: WritableSignal<string | null> = signal(null);
  analysisResult: WritableSignal<AnalysisResult> = signal({ text: '', sources: [] });

  constructor() {}

  /**
   * Executes the LLM API request for market analysis.
   * Uses Google Search API for current, grounded data.
   * @param query - The stock ticker or name entered by the user.
   */
  async analyzeMarket(query: string) {
    if (!query || this.isLoading()) return;

    this.isLoading.set(true);
    this.errorSignal.set(null);
    this.analysisResult.set({ text: '', sources: [] }); // Clear previous result

    try {
      // 1. System instruction defining the LLM's role
      const systemPrompt = "Act as a world-class financial analyst. Provide a concise, single-paragraph summary of the current market performance and recent key news for the queried asset. Use data from the search results to ground your answer.";
      
      // 2. User query
      const userQuery = `Find the latest real-time stock/crypto price and news for: ${query}. Summarize key findings.`;

      const payload = {
        contents: [{ parts: [{ text: userQuery }] }],
        tools: [{ "google_search": {} }], // Tool for fetching up-to-date information
        systemInstruction: {
          parts: [{ text: systemPrompt }]
        },
      };

      // 3. Execute API call with exponential backoff
      const response = await this.fetchWithRetry(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      if (!response.ok) {
        throw new Error(`API returned status ${response.status}`);
      }

      const result = await response.json();
      const candidate = result.candidates?.[0];

      if (candidate && candidate.content?.parts?.[0]?.text) {
        // Extract text
        const text = candidate.content.parts[0].text;
        
        // Extract sources (citations)
        let sources: { uri: string, title: string }[] = [];
        const groundingMetadata = candidate.groundingMetadata;
        if (groundingMetadata && groundingMetadata.groundingAttributions) {
            sources = groundingMetadata.groundingAttributions
                .map((attribution: any) => ({
                    uri: attribution.web?.uri,
                    title: attribution.web?.title,
                }))
                .filter(source => source.uri && source.title);
        }

        this.analysisResult.set({ text, sources });

      } else {
        this.errorSignal.set("Failed to get analysis. Please try a different query.");
      }

    } catch (error) {
      console.error("Fetch error:", error);
      this.errorSignal.set(`Unexpected Error: ${error instanceof Error ? error.message : 'Check connection or query.'}`);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Helper function for executing requests with exponential backoff (retry logic).
   */
  private async fetchWithRetry(url: string, options: RequestInit, maxRetries = 5): Promise<Response> {
    for (let i = 0; i < maxRetries; i++) {
        try {
            const response = await fetch(url, options);
            if (response.status !== 429) { // Do not retry if not a rate limit error
                return response;
            }
            // Log for internal debugging, but not as console error for user
        } catch (error) {
            // Log for internal debugging
        }
        
        // Exponential backoff: 2^i * 1000 ms
        const delay = Math.pow(2, i) * 1000;
        await new Promise(resolve => setTimeout(resolve, delay));
    }
    throw new Error('API request failed after multiple retries.');
  }
}