export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type VerificationStatus = 'true' | 'false' | 'misleading' | 'unverifiable';

export interface Database {
  public: {
    Tables: {
      fact_checks: {
        Row: {
          id: string;
          created_at: string;
          updated_at: string;
          user_id: string | null;
          claim: string;
          claim_embedding: number[] | null;
          status: VerificationStatus;
          summary: string;
          sources: Json;
          source_url: string | null;
          processing_time_ms: number | null;
          model_used: string | null;
          cached: boolean;
        };
        Insert: {
          id?: string;
          created_at?: string;
          updated_at?: string;
          user_id?: string | null;
          claim: string;
          claim_embedding?: number[] | null;
          status: VerificationStatus;
          summary: string;
          sources: Json;
          source_url?: string | null;
          processing_time_ms?: number | null;
          model_used?: string | null;
          cached?: boolean;
        };
        Update: {
          id?: string;
          created_at?: string;
          updated_at?: string;
          user_id?: string | null;
          claim?: string;
          claim_embedding?: number[] | null;
          status?: VerificationStatus;
          summary?: string;
          sources?: Json;
          source_url?: string | null;
          processing_time_ms?: number | null;
          model_used?: string | null;
          cached?: boolean;
        };
      };
    };
    Views: {};
    Functions: {
      match_fact_checks: {
        Args: {
          query_embedding: number[];
          match_threshold: number;
          match_count: number;
        };
        Returns: {
          id: string;
          claim: string;
          status: VerificationStatus;
          summary: string;
          sources: Json;
          similarity: number;
        }[];
      };
    };
    Enums: {
      verification_status: VerificationStatus;
    };
  };
}
