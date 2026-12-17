# Security Summary

**Reviewed Files**: 9
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Internal Role Disclosure | `src/components/AuthScreen.tsx` | 575 | The unauthenticated login view advertised privileged roles (`Customer, Agent, Manager & B2B`) and portal names (`Business B2B`, `Agent Portal`). | Medium | Fixed | Removed all internal role and portal labels from the login screen and replaced them with neutral customer sign-in copy and public service highlights. |
| Account Enumeration & Weak Passwords | `src/components/AuthScreen.tsx` | 142 | Raw authentication error messages allowed checking whether an email was registered during login/password reset, and registration allowed 6-character passwords without throttling. | Medium | Fixed | Unified login and password-reset responses to hide account existence, required 8+ character alphanumeric passwords on sign-up, and added a 30-second client-side lockout after 5 failed attempts. |
| Malformed Signature Crash | `server.ts` | 90 | `safeCompareHex` checked only string length before decoding hex buffers, allowing non-hex 64-character strings to trigger an unhandled `RangeError` crash inside `crypto.timingSafeEqual`. | High | Fixed | Added strict hexadecimal format and even-length validation plus defensive error handling before constant-time buffer comparison. |
| Missing Security Headers & Cross-Origin Guard | `server.ts` | 154 | Express exposed `X-Powered-By`, lacked response hardening headers and API `no-store` caching directives, and accepted cross-origin `POST /api/*` requests. | Medium | Fixed | Disabled `X-Powered-By`, added `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `Cache-Control: no-store`, and same-origin validation on API mutations. |
| USSD Push Replay & PIN Brute-Force | `server.ts` | 680 | `/api/payments/ussd-push-confirm` and `/api/payments/sandbox-callback` did not block replaying an already-confirmed reference or limit repeated invalid PIN submissions per session. | High | Fixed | Added single-use replay tracking (`usedUssdRefs`, `usedSandboxCallbacks`) and enforced a 3-attempt PIN lockout per signed USSD payment session. |
| Unbounded Memory Maps & Raw Error Output | `server.ts` | 34 | Rate-limit/nonce maps had no maximum key cap, and the API error handler returned raw `err.message` strings to callers. | Low | Fixed | Added bounded map eviction (`10,000` entry cap) and sanitized unexpected server exceptions to return generic JSON errors while logging internally. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Database Access Control | `firestore.rules` | Enforces strict collection schemas, ownership checks, role verification via `admins`/`agents`/`stations`, and denies privilege escalation on user profile updates. |
| API Authentication | `server.ts` | Requires a verified Firebase ID Bearer token (`adminAuth.verifyIdToken`) on every QR, USSD, and payment endpoint before processing requests. |
| Secrets & Signing Keys | `server.ts` | Reads signing keys and Google Maps keys from server environment variables (`process.env`), never exposing HMAC secrets to the browser. Configure `OILCOM_HMAC_SECRET` in production deployment Secrets. |
| Safe Rendering | `src/` | Uses standard React JSX escaping with zero raw HTML injection sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`) across all components. |

## PoC Verification

### 1. Malformed Non-Hex Signature on Payment Callback
#### Summary
| Field | Value |
|---|---|
| Issue Type | Input Validation / Unhandled Buffer Exception |
| Impact | High |
| Affected File | `server.ts:90` |
| Test Scenario | `POST /api/payments/sandbox-callback` with a valid Bearer token and `callbackSignature: "zzzz..."` (64 non-hex characters matching SHA-256 hex length) |

#### How It Was Fixed
`safeCompareHex` now enforces `/^[0-9a-f]+$/i`, even length, and wrapped `crypto.timingSafeEqual` comparison so invalid hex inputs safely evaluate to `false`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed-in request arrives at `/api/payments/sandbox-callback` (`server.ts:340`) | Authenticated & validated |
| 2 | Calls `safeCompareHex(callbackSignature, expected)` (`server.ts:90`) | `HEX_PATTERN.test(a)` fails on `'z'` and returns `false` |
| 3 | Callback handler returns HTTP `403` (`Sandbox callback signature mismatch.`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Non-hex or malformed signatures of any length no longer throw buffer length exceptions and are cleanly rejected with HTTP `403`.

### 2. USSD Push Session Replay & PIN Brute-Force
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Replay & Brute-Force Protection |
| Impact | High |
| Affected File | `server.ts:680` |
| Test Scenario | Re-submitting `POST /api/payments/ussd-push-confirm` with an already-confirmed `sandboxRef`, or submitting 4 consecutive invalid PIN guesses against a valid `sandboxRef` |

#### How It Was Fixed
Confirmed `sandboxRef` IDs are stored in `usedUssdRefs`, and invalid PIN attempts per `${uid}:${sandboxRef}` are counted in `ussdPinAttempts` with a 3-attempt cap.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request passes HMAC signature verification (`server.ts:703`) | Signature verified |
| 2 | `usedUssdRefs.has(sandboxRef)` is checked (`server.ts:708`) | Replay attempt rejected with HTTP `409` |
| 3 | `ussdPinAttempts.get(attemptKey)` reaches 3 failed attempts (`server.ts:716`) | Further PIN attempts blocked with HTTP `429` |

#### Conclusion
**Fix Verified** - Each USSD Push session can only be confirmed once and locks out after 3 invalid PIN attempts.

### 3. Account & Role Enumeration on Login Screen
#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive Information & Account Enumeration |
| Impact | Medium |
| Affected File | `src/components/AuthScreen.tsx:136` |
| Test Scenario | Viewing the unauthenticated login view and submitting an unregistered email in Forgot Password or an invalid password on Login |

#### How It Was Fixed
Removed all role/portal descriptions (`Agent`, `Manager`, `B2B`) from the login UI and normalized all login/password-reset errors into uniform user-facing messages with a 5-attempt client throttle.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated user views `AuthScreen` (`src/components/AuthScreen.tsx:564`) | Only generic OILCOM sign-in text and customer service pillars appear |
| 2 | User submits unregistered email in Forgot Password (`src/components/AuthScreen.tsx:157`) | `catch` branch outputs identical confirmation text as a valid email |
| 3 | User fails 5 login attempts (`src/components/AuthScreen.tsx:287`) | Account existence stays hidden and login button locks for 30 seconds |

#### Conclusion
**Fix Verified** - Attackers can neither infer internal portal roles from the login UI nor determine registered email addresses via error messages.

### 4. Cross-Origin API Mutation Request
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin Mutation Request |
| Impact | Medium |
| Affected File | `server.ts:109` |
| Test Scenario | `POST /api/payments/qr-issue` sent with `Origin: https://evil.example.com` while `Host` is the OILCOM app domain |

#### How It Was Fixed
Added `verifySameOriginApi` middleware on `/api/*` verifying that any `Origin` header on state-changing requests matches the active server host or `APP_URL`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `/api` middleware (`server.ts:169`) | `Cache-Control: no-store` headers applied |
| 2 | `verifySameOriginApi` compares `Origin` host vs `X-Forwarded-Host` / `Host` (`server.ts:121`) | Mismatch detected |
| 3 | Middleware immediately responds with HTTP `403` (`Cross-origin API mutation blocked.`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Cross-origin state-changing requests to `/api/*` from untrusted web origins are blocked before reaching route handlers.
