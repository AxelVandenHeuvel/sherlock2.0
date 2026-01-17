// Verification result from the Edge Function
export interface VerificationResult {
  status: 'true' | 'false' | 'misleading' | 'unverifiable';
  summary: string;
  sources: Source[];
  cached: boolean;
  processingTimeMs?: number;
}

export interface Source {
  title: string;
  url: string;
  snippet?: string;
}

// Message types for extension communication
export type MessageType =
  | 'VERIFY_CLAIM'
  | 'VERIFICATION_RESULT'
  | 'VERIFICATION_ERROR'
  | 'GET_SELECTED_TEXT'
  | 'SELECTED_TEXT_RESULT'
  | 'AUTH_STATE_CHANGED';

export interface ExtensionMessage {
  type: MessageType;
  payload?: unknown;
}

export interface VerifyClaimMessage extends ExtensionMessage {
  type: 'VERIFY_CLAIM';
  payload: {
    claim: string;
    sourceUrl?: string;
  };
}

export interface VerificationResultMessage extends ExtensionMessage {
  type: 'VERIFICATION_RESULT';
  payload: VerificationResult;
}

export interface VerificationErrorMessage extends ExtensionMessage {
  type: 'VERIFICATION_ERROR';
  payload: {
    error: string;
  };
}

export interface SelectedTextMessage extends ExtensionMessage {
  type: 'SELECTED_TEXT_RESULT';
  payload: {
    text: string;
    url: string;
  };
}

// UI State
export interface FactCheckState {
  isLoading: boolean;
  currentClaim: string | null;
  result: VerificationResult | null;
  error: string | null;
  history: HistoryItem[];
}

export interface HistoryItem {
  id: string;
  claim: string;
  result: VerificationResult;
  timestamp: Date;
  sourceUrl?: string;
}
