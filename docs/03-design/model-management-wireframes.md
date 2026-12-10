# Model Management Wireframes

Phase 3 — Design · Draft for approval · 2026-12-08
Covers enhancement §9 C (model management screen) and the model configuration part of §9 B. Rules: [model-configuration-requirements.md](../02-information-gathering/model-configuration-requirements.md). High-fidelity S-33 is on the Design canvas.

## W-5 Models and providers (S-33)

```text
Models                                              [ Register provider ] [ Register model ]
⚠ 1 model has no pricing; costs show "n/a" until added.
Providers
┌───────────────────┬──────────────────┬──────────────────────┬────────────┬──────────┐
│ Provider          │ Adapter          │ Credential           │ Rate limit │ Status   │
├───────────────────┼──────────────────┼──────────────────────┼────────────┼──────────┤
│ Anthropic         │ Anthropic        │ ✓ Env: ANTHROPIC_API_KEY│ 50 rpm   │ Enabled  │
│ Fallback (OpenAI-compatible) │ OpenAI-compat. │ ✕ Not configured │ 30 rpm │ Enabled │
│ Fake (tests)      │ Fake             │ —                    │ —          │ Demo only│
└───────────────────┴──────────────────┴──────────────────────┴────────────┴──────────┘
Models   [Provider ▾] [Status ▾] [Availability ▾]
┌──────────────────────┬──────────┬───────────────┬──────────────┬──────────┬────────────┬──────────┐
│ Model                │ Provider │ Availability  │ Assigned to  │ Usage 30d│ Est. cost  │ Failure  │
├──────────────────────┼──────────┼───────────────┼──────────────┼──────────┼────────────┼──────────┤
│ Reasoning model      │ Anthropic│ ● Up · 2 min  │ 21 agents    │ 1.9 M tok│ ₹ 1,840    │ 1.8 %    │
│ Economical model     │ Anthropic│ ● Up · 2 min  │ 2 primary, 21 fallback │ 0.4 M │ n/a │ 0.5 % │
│ Fake model           │ Fake     │ ● Up          │ tests only   │ —        │ —          │ —        │
└──────────────────────┴──────────┴───────────────┴──────────────┴──────────┴────────────┴──────────┘
All costs are estimates based on prices entered by administrators.
```

Row click opens the model drawer (W-6). "Assigned to" links to the agents list filtered by model.

## W-6 Model detail drawer

```text
Reasoning model                                   ● Up · checked 2 min ago  [ Run health check ]
Provider: Anthropic   Model key: (provider identifier)   Status [ Enabled ▾ ]
Capabilities
  Structured output [ Tool use ▾ ]  System prompt [✓]  Temperature [✓] range 0–1
  Max context [ 200000 ]  Max output [ 8192 ]
Default parameters   temperature [ 0.2 ]  max output tokens [ 1500 ]
Pricing (per million tokens)  input [ ____ ]  output [ ____ ]  currency [ USD ▾ ]  as of [ date ]
Reliability (15 min)  calls 38 · failures 1 (2.6 %) · circuit closed
Assigned agent versions (21)  Business Impact v1 (primary) · Security v2 (primary) · …
                                                              [ Cancel ] [ Save changes ]
```

Saving capability changes that break compatibility shows: "2 agent versions become incompatible: Synthesis agent v1 (max output too small). They will use their next fallback until fixed." with links.

Disabling: confirm dialog listing affected agents and which fallback each will use. A model referenced by any version shows no delete action (only disable).

## W-7 Provider detail (S-34)

```text
Anthropic                                                        ● Enabled
Adapter       Anthropic (read-only)
Base URL      [ default ]
Rate limit    [ 50 ] requests per minute
Credential    Source (•) Environment variable  ( ) Stored encrypted
              Variable name [ ANTHROPIC_API_KEY ]   ✓ Found on server · checked at boot
              ── or, for stored encrypted ──
              [ ••••••••••••  Replace key ]  Configured · updated 2 Dec by Admin   [ Remove ]
              ⓘ Keys are write-only. They are never shown again or sent to the browser.
[ Test connection ]                                         [ Cancel ] [ Save ]
```

"Stored encrypted" is disabled with the note "Set SECRETS_ENCRYPTION_KEY on the server to enable" when the key is absent.

## W-8 Model chain editor (inside agent configuration, S-32)

```text
Model & execution  (changes create a new version)
Primary model     [ Reasoning model ▾ ]                ✓ compatible
Fallback models   1 [ Economical model ▾ ]  ✓ compatible   [↑][↓][✕]
                  2 [ Fallback provider model ▾ ] ✕ structured output not supported  [↑][↓][✕]
                  [ + Add fallback ] (max 3)
Temperature       [ 0.2 ]  (supported by all chosen models)
Max output tokens [ 1500 ]  timeout [ 30 ] s  retries per model [ 2 ]
Estimated prompt  ≈ 6,300 tokens (fits all models)
```

Incompatible rows show the failed checks and block saving until removed or fixed; parameters not supported by a model in the chain show "not sent to: <model>".

## W-9 AI usage and cost (S-36)

```text
AI usage            [ Last 30 days ▾ ]  Group by [ Model ▾ | Agent | Provider | Purpose | Day ]
┌ Calls 3,412 ┐ ┌ Tokens 2.3 M ┐ ┌ Est. cost ₹ 1,840 ┐ ┌ Fallback use 3.4 % ┐ ┌ Failure 2.1 % ┐
[ stacked bar chart: estimated cost per day by model ]      [ Table view ]
┌ Group            │ Calls │ Input tok │ Output tok │ Est. cost │ Avg latency │ Failures ┐
│ Reasoning model  │ 2,980 │ 1.6 M     │ 0.3 M      │ ₹ 1,840   │ 7.6 s       │ 1.8 %    │
│ Economical model │ 432   │ 0.3 M     │ 0.1 M      │ n/a       │ 2.1 s       │ 0.5 %    │
└──────────────────┴───────┴───────────┴────────────┴───────────┴─────────────┴──────────┘
Test runs are excluded. Costs use the price recorded at the time of each call.
```
