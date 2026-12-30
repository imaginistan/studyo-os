<p align="center"><img src="public/marka/studyo-os-logo.png" alt="Stüdyo OS · Imagination to power" width="320"></p>
<p align="center">
  <a href="https://studyo-os.org"><b>studyo-os.org</b></a> ·
  <a href="https://studyo-os.org/demos/">Live demos</a> ·
  <a href="LICENSE">AGPL-3.0-or-later</a> ·
  <a href="README.tr.md">Türkçe</a>
</p>

# Stüdyo OS

**A sovereign, local-first production studio for displaced and independent creators: film, animation and cultural publishing, run by a team of AI agents on a laptop without a GPU, and owned entirely by the people who use it.**

> **Lead creators:** Esat Kaya & Ahmet Argiş
> **Live showcase:** [studyo-os.org](https://studyo-os.org) · **Source:** [github.com/imaginistan/studyo-os](https://github.com/imaginistan/studyo-os)
> Free software under the GNU AGPLv3. Every work you make with it belongs to you alone.

---

## Manifesto: imagination to power

The tools that independent storytellers depend on are being enclosed. Writing, editing, voice, image and distribution are moving into a handful of cloud platforms that rent intelligence by the month, train on what creators upload, decide what can be said, and disappear the day the business model changes. For a filmmaker in exile, a journalist working under censorship or a fanzine collective on a stadium terrace, that is not a convenience problem. It is a question of who is allowed to make culture at all.

Stüdyo OS is our answer. It is a complete creative studio that fits in **one folder**: copy it to a USB stick, plug it into any computer, and a council of 25 specialist agents (director, dramaturg, screenwriter, animator, editor, magazine editor, composer, producer, critic) is ready to work, offline, on a free local model. Nothing leaves the machine unless the creator approves it. Nothing the creator makes is owned by us.

Three principles shape every line of code:

1. **Sovereignty over convenience.** Local models first, open model providers second, paid APIs only behind an explicit approval. The studio keeps working when the internet, the payment card or the platform does not.
2. **Taste belongs to the artist.** Agents are not prompt templates producing generic content. Every approval, rejection and revision becomes the creator's own aesthetic memory (the *Taste Engine*), so the studio learns *their* voice, not the median of the internet.
3. **Depth over speed.** Agents work through creative constraints (Oblique-Strategies-style cards), dialectical critique (thesis, antithesis, synthesis) and cross-disciplinary transfer, because the goal is artistic dissent, not plastic templates.

The founding text, in full: [Manifesto (EN)](config/manifesto.en.md) · [Manifesto (TR)](config/manifesto.md) · [Studio Principles](config/ilkeler.en.md)

---

## What works today

Stüdyo OS is a working prototype (about 21,000 lines of TypeScript), used daily by its creators on a CPU-only laptop.

| Capability | What it does |
|---|---|
| **Virtual atelier** | An isometric 3D studio (Three.js) with rooms for Screenwriting, Visual Art & Cinema, Culture Magazine, Music & Sound, Production, Technical Service and a Creative Council. A 2D light mode opens automatically on weak hardware and phones. |
| **25-agent orchestration** | The Chief Director splits a brief into up to four tasks and runs departments in parallel; responses stream live. Talk to any agent with `@name`. |
| **Model-agnostic AI layer** | One `Base URL + API key + model` setting reaches any OpenAI-compatible engine: Ollama, LM Studio, llama.cpp (offline) or OpenRouter, Groq, DeepSeek (open models). A *light local profile* is tuned for old laptops without a GPU. |
| **Taste Engine (3-layer memory)** | Manifesto in every agent's context; approvals and rejections saved as DPO/LoRA-ready `chosen/rejected` pairs; lessons and per-agent *learned principles* that evolve with use. |
| **Human-in-the-loop** | An Approval Center for every sensitive output and every paid generation. A Producer (Gatekeeper) agent steps in at the third revision. |
| **Free media pipeline** | Edge-TTS voice-over, FFmpeg editing (titles, Ken Burns, crossfades, ducking, Turkish subtitles), free Hugging Face image/music/video endpoints; paid "hero" APIs are opt-in only. |
| **Documentary Desk** | A nine-step documentary line with gates enforced on the server: a claim counts as verified only after the filmmaker has opened two independent sources, footage needs recorded consent and usage rights, and every segment is fact-checked again after the cut. Local transcription (faster-whisper), FFmpeg assembly and a technical report run on the CPU. |
| **Industry-standard exports** | `.fountain` screenplays, pitch decks and magazine PDFs, `.csv` breakdowns, `.mp4` animatics, `.studyo` kit packages, and the serverless **Reading Room**. |
| **Reading Room (`.html`)** | A single self-contained HTML file (fonts, images and audio embedded) that opens in any browser with no server, carries reader notes, and can end with a **0%-commission support block**: the artist's own Open Collective, Steady, Ko-fi, Stripe or IBAN/QR link and a concrete production goal. |
| **MCP both ways** | Agents call external MCP tools (each only its own allow-list); Stüdyo OS is itself an MCP server at `http://localhost:3333/api/mcp`. |
| **Bilingual** | Turkish and English interface with a one-click `TR | EN` toggle; agents can reply in either language. |
| **Starter projects** | Two ready-made templates: an animated short pilot about displacement and creative resistance, and an uncensored fanzine for an independent supporters' collective. Their Reading Room exports are live at [studyo-os.org/demos](https://studyo-os.org/demos/). |

---

## Architecture

```
┌─────────────── Browser (React 19, Three.js / R3F, Tailwind, next-intl) ───────────────┐
│  3D / 2D atelier · live chat (SSE) · Approval Center · Agent Studio · Exports          │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │ localhost:3333
┌──────────────────────── Next.js 16 on Node.js 22 (TypeScript) ─────────────────────────┐
│ Orchestrator ─ Director plan → parallel department agents → Gatekeeper                 │
│ Model router ─ Vercel AI SDK · OpenAI-compatible endpoint · Ollama queue · fallbacks   │
│ Taste Engine ─ taste_feedback · preferences.jsonl (DPO) · lessons · learned principles │
│ Media        ─ FFmpeg · Edge-TTS · Hugging Face · ComfyUI (optional) · approved APIs   │
│ MCP          ─ client manager (stdio / HTTP / SSE) + outward MCP server                │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
          ./data/  (SQLite in WAL mode via better-sqlite3 + Drizzle, memory, exports)
```

- **Language & runtime:** TypeScript, Node.js ≥ 22, Next.js 16 (App Router), React 19.
- **Interface:** Three.js with React Three Fiber, Tailwind CSS 4, offline fonts, next-intl (`locales/tr.json`, `locales/en.json`).
- **Storage:** SQLite (`better-sqlite3`, WAL mode, timeouts and recovery so agents never hang the UI) + Drizzle ORM; everything under `./data/`.
- **AI:** Vercel AI SDK with an OpenAI-compatible provider layer (Ollama, LM Studio, llama.cpp, OpenRouter, Groq, DeepSeek) plus optional Anthropic and Gemini adapters.
- **Media:** FFmpeg (called as a separate program), Edge-TTS, Hugging Face Spaces, optional local ComfyUI.
- **Protocols:** Model Context Protocol (`@modelcontextprotocol/sdk`) in both directions.

Design documents: [ARCHITECTURE.md](ARCHITECTURE.md) · [MODEL_STACK_2026.md](MODEL_STACK_2026.md) · [CLAUDE.md](CLAUDE.md) (build brief, Turkish).

---

## Quick start

Requirements: Node.js 22+, FFmpeg (optional, for video). No GPU needed.

```bash
git clone https://github.com/imaginistan/studyo-os.git
cd studyo-os
./baslat.sh          # macOS / Linux
baslat.bat           # Windows
```

Open http://localhost:3333 and click **TR | EN** in the top bar to switch the interface to English.

By default the studio is reachable only from this computer. To use it from a phone or a co-writer's computer on the same network, turn on **Settings → Phone and co-writer** and pair the device with the code shown there.

Manual setup: `npm install` → `npm run db:init` → `npm run dev`.

**Connect a model (offline, free):**

```bash
ollama pull gemma4:e4b     # small model that runs on a CPU-only laptop
```

Stüdyo OS finds Ollama on `http://localhost:11434` automatically. To use another engine, open **Settings → Model connection** and enter a base URL, an optional key and a model name, for example:

| Engine | Base URL |
|---|---|
| Ollama | `http://localhost:11434/v1` |
| LM Studio | `http://localhost:1234/v1` |
| llama.cpp server | `http://localhost:8080/v1` |
| OpenRouter | `https://openrouter.ai/api/v1` |
| Groq | `https://api.groq.com/openai/v1` |
| DeepSeek | `https://api.deepseek.com/v1` |

Keys are written to `.env.local` from the Settings screen (only from the local machine) and never into the code.

**Portable by design:** the whole studio, its database, memory and outputs live in one folder. Move it to a USB stick and run the launcher on another computer; the native SQLite module is rebuilt automatically if the operating system changes.

---

## Live showcase

- **Project site:** [studyo-os.org](https://studyo-os.org)
- **Reading Room demo 1:** *[The Weight of Keys](https://studyo-os.org/demos/anahtarlarin-agirligi.html)*: animated short pilot on displacement and creative resistance.
- **Reading Room demo 2:** *[Terrace Without Permission](https://studyo-os.org/demos/izinsiz-tribun.html)*: an uncensored local supporters' fanzine.

Both files were exported by Stüdyo OS and run with no server: download them, open them offline, share them by USB.

---

## 2027 roadmap

1. **Open model bridge (MCP + CLI).** A command-line interface and a hardened MCP server so any open model, editor or agent runtime can drive the studio, and so the studio can run headless on a community server, a library computer or a Raspberry-class device.
2. **Sovereign light profile.** Curated small open models, quantised presets and a fully offline installer on a USB image for creators without a GPU or a stable connection.
3. **Reading Room network.** Signed, versioned `.html` works that can be mirrored peer-to-peer, with reader notes flowing back to the artist and a 0%-commission support layer.
4. **Taste Engine training.** One-click export of the creator's accumulated preference data to train their own LoRA/DPO adapter locally, so the model literally learns their aesthetic and stays theirs.
5. **A cooperative to sustain creators.** A non-profit Belgian association (ASBL/VZW) that maintains Stüdyo OS as public infrastructure and pays a regular salary to displaced and independent creators who produce with it and train new users, funded by grants, institutions and solidarity memberships, never by selling user data or taking a cut of artists' income.

---

## Contributing

Issues and pull requests are welcome, in English or Turkish. Interface strings live in `locales/`; to add a language, copy `locales/en.json`, translate it and register the code in `i18n/config.ts` (right-to-left languages are supported). Please keep the defaults free and local: paid services must stay opt-in.

## License

Stüdyo OS is licensed under the **GNU Affero General Public License v3.0 or later** ([LICENSE](LICENSE)).

- **Your works are yours.** Screenplays, films, animations, fanzines, images, audio and `.html` Reading Rooms you create with Stüdyo OS are not covered by the AGPL, including the template fragments embedded in exports. Copyright belongs entirely to the creator. See the [Output Exception](LICENSE-EXCEPTION.md) (an additional permission under AGPLv3 Section 7).
- **The software stays free.** Anyone who modifies Stüdyo OS and distributes it, or offers it to others over a network, must share the source code under the same license.
- The licenses of the AI models you use still apply. Third-party components and license history: [NOTICE](NOTICE.md).

Copyright © 2026 Esat Kaya, Ahmet Argiş and Stüdyo OS contributors.
