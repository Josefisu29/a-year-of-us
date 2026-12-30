# Celebration Animation Library & Animation Director

**Product:** A Year of Us — *Moments We Count Together*  
**Module Root:** `src/celebration-animations/`

---

## 1. Architecture Overview

The Celebration Animation Library is a modular, zero-extra-dependency motion ecosystem built on React, TypeScript, CSS 3D transforms, inline SVG, and DPR-aware 2D Canvas (`useManagedCanvas`). It integrates directly with the Living Countdown Engine (`CinematicCountdownStage`), Admin Dashboard (`EventAdminConsole`), and a standalone interactive `Motion library` preview gallery.

### Core Modules
- **`core/types.ts`** — Unified TypeScript interfaces for animation metadata, presets, event assignments, published config, story messages, and runtime render props.
- **`core/AnimationRegistry.ts`** — Registers all 30 original animations with unique IDs (`01`–`30`), group classifications, renderer types, supported themes/stages, performance tiers, reduced-motion alternatives, compatibility rules, and particle budget scaling.
- **`core/EventThemeResolver.ts`** — Deterministically pairs general and personal countdowns (New Year, Christmas, Valentine's Day, Birthdays, Graduations, Weddings, Anniversaries, Cultural, National, Seasonal) with appropriate presets, mechanics, atmospheres, celebrations, and transitions.
- **`core/AnimationDirector.ts`** — Coordinates primary and supporting visual layers according to countdown stage, Countdown Story & Message Engine (`Message of the Moment`), motion accessibility preferences, performance profiles, and published admin overrides.
- **`core/AnimationScheduler.ts`** — Manages sequence timing (`start`, `pause`, `resume`, `stop`, `seek`, `selectStep`, `transitionStage`, `cancelObsolete`, `reconnect`, `dispose`) without ever replacing or mutating the authoritative countdown clock.
- **`core/useManagedCanvas.ts`** — Shared Canvas 2D lifecycle hook featuring DPR capping, `ResizeObserver`, `IntersectionObserver` + `visibilitychange` auto-pause, static reduced-motion rendering, and full `requestAnimationFrame` cleanup.
- **`CelebrationAnimationEngine.tsx`** — Central dispatcher wrapped in `AnimationErrorBoundary` so decorative motion failures can never break or hide a countdown stage.
- **`configuration/animationConfigStore.ts`** — Persists user motion/performance preferences, offline published configuration cache, isolated admin studio drafts, and authenticated server publishing (`GET /api/countdowns/animations/config` & `PUT /api/countdowns/admin/animations/config`).

---

## 2. The 30 Original Animation Modules

### Group A — Countdown Mechanics (`countdown/CountdownMechanicsAnimations.tsx`)
| Code | ID | Name | Renderer |
| --- | --- | --- | --- |
| `01` | `01-grand-flip-clock` | Grand Flip Clock | CSS 3D |
| `02` | `02-split-flap-countdown` | Split-Flap Countdown | CSS 3D |
| `03` | `03-3d-cube-countdown` | 3D Cube Countdown | CSS 3D |
| `04` | `04-midnight-clock-sweep` | Midnight Clock Sweep | SVG |
| `05` | `05-infinite-countdown-rings` | Infinite Countdown Rings | SVG |
| `06` | `06-golden-hourglass` | Golden Hourglass | SVG |

### Group B — Cinematic Typography (`typography/CinematicTypographyAnimations.tsx`)
| Code | ID | Name | Renderer |
| --- | --- | --- | --- |
| `07` | `07-cinematic-word-reveal` | Cinematic Word Reveal | CSS 3D |
| `08` | `08-giant-numeral-takeover` | Giant Numeral Takeover | CSS 3D |
| `09` | `09-pulse-beat-numbers` | Pulse-Beat Numbers | CSS 3D |
| `10` | `10-particle-number-morph` | Particle Number Morph | Canvas 2D |
| `11` | `11-metallic-letter-draw` | Metallic Letter Draw | SVG |
| `12` | `12-freeze-and-reveal-impact` | Freeze-and-Reveal Impact | Hybrid |

### Group C — Atmospheric Environments (`atmosphere/AtmosphericAnimations.tsx`)
| Code | ID | Name | Renderer |
| --- | --- | --- | --- |
| `13` | `13-golden-dust-universe` | Golden Dust Universe | Canvas 2D |
| `14` | `14-aurora-curtains` | Aurora Curtains | CSS 3D |
| `15` | `15-divine-light-reveal` | Divine Light Reveal | CSS 3D |
| `16` | `16-cinematic-parallax-world` | Cinematic Parallax World | CSS 3D |
| `17` | `17-constellation-formation` | Constellation Formation | Canvas 2D |
| `18` | `18-snowfall-crystal-drift` | Snowfall and Crystal Drift | Canvas 2D |

### Group D — Celebration Animations (`celebrations/CelebrationAnimations.tsx`)
| Code | ID | Name | Renderer |
| --- | --- | --- | --- |
| `19` | `19-grand-fireworks-engine` | Grand Fireworks Engine | Canvas 2D |
| `20` | `20-confetti-explosion` | Confetti Explosion | Canvas 2D |
| `21` | `21-floating-celebration-balloons` | Floating Celebration Balloons | Hybrid |
| `22` | `22-christmas-light-symphony` | Christmas Light Symphony | SVG |
| `23` | `23-rose-petal-heart` | Rose Petal Heart | Canvas 2D |
| `24` | `24-ribbon-streamer-celebration` | Ribbon and Streamer Celebration | Canvas 2D |

### Group E — Narrative Transitions (`transitions/NarrativeTransitionAnimations.tsx`)
| Code | ID | Name | Renderer |
| --- | --- | --- | --- |
| `25` | `25-calendar-page-transformation` | Calendar Page Transformation | CSS 3D |
| `26` | `26-magical-gift-reveal` | Magical Gift Reveal | Hybrid |
| `27` | `27-love-letter-unfold` | Love Letter Unfold | CSS 3D |
| `28` | `28-graduation-flight` | Graduation Flight | Hybrid |
| `29` | `29-liquid-portal-transition` | Liquid Portal Transition | SVG |
| `30` | `30-global-celebration-wave` | Global Celebration Wave | SVG |

---

## 3. Initial Editable Choreography Presets

1. **New Year — The Midnight Spectacle**: `04 → 13 → 17 → 08 → 14 → 19 → 10 → 12`
2. **Christmas — The Season of Wonder**: `18 → 15 → 22 → 25 → 26 → 12 → 20`
3. **Valentine's Day — The Language of Love**: `14 → 23 → 27 → 07 → 11 → 29`
4. **Birthday — Your Moment to Shine**: `03 → 21 → 20 → 08 → 19 → 12`
5. **Graduation — The Next Chapter**: `04 → 16 → 11 → 28 → 10 → 12`

All presets can be reordered, tuned, duplicated, or extended with custom presets in **Celebration Motion Studio** (`EventAdminConsole` → `Celebration Motion Studio (30)`). Draft changes remain isolated until an authenticated administrator confirms and publishes them.

---

## 4. Accessibility, Performance & Offline Resilience

- **Motion Preferences**: Supports `Full`, `Reduced` (caps intensity & switches Canvas animations to calm static frames), `Minimal` (disables supporting layers & renders pure readable typography/clock), and `Paused`. Honors `prefers-reduced-motion: reduce` automatically.
- **Performance Profiles**: `Low`, `Balanced`, and `High` dynamically scale Canvas particle budgets and DPR ceilings (`useManagedCanvas`), and automatically pause off-screen or background-tab loops.
- **Failure & Offline Isolation**: Every renderer is wrapped in `AnimationErrorBoundary`, and published configurations are cached locally so events render seamlessly offline.

---

## 5. Automated Verification

Run the dedicated unit suite covering all 30 registered animations, presets, Director, Scheduler, and Theme Resolver:

```bash
npx tsx --test tests/celebration-animations.test.ts
```
