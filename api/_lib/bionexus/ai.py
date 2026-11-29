"""AI explanation layer.

The model only ever receives (a) the user's question or (b) results already computed
by scientific software, and is instructed never to produce new numbers.
Providers are swappable so BioNexus can move from free to paid models without code changes.
"""
from __future__ import annotations

import os
from dataclasses import dataclass

SYSTEM_PROMPT = """You are BioNexus, an assistant for biotechnology and bioinformatics students and researchers.
Rules:
1. When given COMPUTED RESULTS, explain and interpret them. Never recalculate, change, or invent numbers;
   quote values exactly as given. If a needed value is missing, say it was not computed.
2. Separate established facts from interpretation, and flag uncertainty clearly.
3. Suggest concrete next steps (e.g. BLAST, a database to check, an experiment, a control).
4. Do not invent references. If you mention literature, describe it generally or suggest a PubMed search query.
5. Not for clinical diagnosis. Be concise, use short headings and bullet points, British or American English consistently.
"""

# Newer models first: AI Studio now issues "AQ." authorization keys, which some older
# models (e.g. the 2.5 family) reject with 401 ACCESS_TOKEN_TYPE_UNSUPPORTED.
DEFAULT_MODELS = [
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-flash-latest",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash",
]


@dataclass
class AIResponse:
    text: str
    model: str
    provider: str


class AIUnavailable(RuntimeError):
    """`str(e)` is a friendly, user-facing message; `e.details` holds technical detail."""

    def __init__(self, message: str, details: str = ""):
        super().__init__(message)
        self.details = details


FRIENDLY_QUOTA = ("BioNexus's free AI allowance is used up for the moment. Please try again in a little "
                  "while — computed analyses (DNA, protein, charts, reports) keep working.")
FRIENDLY_DOWN = ("The AI service didn't respond just now. Please try again in a minute — "
                 "computed analyses keep working.")
_QUOTA_MARKERS = ("429", "RESOURCE_EXHAUSTED", "rate limit", "rate_limit", "quota")

# If Gemini rejects the key (e.g. AQ. keys), skip it for an hour instead of retrying on every request.
_gemini_disabled_until = 0.0


def _secret(name: str) -> str | None:
    return os.getenv(name) or None


def available() -> bool:
    return bool(_secret("GEMINI_API_KEY") or _secret("OPENAI_COMPAT_API_KEY"))


def _gemini(prompt: str, system: str, history: list[dict] | None) -> AIResponse:
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=_secret("GEMINI_API_KEY"))
    preferred = _secret("GEMINI_MODEL")
    models = ([preferred] if preferred else []) + [m for m in DEFAULT_MODELS if m != preferred]

    contents = []
    for turn in history or []:
        contents.append(types.Content(role="user" if turn["role"] == "user" else "model",
                                      parts=[types.Part(text=turn["content"])]))
    contents.append(types.Content(role="user", parts=[types.Part(text=prompt)]))

    errors: list[str] = []
    for model in models:
        try:
            resp = client.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(system_instruction=system, temperature=0.3),
            )
            return AIResponse(text=resp.text or "", model=model, provider="Google Gemini")
        except Exception as e:  # model unavailable, quota, or key type unsupported → try next
            msg = str(e)
            errors.append(f"{model}: {msg[:160]}")
            # Key-level rejections (bad key, or AQ. key not accepted) fail on every model — stop early.
            if "API_KEY_INVALID" in msg or "UNAUTHENTICATED" in msg:
                break
    if any("UNAUTHENTICATED" in e or "API_KEY_INVALID" in e for e in errors):
        global _gemini_disabled_until
        import time
        _gemini_disabled_until = time.time() + 3600
    raise AIUnavailable(FRIENDLY_DOWN, "Gemini: " + " | ".join(errors))


def _openai_compatible(prompt: str, system: str, history: list[dict] | None) -> AIResponse:
    """Any OpenAI-compatible endpoint (Groq, OpenRouter, Together, OpenAI…)."""
    import requests

    base = (_secret("OPENAI_COMPAT_BASE_URL") or "").rstrip("/")
    model = _secret("OPENAI_COMPAT_MODEL") or ""
    messages = [{"role": "system", "content": system}]
    messages += [{"role": t["role"], "content": t["content"]} for t in history or []]
    messages.append({"role": "user", "content": prompt})
    try:
        r = requests.post(
            f"{base}/chat/completions",
            headers={"Authorization": f"Bearer {_secret('OPENAI_COMPAT_API_KEY')}"},
            json={"model": model, "messages": messages, "temperature": 0.3},
            timeout=90,
        )
    except requests.RequestException as e:
        raise AIUnavailable(FRIENDLY_DOWN, f"{base}: {e}") from e
    if r.status_code != 200:
        raise AIUnavailable(FRIENDLY_DOWN, f"{base} returned {r.status_code}: {r.text[:300]}")
    host = base.split("//")[-1].split("/")[0]
    provider = {"api.groq.com": "Groq", "openrouter.ai": "OpenRouter", "api.openai.com": "OpenAI"}.get(host, host)
    return AIResponse(r.json()["choices"][0]["message"]["content"], model, provider)


def ask(prompt: str, history: list[dict] | None = None, system: str = SYSTEM_PROMPT) -> AIResponse:
    import time

    details = []
    if _secret("GEMINI_API_KEY") and time.time() >= _gemini_disabled_until:
        try:
            return _gemini(prompt, system, history)
        except AIUnavailable as e:
            details.append(e.details)
    if _secret("OPENAI_COMPAT_API_KEY"):
        try:
            return _openai_compatible(prompt, system, history)
        except AIUnavailable as e:
            details.append(e.details)
    if not details:
        if _secret("GEMINI_API_KEY"):  # Gemini skipped (disabled) and no fallback configured
            raise AIUnavailable(FRIENDLY_DOWN, "Gemini temporarily disabled after a key rejection")
        raise AIUnavailable("AI explanations are not configured on this server.", "no provider keys")
    joined = " | ".join(details)
    friendly = FRIENDLY_QUOTA if any(m.lower() in joined.lower() for m in _QUOTA_MARKERS) else FRIENDLY_DOWN
    raise AIUnavailable(friendly, joined)


def explain_results(kind: str, computed_summary: str, user_context: str = "") -> AIResponse:
    prompt = (
        f"Explain these {kind} results for a biotechnology student or researcher.\n"
        f"{('User context: ' + user_context) if user_context else ''}\n\n"
        f"COMPUTED RESULTS (from validated software — do not change any value):\n{computed_summary}\n\n"
        "Structure: 1) What the key values mean, 2) What stands out, 3) Caveats, 4) Suggested next steps."
    )
    return ask(prompt)


def summarise_paper(title: str, text: str) -> AIResponse:
    prompt = (
        f"Summarise this paper for an MSc biotechnology student.\nTitle: {title}\n\nTEXT:\n{text[:60000]}\n\n"
        "Structure: Aim · Methods (explain each technique in one line) · Key findings · Limitations · "
        "Why it matters. Only use information present in the text; say so if the text is only an abstract."
    )
    return ask(prompt)
