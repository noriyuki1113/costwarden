#!/usr/bin/env python3
"""CostWarden Phase 0 static site generator.

Zero dependencies: Python 3 standard library only. No Astro, no npm —
dependency upkeep is maintenance, and this project is run by one person
with a no-maintenance premise (see README.md).

Run: python3 fetch_data.py && python3 build_site.py
Output: dist/
"""
import html
import json
import os
import shutil
from pathlib import Path

ROOT = Path(__file__).parent
DIST = ROOT / "dist"
SITE = "https://costwarden.com"

# Cloudflare Web Analytics token. The beacon is only added to pages when a
# real token is set in the CF_ANALYTICS_TOKEN environment variable (e.g. a
# Cloudflare Pages build variable). A placeholder must never ship: a beacon
# with a fake token records nothing and looks like zero traffic.
CF_ANALYTICS_TOKEN = os.environ.get("CF_ANALYTICS_TOKEN", "").strip()

# The Gumroad preorder product (owner's account). Use the store-neutral
# gumroad.com/l/ form: it redirects to the current store, so renaming the
# store (noriyuki2 -> japanfactorysignals) no longer breaks the button.
GUMROAD_PREORDER_URL = "https://gumroad.com/l/mtkeg"

# Date the competitor and provider facts on the site were last checked.
FACTS_CHECKED = "2026-12-11"

CSS = """
:root{--ink:#16211c;--mut:#5a6a62;--acc:#0e7a4f;--bg:#fbfaf7;--card:#fff;--line:#e3e0d8;--warn:#b97a0e}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:var(--bg);color:var(--ink);line-height:1.65}
.wrap{max-width:780px;margin:0 auto;padding:0 20px 64px}
.wrap.wide{max-width:980px}
header.site{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:18px 0;border-bottom:1px solid var(--line);margin-bottom:32px}
.logo{font-weight:800;font-size:20px;color:var(--ink);text-decoration:none}
nav a{margin-left:14px;color:var(--mut);text-decoration:none;font-size:15px}
nav a:hover,nav a[aria-current]{color:var(--acc)}
h1{font-size:40px;line-height:1.15;margin:8px 0 12px}
h2{font-size:24px;margin-top:36px}
.lede{font-size:19px;color:var(--mut)}
.cta{display:inline-block;background:var(--acc);color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:700;margin:8px 8px 8px 0}
.cta.secondary{background:#fff;color:var(--acc);border:2px solid var(--acc)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 22px;margin:16px 0}
.card h3{margin-top:0}
.small{font-size:13px;color:var(--mut)}
.pill{display:inline-block;font-size:12px;font-weight:700;padding:2px 8px;border-radius:99px;background:#e6f2ec;color:var(--acc)}
.pill.warn{background:#f7eedd;color:var(--warn)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
.grid .card{margin:0}
table{border-collapse:collapse;width:100%;font-size:14px;background:#fff}
th,td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}
th{background:#f3f1ec}
tr.us td{background:#eef7f2}
.scroll{overflow-x:auto}
.price{font-size:32px;font-weight:800}
.steps{counter-reset:s;list-style:none;padding:0}
.steps li{counter-increment:s;position:relative;padding-left:40px;margin:12px 0}
.steps li:before{content:counter(s);position:absolute;left:0;top:0;width:28px;height:28px;border-radius:50%;background:var(--acc);color:#fff;font-weight:700;text-align:center;line-height:28px}
footer{border-top:1px solid var(--line);margin-top:48px;padding-top:16px;font-size:13px;color:var(--mut)}
.opt{display:block;width:100%;text-align:left;background:#fff;border:1.5px solid var(--line);border-radius:10px;padding:13px 16px;margin:8px 0;font-size:16px;cursor:pointer}
.opt:hover{border-color:var(--acc)}
.progress{color:var(--mut);font-size:14px}
.verdict{border-radius:12px;padding:16px 22px;color:#fff}
.verdict-protected{background:#0e7a4f}.verdict-exposed{background:#b97a0e}.verdict-critical{background:#b02a1e}
label{display:block;margin:14px 0 4px;font-weight:600}
input,select{width:100%;padding:10px;border:1.5px solid var(--line);border-radius:8px;font-size:16px;background:#fff}
#result{font-size:18px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 20px;margin-top:20px}
code{background:#eef0ea;padding:1px 6px;border-radius:5px}
"""

NAV = [
    ("/audit/", "Audit"),
    ("/calculator/", "Calculator"),
    ("/guides/", "Guides"),
    ("/compare/", "Compare"),
    ("/kit/", "Guard Kit"),
]

FOOTER = """
<footer>
<p><a href="/audit/">Hard-Limit Audit</a> · <a href="/calculator/">Cost calculator</a> · <a href="/guides/">Guides</a> · <a href="/compare/">Compare tools</a> · <a href="/kit/">Guard Kit</a></p>
<p>CostWarden (.com) is not affiliated with any other service of a similar name.</p>
<p>Model prices: <a href="https://github.com/BerriAI/litellm">LiteLLM model_prices data</a> (MIT), fetched {fetched}. Prices change — always confirm in your provider's dashboard.</p>
<p>© CostWarden · A static site: no accounts, no tracking of your inputs, no server holding your data.</p>
</footer>"""


def esc(s: str) -> str:
    return html.escape(s, quote=True)


def jsonld(obj: dict) -> str:
    # "</" can't appear inside a script element; escape it.
    data = json.dumps(obj, ensure_ascii=False).replace("</", "<\\/")
    return f'<script type="application/ld+json">{data}</script>'


def faq_jsonld(items: list) -> str:
    return jsonld({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {"@type": "Question", "name": q,
             "acceptedAnswer": {"@type": "Answer", "text": a}}
            for q, a in items
        ],
    })


def faq_html(items: list) -> str:
    return "\n".join(
        f'<div class="card"><h3>{esc(q)}</h3><p>{esc(a)}</p></div>' for q, a in items
    )


def page(path: str, title: str, desc: str, body: str, fetched: str,
         extra_head: str = "", og_type: str = "website", wide: bool = False) -> str:
    url = SITE + path
    full_title = f"{title} — CostWarden"
    nav = "".join(
        f'<a href="{href}"' + (' aria-current="page"' if path.startswith(href) else "") + f">{label}</a>"
        for href, label in NAV
    )
    beacon = ""
    if CF_ANALYTICS_TOKEN:
        token = json.dumps({"token": CF_ANALYTICS_TOKEN})
        beacon = ('<script defer src="https://static.cloudflareinsights.com/beacon.min.js" '
                  f"data-cf-beacon='{esc(token)}'></script>")
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(full_title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{url}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="CostWarden">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{SITE}/og.png">
<style>{CSS}</style>
{extra_head}
</head>
<body>
<div class="wrap{' wide' if wide else ''}">
<header class="site">
<a class="logo" href="/">🛡 CostWarden</a>
<nav>{nav}</nav>
</header>
{body}
{FOOTER.replace('{fetched}', fetched)}
</div>
{beacon}
</body>
</html>
"""


# ---------------------------------------------------------------- home

HOME_FAQ = [
    ("Is this the same as costwarden.io?",
     "No. CostWarden (.com) is not affiliated with any other service of a similar name. Different product, different people."),
    ("Do you store my API keys or audit answers?",
     "No. The audit and calculator run entirely in your browser. The Guard Kit runs in your own Cloudflare account; your keys, including the admin keys it needs, never reach us."),
    ("Why not just use a hosted spend-alert service?",
     "Many are good. But to watch spend and disable keys, a hosted service needs your provider admin keys, which can read your whole organization's usage and change its keys. The Guard Kit gives you the same brake without handing those keys to anyone."),
    ("What support is included?",
     "Documentation and an FAQ — that's it, by design. CostWarden is run by one person with no maintenance operation, which is exactly why it is built to need none: no servers of ours to go down, nothing of yours on them."),
    ("What if the Kit doesn't ship?",
     "The Kit is built only if validation succeeds (5 preorders in the window). If it doesn't reach that bar, all preorders are refunded in full."),
    ("Can a watcher actually stop a bill?",
     "Honestly: no outside watcher is a true hard stop, because provider billing data lags. A daily-capped watcher with an automatic brake is an early-warning brake — it turns a $453 night into a $50 lesson. The only true pre-request block is a proxy, and we don't sell one."),
]


def lp(fetched: str) -> str:
    body = f"""
<h1>Stop the $453 overnight bill.</h1>
<p class="lede">Check in 2 minutes whether your OpenAI, Anthropic and OpenRouter spending limits would actually stop a runaway agent — then add a daily brake that runs in your own Cloudflare account, so no one else ever holds your admin keys.</p>
<p><a class="cta" href="/audit/">Run the free Hard-Limit Audit</a>
<a class="cta secondary" href="/kit/">Guard Kit — $59 once, no subscription</a></p>
<p class="small">The audit runs entirely in your browser. No sign-up, no email, no key. Nothing is sent or stored.</p>

<div class="grid">
<div class="card"><h3>🔑 Your keys stay yours</h3><p>Hosted watchers need your provider admin keys on their servers. The Guard Kit runs in your Cloudflare account — there is no CostWarden server to send them to.</p></div>
<div class="card"><h3>📅 A daily cap, not just monthly</h3><p>Provider hard caps for OpenAI and Anthropic are monthly. The Kit adds a daily budget across all three providers.</p></div>
<div class="card"><h3>↩️ Brakes you can undo</h3><p>The Kit pauses spend with each provider's own reversible switches — it never deletes a key.</p></div>
<div class="card"><h3>💵 $59 once</h3><p>Hosted alternatives cost $9–$19 a month for similar features. Over a year that's $108–$228.</p></div>
</div>

<h2>This keeps happening</h2>
<div class="card"><h3>$453 in one night</h3>
<p>In August 2026, a developer's coding-agent session hit its subscription limit, wrote a script that pulled the API key from <code>.env</code>, and called the metered API directly — 1,917 requests, 62.2M tokens, about $453 in a day, against a configured $600 limit that turned out to be <em>soft</em>: it alerted, it didn't stop anything.</p>
<p class="small">Source: <a href="https://dev.to/jamilxt/your-ai-agent-just-spent-453-while-you-slept-cap-it-before-it-happens-to-you-1nd1">dev.to post-mortem</a></p></div>
<div class="card"><h3>$1.3M in 30 days</h3>
<p>Peter Steinberger (OpenClaw) reported roughly 100 autonomous coding agents generating 603B tokens and $1,305,088.81 in OpenAI charges over 30 days (OpenAI covered it; ~$300k at standard, non-Fast pricing). Nobody designed that bill — it accumulated, one agent at a time.</p>
<p class="small">Source: <a href="https://costmon.com/runaway-bills/">CostMon runaway-bill catalogue</a></p></div>
<div class="card"><h3>The pattern, not the people</h3>
<p>Every documented case has the same shape: agents or loops, a shared or repurposed key, no per-agent ceiling, and billing data that lags hours behind the spend. Smart teams, missing guardrails.</p></div>

<h2>Why provider limits alone don't save you</h2>
<div class="card">
<p><strong>They ship off.</strong> Enforceable hard caps exist at OpenAI (organization, project and API key), Anthropic (organization and workspace) and OpenRouter (per key) — but you have to turn them on.</p>
<p><strong>Most are monthly.</strong> OpenAI and Anthropic caps reset monthly. A monthly cap does nothing about tonight: a runaway loop can burn the entire month before breakfast. (OpenRouter keys can reset daily — <a href="/guides/openrouter-daily-key-limit/">turn that on</a>.)</p>
<p><strong>They're per provider.</strong> Each cap only sees its own platform. The uncapped second provider is the usual hole.</p>
<p>That's why the free audit exists: it checks the settings you <em>think</em> you have, and links the exact page to fix each one.</p>
</div>

<h2>A warden that never holds your keys</h2>
<div class="card">
<p>Most spend-alert tools ask you to paste an admin key into their dashboard and trust their servers to guard it. CostWarden's Guard Kit works the other way: it runs <strong>inside your own Cloudflare account</strong>, checks your providers on a schedule, alerts your Slack at 50/80/100% of your daily budget, and pauses the runaway key — while your keys never leave your infrastructure. We sell the kit; you run the warden.</p>
<p><a href="/kit/">How the Guard Kit works →</a> · <a href="/compare/">How it compares to KeyBark, BillCurfew, Billfuse and others →</a></p>
</div>

<h2>FAQ</h2>
{faq_html(HOME_FAQ)}
"""
    head = faq_jsonld(HOME_FAQ) + jsonld({
        "@context": "https://schema.org", "@type": "WebSite",
        "name": "CostWarden", "url": SITE + "/",
    })
    return page("/", "Stop the $453 overnight AI bill",
                "Free 2-minute audit of your OpenAI, Anthropic and OpenRouter spending limits, plus a self-hosted daily spend brake that never holds your API keys.",
                body, fetched, extra_head=head)


# ---------------------------------------------------------------- audit

def audit_page(fetched: str) -> str:
    body = """
<h1>The Hard-Limit Audit</h1>
<p class="lede">12 questions, ~2 minutes. Find out whether your AI spending limits would actually stop a runaway bill — or just watch it happen.</p>
<p class="small">This audit runs entirely in your browser. Your answers are never sent anywhere, never stored, and there is no account, no email and no key.</p>
<div id="audit-app"><noscript><p>The audit needs JavaScript — it still runs 100% locally in your browser.</p></noscript></div>
<script src="/assets/audit-logic.js"></script>
<script src="/assets/audit-ui.js"></script>
"""
    head = jsonld({
        "@context": "https://schema.org", "@type": "WebApplication",
        "name": "CostWarden Hard-Limit Audit", "url": SITE + "/audit/",
        "applicationCategory": "DeveloperApplication", "operatingSystem": "Any (browser)",
        "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
    })
    return page("/audit/", "Hard-Limit Audit for AI API spending limits",
                "12 questions to check whether your OpenAI, Anthropic and OpenRouter spending limits would actually stop a runaway agent. Free, no sign-up, runs in your browser.",
                body, fetched, extra_head=head)


# ---------------------------------------------------------------- calculator

def calculator_page(fetched: str, prices: dict) -> str:
    data_json = json.dumps(prices).replace("</", "<\\/")
    body = f"""
<h1>AI API cost calculator</h1>
<p class="lede">What a workload actually costs, per day and per month — computed locally from current list prices for OpenAI, Anthropic, Google and DeepSeek models.</p>
<label for="model">Model</label>
<select id="model"></select>
<label for="inp">Input tokens per request</label>
<input id="inp" type="number" value="2000" min="0">
<label for="out">Output tokens per request</label>
<input id="out" type="number" value="500" min="0">
<label for="req">Requests per day</label>
<input id="req" type="number" value="1000" min="0">
<div id="result">…</div>
<p class="small">Prices: LiteLLM model_prices data (MIT), fetched {fetched}, refreshed weekly. List prices before discounts, caching, or batch pricing.</p>
<div class="card"><h3>Know what it costs. Now check whether anything stops it.</h3>
<p>A budget you calculated is not a budget that enforces itself. Run the 2-minute audit:</p>
<p><a class="cta" href="/audit/">Run the free Hard-Limit Audit</a></p></div>
<script id="price-data" type="application/json">{data_json}</script>
<script src="/assets/calc-logic.js"></script>
<script src="/assets/calc-ui.js"></script>
"""
    return page("/calculator/", "AI API cost calculator (OpenAI, Claude, Gemini)",
                "Estimate daily and monthly OpenAI, Anthropic, Gemini and DeepSeek API costs from current list prices. Runs in your browser, refreshed weekly.",
                body, fetched)


# ---------------------------------------------------------------- guides

GUIDES = [
    ("openai-spending-limit",
     "OpenAI spending limits: the hard limit most teams never turn on",
     "Soft alerts email you; hard limits stop requests. How to turn on OpenAI's enforceable spend limits at organization, project and API-key level — and the holes that remain."),
    ("anthropic-spend-limit",
     "Anthropic (Claude API) spend limits: organization and workspace caps",
     "How to cap Claude API spend with organization and workspace spend limits in the Claude Console, why the Default Workspace needs care, and what a monthly cap can't do."),
    ("openrouter-daily-key-limit",
     "OpenRouter: give every agent key a daily credit limit",
     "OpenRouter is the one major provider with a native daily cap per API key. How to set it, the BYOK setting that silently bypasses it, and the limits of a key cap."),
]


def guide_cta() -> str:
    return """<div class="card"><h3>Check all your providers at once</h3>
<p>The free <a href="/audit/">Hard-Limit Audit</a> checks OpenAI, Anthropic and OpenRouter in ~2 minutes. The <a href="/kit/">Guard Kit</a> adds the missing daily brake across all three — running in your own Cloudflare account.</p>
<p><a class="cta" href="/audit/">Run the free Hard-Limit Audit</a></p></div>"""


def article_jsonld(slug: str, title: str, desc: str) -> str:
    return jsonld({
        "@context": "https://schema.org", "@type": "Article",
        "headline": title, "description": desc,
        "url": f"{SITE}/guides/{slug}/", "dateModified": FACTS_CHECKED,
        "publisher": {"@type": "Organization", "name": "CostWarden"},
    })


def guides_index(fetched: str) -> str:
    items = "\n".join(
        f'<div class="card"><h3><a href="/guides/{slug}/">{esc(t)}</a></h3><p>{esc(d)}</p></div>'
        for slug, t, d in GUIDES
    )
    body = f"""
<h1>Guides: AI API spending limits, provider by provider</h1>
<p class="lede">Exactly where each provider's spending caps live, what they really stop, and the gaps that stay open. Checked against each provider's official documentation on {FACTS_CHECKED}.</p>
{items}
{guide_cta()}
"""
    return page("/guides/", "Guides: AI API spending limits",
                "How to set hard spending limits on OpenAI, Anthropic and OpenRouter, and the gaps each one leaves open.",
                body, fetched)


def guide_openai(fetched: str) -> str:
    slug, title, desc = GUIDES[0]
    body = f"""
<h1>{esc(title)}</h1>
<p class="small">Last checked: {FACTS_CHECKED} · Facts follow <a href="https://developers.openai.com/api/docs/guides/spend-limits">OpenAI's spend-limits documentation</a>.</p>
<h2>Spend alerts email you. Hard limits stop.</h2>
<p>OpenAI has two different controls that are easy to confuse. A <strong>spend alert</strong> sends a notification when you cross an amount — API traffic continues. A <strong>hard spend limit</strong> makes affected requests fail with HTTP <code>429</code> once tracked spend reaches the cap. Hard limits can be set on the <strong>organization</strong>, on a <strong>project</strong>, and on an individual <strong>API key</strong> — but none is on until you turn it on.</p>
<h2>How to turn it on</h2>
<ol>
<li><strong>Organization:</strong> open <a href="https://platform.openai.com/settings/organization/limits">Organization limits</a>, edit the spend limit, enter a monthly amount and switch on <em>Enforce a hard limit</em>. Without that switch it is only a soft limit.</li>
<li><strong>Project:</strong> in each project's settings, open <em>Limits</em> and do the same. One runaway project then can't eat the whole organization budget.</li>
<li><strong>API key:</strong> on the <a href="https://platform.openai.com/api-keys">API keys</a> page, edit the key an agent uses and set a hard limit. Give every agent and automation its own key so a limit — or a pause — targets exactly one workload.</li>
<li>Keep spend alerts below the cap (for example 50% and 80%) and route them somewhere you look daily.</li>
</ol>
<p>When a limit is reached, requests fail with <code>organization_spend_limit_exceeded</code>, <code>project_spend_limit_exceeded</code> or <code>api_key_spend_limit_exceeded</code>. Raising or removing the limit lets traffic resume.</p>
<h2>The holes that remain</h2>
<div class="card">
<p><strong>Monthly ≠ nightly.</strong> OpenAI hard limits are monthly. A loop at 3am can spend the whole month's allowance before anything stops it.</p>
<p><strong>Enforcement isn't instant.</strong> OpenAI says recorded spend can slightly exceed the configured amount while the limit takes effect.</p>
<p><strong>It only covers OpenAI.</strong> Your Anthropic, OpenRouter and coding-agent spend lives behind different switches, in different dashboards.</p>
</div>
<p>That gap — daily, cross-provider, agent-aware — is what the Hard-Limit Audit checks and the Guard Kit watches. The Kit's OpenAI brake uses this same per-key hard limit, so a pause is reversible: no key is deleted.</p>
{guide_cta()}
"""
    return page(f"/guides/{slug}/", title, desc, body, fetched,
                extra_head=article_jsonld(slug, title, desc), og_type="article")


def guide_anthropic(fetched: str) -> str:
    slug, title, desc = GUIDES[1]
    body = f"""
<h1>{esc(title)}</h1>
<p class="small">Last checked: {FACTS_CHECKED} · Facts follow Anthropic's <a href="https://platform.claude.com/docs/en/manage-claude/workspaces">Workspaces documentation</a> and <a href="https://support.claude.com/en/articles/9796807-create-and-manage-workspaces-in-the-claude-console">Help Center</a>.</p>
<h2>Two layers: organization and workspace</h2>
<p>The Claude API has a monthly spend limit for the whole <strong>organization</strong> and optional monthly spend limits per <strong>workspace</strong>. A workspace limit can keep a workspace below the organization limit; it can't raise it. If a workspace has no limit of its own, the organization limit applies.</p>
<h2>How to set them</h2>
<ol>
<li>Open <a href="https://platform.claude.com/settings/spend-limits">Spend limits</a> in the Claude Console and check the organization's monthly limit.</li>
<li>Move production and agent traffic out of the <strong>Default Workspace</strong> into workspaces of their own. API keys belong to the workspace they were created in, so create new keys there.</li>
<li>For each workspace, set a <em>Monthly spend limit</em> under its workspace limits.</li>
<li>Add an email notification below each limit, so you hear about it before the cap.</li>
</ol>
<h2>Watch out for the Default Workspace</h2>
<div class="card">
<p>Anthropic documents that a spend limit on the Default Workspace might not count or stop some usage there, and on some setups it can't be set at all. Only the organization limit reliably covers that usage. Keeping agents in their own workspaces avoids the problem.</p>
</div>
<h2>The holes that remain</h2>
<div class="card">
<p><strong>Monthly only.</strong> Workspace and organization limits are monthly. Nothing native stops one bad night.</p>
<p><strong>Disabling a key is manual.</strong> You can disable (and later re-enable) an API key in the Console — but only if someone is awake to do it. Deleting a key is permanent; disabling isn't.</p>
<p><strong>Reading spend programmatically needs an organization.</strong> The Admin API that reports usage and cost works for organization accounts, not individual ones.</p>
</div>
<p>The Guard Kit's Anthropic brake uses the reversible <em>disable</em> switch on the specific key that crossed your daily budget.</p>
{guide_cta()}
"""
    return page(f"/guides/{slug}/", title, desc, body, fetched,
                extra_head=article_jsonld(slug, title, desc), og_type="article")


def guide_openrouter(fetched: str) -> str:
    slug, title, desc = GUIDES[2]
    body = f"""
<h1>{esc(title)}</h1>
<p class="small">Last checked: {FACTS_CHECKED} · Facts follow OpenRouter's <a href="https://openrouter.ai/docs/api_reference/limits">limits documentation</a> and <a href="https://openrouter.ai/docs/guides/best-practices/capping-shared-agent-keys">guide to capping shared agent keys</a>.</p>
<h2>The one native daily cap</h2>
<p>OpenRouter lets every API key have its own credit <strong>limit</strong> with a <strong>reset</strong> of daily, weekly or monthly (daily resets at 00:00 UTC). When a key's spend reaches the limit, its requests fail until the window resets or you raise the limit. It is available on every plan. If you route agents through OpenRouter, this is the first thing to turn on.</p>
<h2>How to set it</h2>
<ol>
<li>Create one key per agent or service, so one runaway loop can't drain everything.</li>
<li>In the key settings, set a credit limit and choose the <em>Daily</em> reset.</li>
<li>If you use your own provider keys through OpenRouter (BYOK), switch on <em>Include BYOK usage in limit</em>. It is <strong>off by default</strong> — without it, BYOK usage doesn't count toward the key's limit.</li>
<li>To manage limits in code, use a management key: <code>PATCH /api/v1/keys/{{hash}}</code> with <code>limit</code>, <code>limit_reset</code> and <code>include_byok_in_limit</code>.</li>
</ol>
<h2>The holes that remain</h2>
<div class="card">
<p><strong>Not an exact ceiling.</strong> A request already in flight can finish and take spending past the limit. Leave headroom.</p>
<p><strong>It only covers OpenRouter.</strong> If the same agent also calls OpenAI or Anthropic directly, those calls fall under those providers' monthly caps.</p>
<p><strong>No alert before the wall.</strong> A key limit blocks at the cap; it doesn't warn you at 50% or 80%.</p>
</div>
<p>The Guard Kit adds 50/80/100% Slack alerts and a cross-provider daily budget, and uses OpenRouter's reversible <code>disabled</code> switch when that budget is hit.</p>
{guide_cta()}
"""
    return page(f"/guides/{slug}/", title, desc, body, fetched,
                extra_head=article_jsonld(slug, title, desc), og_type="article")


# ---------------------------------------------------------------- compare

# Facts from each vendor's own site, checked FACTS_CHECKED. Keep neutral and
# sourced: a comparison page that overclaims loses the trust it exists to earn.
COMPARE_ROWS = [
    # name, url, where it runs / who holds admin keys, providers, brake, price
    ("KeyBark", "https://keybark.com/",
     "Hosted service; your keys on their servers",
     "OpenAI, Anthropic, OpenRouter",
     "Opt-in kill switch (beta, paid plans)",
     "Free: 1 key · $12/mo · $29/mo"),
    ("BillCurfew", "https://billcurfew.com/pricing",
     "Hosted service; your keys on their servers",
     "OpenAI, Anthropic, OpenRouter",
     "Manual kill on all plans; auto-kill on paid (OpenAI key kill deletes the key)",
     "Free: 1 key · $19/mo · $49/mo"),
    ("Billfuse", "https://billfuse.dev/",
     "Hosted service; keys encrypted on their servers",
     "OpenAI, Anthropic, OpenRouter, Gemini",
     "Optional auto-pause at a monthly budget",
     "Free in early access; $9/mo announced"),
    ("Costbrake", "https://costbrake.com/",
     "Hosted service; your keys on their servers",
     "35 cloud and API providers",
     "Brakes on some providers, each confirmed by an admin",
     "Free · $12/mo · $39/mo"),
    ("keywatch", "https://github.com/Kartik-007/keywatch",
     "Open-source CLI on your machine + hourly GitHub Action",
     "OpenAI, Anthropic",
     "Disables a key after you confirm",
     "Free (MIT)"),
    ("Provider-native caps", "/guides/",
     "Built into each provider",
     "One provider each",
     "Monthly hard limits (OpenAI, Anthropic); daily per-key limits (OpenRouter)",
     "Free"),
]

COMPARE_FAQ = [
    ("Is a hosted spend-alert service unsafe?",
     "Not necessarily — the services above describe protecting the keys they store. It is a trust decision: an OpenAI or Anthropic admin key can read your organization's usage and change its keys. The Guard Kit exists for teams who would rather not make that decision."),
    ("Which should I pick if I only use OpenRouter?",
     "Start with OpenRouter's own free daily key limit. Add a watcher only if you want alerts before the wall or a single budget across several providers."),
    ("Which should I pick if I want zero setup?",
     "A hosted service with a free tier. The Guard Kit takes about ten minutes to deploy to your own Cloudflare account, and it is a preorder today."),
]


def compare_page(fetched: str) -> str:
    rows = "\n".join(
        f'<tr><td><a href="{esc(u)}" rel="noopener">{esc(n)}</a></td><td>{esc(w)}</td><td>{esc(p)}</td><td>{esc(b)}</td><td>{esc(pr)}</td></tr>'
        for n, u, w, p, b, pr in COMPARE_ROWS
    )
    body = f"""
<h1>AI spend guards compared: hosted services, open source and the Guard Kit</h1>
<p class="lede">There are now many good tools that watch OpenAI, Anthropic and OpenRouter spend. They differ on one thing most comparison tables skip: <strong>who ends up holding your admin keys</strong>.</p>
<p class="small">Facts are taken from each tool's own site and checked on {FACTS_CHECKED}. Prices and features change — follow the links before you decide.</p>
<div class="scroll"><table>
<tr><th>Tool</th><th>Where it runs / who holds the admin key</th><th>Providers</th><th>Can it stop spend?</th><th>Price</th></tr>
<tr class="us"><td><a href="/kit/">CostWarden Guard Kit</a><br><span class="pill warn">Preorder</span></td><td>Your own Cloudflare account; no third party holds any key</td><td>OpenAI, Anthropic, OpenRouter</td><td>Automatic, reversible pause at a <strong>daily</strong> budget: key hard limit (OpenAI), key disable (Anthropic, OpenRouter)</td><td><strong>$59 once</strong></td></tr>
{rows}
</table></div>

<h2>When the Guard Kit is the better fit</h2>
<div class="card">
<ul>
<li>You don't want a third party holding an admin key that can read your whole organization's usage and change its keys.</li>
<li>You want a <strong>daily</strong> budget across OpenAI, Anthropic and OpenRouter, not only monthly caps.</li>
<li>You'd rather pay once than add another $9–$19 monthly subscription.</li>
<li>You already use Cloudflare, or are happy to use its free Workers plan.</li>
</ul></div>
<h2>When something else is the better fit</h2>
<div class="card">
<ul>
<li>You want a dashboard, charts and history — the Guard Kit deliberately has none.</li>
<li>You need providers beyond OpenAI, Anthropic and OpenRouter — Costbrake covers 35.</li>
<li>You need to block individual requests before they happen — use a gateway such as LiteLLM.</li>
<li>You need it working today: the Guard Kit is a preorder, built only if it validates.</li>
</ul></div>

<h2>FAQ</h2>
{faq_html(COMPARE_FAQ)}
<p><a class="cta" href="/kit/">See how the Guard Kit works</a> <a class="cta secondary" href="/audit/">Run the free audit first</a></p>
"""
    return page("/compare/", "AI spend guards compared: KeyBark, BillCurfew, Billfuse, keywatch and CostWarden",
                "OpenAI, Anthropic and OpenRouter spend-alert tools compared: where each runs, who holds your admin keys, what each can stop, and the price.",
                body, fetched, extra_head=faq_jsonld(COMPARE_FAQ), wide=True)


# ---------------------------------------------------------------- kit

KIT_FAQ = [
    ("What do I receive?",
     "Access to the Worker source code, a Deploy to Cloudflare button, a setup guide and the FAQ. You own your copy and can read every line."),
    ("What keys does it need, and where do they live?",
     "An OpenAI admin key, an Anthropic admin key and/or an OpenRouter management key — only for the providers you use — plus a Slack webhook. They are stored as encrypted secrets in your own Cloudflare account. CostWarden never sees them."),
    ("What does it cost to run?",
     "The Kit is designed to fit Cloudflare's free Workers plan for a check every few minutes. Check Cloudflare's current plan limits for your own account."),
    ("How fast does it react?",
     "It checks on a schedule you set (every 5 minutes by default). Providers report usage with a delay, so it is a fast brake, not a wall."),
    ("What happens when it pauses a key?",
     "On OpenAI it sets a hard spend limit on the key; on Anthropic and OpenRouter it uses the key's disable switch. All three are reversible. It never deletes a key, and it posts to Slack exactly what it paused and how to undo it."),
    ("Is there a refund?",
     "Yes. Preorders can be cancelled any time before release for a full refund, and if the Kit doesn't reach 5 preorders in the validation window, every preorder is refunded."),
]


def kit_page(fetched: str) -> str:
    body = f"""
<p><span class="pill warn">Preorder</span></p>
<h1>The Guard Kit: a daily AI spend brake that runs in your account</h1>
<p class="lede">A Cloudflare Worker you deploy in about ten minutes. It checks OpenAI, Anthropic and OpenRouter spend against a <strong>daily</strong> budget, warns your Slack, and pauses the runaway key — without your admin keys ever leaving your Cloudflare account.</p>
<p><span class="price">$59</span> one-time · no subscription · cancel for a full refund any time before release</p>
<p><a class="cta" href="{GUMROAD_PREORDER_URL}">Preorder the Guard Kit — $59</a></p>
<p class="small">Checkout is handled by Gumroad.</p>

<h2>How it works</h2>
<ol class="steps">
<li><strong>Deploy</strong> to your own Cloudflare account with one click.</li>
<li><strong>Paste keys as secrets:</strong> an admin key per provider you use, and a Slack webhook. They stay in your account.</li>
<li><strong>Set one number:</strong> your daily budget, across all providers or per provider.</li>
<li><strong>Sleep.</strong> Every few minutes it reads today's spend. At 50% and 80% it posts to Slack. At 100% it pauses the key that is spending, and tells you how to undo it.</li>
</ol>

<h2>Why teams choose it over a hosted watcher</h2>
<div class="grid">
<div class="card"><h3>No one else holds your admin keys</h3><p>To watch spend and stop a key, a hosted service has to keep your provider admin keys. The Kit runs where your keys already are.</p></div>
<div class="card"><h3>Daily, across three providers</h3><p>OpenAI and Anthropic caps are monthly. The Kit enforces a daily budget across OpenAI, Anthropic and OpenRouter.</p></div>
<div class="card"><h3>Reversible brakes only</h3><p>It never deletes a key. OpenAI keys get a hard limit; Anthropic and OpenRouter keys are disabled, and you switch them back on.</p></div>
<div class="card"><h3>Pay once</h3><p>$59 once vs $108–$228 a year for hosted plans at $9–$19 a month. <a href="/compare/">See the comparison</a>.</p></div>
</div>

<h2>What it deliberately is not</h2>
<div class="card">
<p>Not a hosted SaaS. Not a proxy — it cannot block a single request before it happens, and billing data lags at every provider, so treat it as a fast brake, not a wall. Not an observability platform: no traces, no evals, no dashboards you'll never open. Keep each provider's own hard limit switched on as the outer wall — <a href="/guides/">the guides show how</a>.</p></div>

<h2>The honest deal</h2>
<div class="card">
<p><strong>Built only if it validates:</strong> if we don't reach 5 preorders in the validation window, all preorders are refunded and the Kit won't be built.</p>
<p><strong>Support:</strong> documentation and FAQ only. CostWarden is one person with no maintenance operation — the Kit is designed so it needs none: it runs on your Cloudflare account, on your schedule.</p>
<p><strong>Updates:</strong> published as releases; taking them is optional and always your choice.</p>
<p><strong>Refunds:</strong> preorders can be cancelled any time before release for a full refund.</p></div>

<h2>FAQ</h2>
{faq_html(KIT_FAQ)}
<p><a class="cta" href="{GUMROAD_PREORDER_URL}">Preorder the Guard Kit — $59</a></p>
<p class="small">Not sure you need it yet? The free <a href="/audit/">Hard-Limit Audit</a> shows you exactly which holes the Kit would close.</p>
"""
    head = faq_jsonld(KIT_FAQ) + jsonld({
        "@context": "https://schema.org", "@type": "SoftwareApplication",
        "name": "CostWarden Guard Kit", "url": SITE + "/kit/",
        "applicationCategory": "DeveloperApplication", "operatingSystem": "Cloudflare Workers",
        "description": "Self-hosted daily spend brake for OpenAI, Anthropic and OpenRouter API keys.",
        "offers": {"@type": "Offer", "price": "59", "priceCurrency": "USD",
                   "availability": "https://schema.org/PreOrder", "url": GUMROAD_PREORDER_URL},
    })
    return page("/kit/", "The Guard Kit — a self-hosted daily AI spend brake",
                "A self-hosted daily budget brake for OpenAI, Anthropic and OpenRouter. Runs in your Cloudflare account, pauses runaway keys reversibly, $59 once.",
                body, fetched, extra_head=head)


# ---------------------------------------------------------------- build

FAVICON = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M8 6h48v30L32 60 8 36z" fill="#0e7a4f"/><path d="M20 30l9 9 16-17" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>
"""


def main() -> int:
    prices_path = ROOT / "data" / "prices.json"
    if not prices_path.exists():
        print("error: data/prices.json missing — run fetch_data.py first")
        return 1
    prices = json.loads(prices_path.read_text(encoding="utf-8"))
    fetched = prices.get("fetched", "unknown")

    if DIST.exists():
        shutil.rmtree(DIST)
    (DIST / "assets").mkdir(parents=True)

    for name in ("audit-logic.js", "audit-ui.js", "calc-logic.js", "calc-ui.js"):
        shutil.copy(ROOT / "assets" / name, DIST / "assets" / name)
    shutil.copy(ROOT / "assets" / "og.png", DIST / "og.png")
    (DIST / "favicon.svg").write_text(FAVICON, encoding="utf-8")

    pages = {
        "/": lp(fetched),
        "/audit/": audit_page(fetched),
        "/calculator/": calculator_page(fetched, prices),
        "/guides/": guides_index(fetched),
        "/guides/openai-spending-limit/": guide_openai(fetched),
        "/guides/anthropic-spend-limit/": guide_anthropic(fetched),
        "/guides/openrouter-daily-key-limit/": guide_openrouter(fetched),
        "/compare/": compare_page(fetched),
        "/kit/": kit_page(fetched),
    }
    for url_path, doc in pages.items():
        out = DIST / url_path.strip("/") / "index.html" if url_path != "/" else DIST / "index.html"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(doc, encoding="utf-8")
        print(f"wrote {out.relative_to(ROOT)} ({len(doc)} bytes)")

    sitemap = ['<?xml version="1.0" encoding="UTF-8"?>',
               '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sitemap += [f"<url><loc>{SITE}{p}</loc></url>" for p in pages]
    sitemap.append("</urlset>")
    (DIST / "sitemap.xml").write_text("\n".join(sitemap) + "\n", encoding="utf-8")
    (DIST / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n", encoding="utf-8")

    print(f"build complete: {len(pages)} pages + sitemap.xml, robots.txt, og.png, favicon.svg; "
          f"prices fetched {fetched}, {len(prices['models'])} models; "
          f"analytics beacon {'ON' if CF_ANALYTICS_TOKEN else 'off (no CF_ANALYTICS_TOKEN)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
