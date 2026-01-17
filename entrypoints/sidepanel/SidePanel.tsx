import { useState, useEffect, useCallback } from 'react';
import { supabase, getAccessToken } from '@/lib/supabase';
import type { User } from '@supabase/supabase-js';
import type {
  VerificationResult,
  HistoryItem,
  VerifyClaimMessage,
  SelectedTextMessage,
} from '@/lib/types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';

type AuthView = 'signin' | 'signup';

export function SidePanel() {
  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authView, setAuthView] = useState<AuthView>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  // Fact check state
  const [claim, setClaim] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Initialize auth state
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Load history from storage
  useEffect(() => {
    chrome.storage.local.get(['factCheckHistory'], (result) => {
      if (result.factCheckHistory) {
        setHistory(result.factCheckHistory);
      }
    });
  }, []);

  // Check for pending claim from context menu (runs on mount and when user changes)
  useEffect(() => {
    const checkPendingClaim = async () => {
      const result = await chrome.storage.local.get(['pendingClaim']);

      if (result.pendingClaim) {
        const { claim: pendingClaimText, timestamp } = result.pendingClaim;

        // Only use if it's recent (within last 10 seconds)
        if (Date.now() - timestamp < 10000) {
          setClaim(pendingClaimText);
        }

        // Clear the pending claim
        await chrome.storage.local.remove('pendingClaim');
      }
    };

    checkPendingClaim();
  }, [user]);

  // Listen for messages from background script
  useEffect(() => {
    const handleMessage = (message: VerifyClaimMessage | SelectedTextMessage) => {
      if (message.type === 'VERIFY_CLAIM') {
        const { claim: newClaim } = message.payload;
        setClaim(newClaim);
        handleVerify(newClaim);
      } else if (message.type === 'SELECTED_TEXT_RESULT') {
        const { text } = message.payload;
        setClaim(text);
      }
    };

    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [user]);

  // Clear form when switching views
  const switchAuthView = (view: AuthView) => {
    setAuthView(view);
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setAuthError(null);
    setAuthSuccess(null);
  };

  // Auth handlers
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (!email || !password) {
      setAuthError('Please enter both email and password');
      return;
    }

    setAuthLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setAuthError(error.message);
    }
    setAuthLoading(false);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSuccess(null);

    if (!email || !password) {
      setAuthError('Please enter both email and password');
      return;
    }

    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters');
      return;
    }

    if (password !== confirmPassword) {
      setAuthError('Passwords do not match');
      return;
    }

    setAuthLoading(true);

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });

    if (error) {
      setAuthError(error.message);
    } else if (data.user && !data.session) {
      // Email confirmation required
      setAuthSuccess('Check your email for the confirmation link!');
    } else if (data.session) {
      // Auto-confirmed (email confirmation disabled)
      setUser(data.user);
    }
    setAuthLoading(false);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  // Verify claim
  const handleVerify = useCallback(
    async (claimText?: string) => {
      const textToVerify = claimText || claim;
      if (!textToVerify.trim()) return;

      setIsLoading(true);
      setError(null);
      setResult(null);

      try {
        const token = await getAccessToken();
        console.log('Token retrieved:', token ? `${token.substring(0, 20)}...` : 'null');

        if (!token) {
          throw new Error('Please sign in to verify claims');
        }

        // Get current tab URL for context
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const sourceUrl = tab?.url;

        const response = await fetch(`${SUPABASE_URL}/functions/v1/verify-claim`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            claim: textToVerify,
            sourceUrl,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}));
          throw new Error(errorData.error || `Request failed: ${response.status}`);
        }

        const data: VerificationResult = await response.json();
        setResult(data);

        // Add to history
        const historyItem: HistoryItem = {
          id: crypto.randomUUID(),
          claim: textToVerify,
          result: data,
          timestamp: new Date(),
          sourceUrl,
        };

        const updatedHistory = [historyItem, ...history].slice(0, 20);
        setHistory(updatedHistory);
        chrome.storage.local.set({ factCheckHistory: updatedHistory });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setIsLoading(false);
      }
    },
    [claim, history]
  );

  // Render status badge
  const renderStatusBadge = (status: VerificationResult['status']) => {
    const icons: Record<string, string> = {
      true: '✓',
      false: '✗',
      misleading: '⚠',
      unverifiable: '?',
    };

    const labels: Record<string, string> = {
      true: 'True',
      false: 'False',
      misleading: 'Misleading',
      unverifiable: 'Unverifiable',
    };

    return (
      <span className={`status-badge ${status}`}>
        {icons[status]} {labels[status]}
      </span>
    );
  };

  // Loading state
  if (authLoading && !user) {
    return (
      <div className="container">
        <div className="empty-state">
          <div className="spinner" style={{ margin: '0 auto' }} />
        </div>
      </div>
    );
  }

  // Sign In Page
  const renderSignIn = () => (
    <div className="auth-page">
      <div className="auth-header">
        <svg className="auth-logo" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="14" fill="#3b82f6" />
          <path d="M16 8l2 6h6l-5 4 2 6-5-4-5 4 2-6-5-4h6l2-6z" fill="white" />
        </svg>
        <h1>Welcome Back</h1>
        <p>Sign in to continue fact-checking</p>
      </div>

      <form className="auth-form" onSubmit={handleSignIn}>
        <div className="input-group">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            className="auth-input"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className="input-group">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            className="auth-input"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        {authError && <div className="error-message">{authError}</div>}

        <button type="submit" className="auth-button primary" disabled={authLoading}>
          {authLoading ? <div className="spinner" /> : 'Sign In'}
        </button>
      </form>

      <div className="auth-footer">
        <p>
          Don't have an account?{' '}
          <button className="link-button" onClick={() => switchAuthView('signup')}>
            Sign Up
          </button>
        </p>
      </div>
    </div>
  );

  // Sign Up Page
  const renderSignUp = () => (
    <div className="auth-page">
      <div className="auth-header">
        <svg className="auth-logo" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="14" fill="#3b82f6" />
          <path d="M16 8l2 6h6l-5 4 2 6-5-4-5 4 2-6-5-4h6l2-6z" fill="white" />
        </svg>
        <h1>Create Account</h1>
        <p>Sign up to start fact-checking</p>
      </div>

      <form className="auth-form" onSubmit={handleSignUp}>
        <div className="input-group">
          <label htmlFor="signup-email">Email</label>
          <input
            id="signup-email"
            type="email"
            className="auth-input"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className="input-group">
          <label htmlFor="signup-password">Password</label>
          <input
            id="signup-password"
            type="password"
            className="auth-input"
            placeholder="At least 6 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />
        </div>

        <div className="input-group">
          <label htmlFor="confirm-password">Confirm Password</label>
          <input
            id="confirm-password"
            type="password"
            className="auth-input"
            placeholder="Confirm your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </div>

        {authError && <div className="error-message">{authError}</div>}
        {authSuccess && <div className="success-message">{authSuccess}</div>}

        <button type="submit" className="auth-button primary" disabled={authLoading}>
          {authLoading ? <div className="spinner" /> : 'Create Account'}
        </button>
      </form>

      <div className="auth-footer">
        <p>
          Already have an account?{' '}
          <button className="link-button" onClick={() => switchAuthView('signin')}>
            Sign In
          </button>
        </p>
      </div>
    </div>
  );

  // Not authenticated - show sign in or sign up
  if (!user) {
    return (
      <div className="container">
        {authView === 'signin' ? renderSignIn() : renderSignUp()}
      </div>
    );
  }

  // Authenticated - show main app
  return (
    <div className="container">
      {/* Header */}
      <div className="header">
        <svg className="header-icon" viewBox="0 0 32 32" fill="none">
          <circle cx="16" cy="16" r="14" fill="#3b82f6" />
          <path
            d="M16 8l2 6h6l-5 4 2 6-5-4-5 4 2-6-5-4h6l2-6z"
            fill="white"
          />
        </svg>
        <h1>Sherlock</h1>
        <div className="header-spacer" />
        <button className="sign-out-button" onClick={handleSignOut}>
          Sign Out
        </button>
      </div>

      {/* Input Section */}
      <div className="input-section">
        <textarea
          className="claim-input"
          placeholder="Enter a claim to fact-check, or right-click selected text on any page..."
          value={claim}
          onChange={(e) => setClaim(e.target.value)}
        />
        <button
          className="verify-button"
          onClick={() => handleVerify()}
          disabled={isLoading || !claim.trim()}
        >
          {isLoading ? (
            <>
              <div className="spinner" />
              Analyzing...
            </>
          ) : (
            <>Verify Claim</>
          )}
        </button>
      </div>

      {/* Error Message */}
      {error && <div className="error-message">{error}</div>}

      {/* Result Card */}
      {result && (
        <div className="result-card">
          <div className="result-header">
            {renderStatusBadge(result.status)}
            {result.cached && <span className="cached-badge">Cached</span>}
          </div>

          <p className="claim-text">"{claim}"</p>

          <p className="summary">{result.summary}</p>

          {result.sources.length > 0 && (
            <div className="sources-section">
              <h3 className="sources-title">Sources ({result.sources.length})</h3>
              {result.sources.map((source, index) => (
                <a
                  key={index}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="source-item"
                >
                  <div className="source-title">{source.title}</div>
                  {source.snippet && (
                    <div className="source-snippet">{source.snippet}</div>
                  )}
                </a>
              ))}
            </div>
          )}

          {result.processingTimeMs && (
            <p
              style={{
                fontSize: '11px',
                color: '#9ca3af',
                marginTop: '12px',
                textAlign: 'right',
              }}
            >
              Processed in {(result.processingTimeMs / 1000).toFixed(2)}s
            </p>
          )}
        </div>
      )}

      {/* Empty State */}
      {!result && !error && !isLoading && (
        <div className="empty-state">
          <div className="empty-state-icon">🔎</div>
          <p className="empty-state-text">
            Enter a claim above or select text on any webpage and right-click to
            fact-check it.
          </p>
          <div className="tip">
            Tip: Select text on any page, right-click, and choose "Fact-check
            with Sherlock"
          </div>
        </div>
      )}

      {/* History Section */}
      {history.length > 0 && (
        <div className="history-section">
          <h3 className="history-title">Recent Checks</h3>
          {history.slice(0, 5).map((item) => (
            <div
              key={item.id}
              className="history-item"
              onClick={() => {
                setClaim(item.claim);
                setResult(item.result);
              }}
            >
              <div className="history-claim">{item.claim}</div>
              <div className="history-meta">
                {renderStatusBadge(item.result.status)}
                <span>{new Date(item.timestamp).toLocaleDateString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
