# Gauntlet Loop: Gratitude & Wellbeing Features

## Run Started
Tuesday, Dec 8, 2026, 5:50 AM (UTC)

## Priority Features

### 1. Gratitude Lanterns in Empyrean ⏳ IN PROGRESS
**Goal**: Player types one thing they're grateful for and releases a glowing lantern that drifts into the sky. A sky full of lanterns can be clicked to read.

**Requirements**:
- [ ] Input UI for typing gratitude message
- [ ] Lantern 3D model/visual (glowing orb with text)
- [ ] Physics for drifting upward
- [ ] Click interaction to read lanterns
- [ ] Local storage persistence
- [ ] (Optional) Supabase integration for shared lanterns with moderation

**Tests**:
- [ ] Typecheck passes
- [ ] Build passes
- [ ] Screenshot: Input UI
- [ ] Screenshot: Lantern drifting
- [ ] Screenshot: Multiple lanterns in sky
- [ ] Screenshot: Reading a lantern
- [ ] Mobile/touch works

**Critic Pass**:
- [ ] Biggest gap identified
- [ ] Gap fixed

### 2. Breathing Pool in Empyrean ⏳ PENDING
**Goal**: A still pool whose light and water rise and fall in a slow breath cycle (4s in, 6s out). Near it, jetpack slows and an optional subtle breath guide appears.

**Requirements**:
- [ ] Pool geometry and location
- [ ] Animated lighting (breath cycle)
- [ ] Water surface animation
- [ ] Proximity detection
- [ ] Jetpack speed reduction
- [ ] Breath guide UI (optional, subtle)

**Tests**:
- [ ] Typecheck passes
- [ ] Build passes
- [ ] Screenshot: Pool at rest
- [ ] Screenshot: Pool breathing (peak)
- [ ] Screenshot: Breath guide visible
- [ ] Mobile works

**Critic Pass**:
- [ ] Biggest gap identified
- [ ] Gap fixed

### 3. Additional Wellbeing Features ⏳ PENDING
**Options**:
- Quiet overlook with gratitude prompt
- Mindful-minutes counter
- Other small touches as time allows

### 4. Lanterns in Horizon Garden ⏳ PENDING
**Goal**: Lightweight version of gratitude lanterns for Horizon Garden

---

## Progress Log
*(Each round logs timestamp, what was done, test results, critic feedback)*

### Round 1 - Setup & Lanterns Implementation
**Time**: 5:50 AM - 6:15 AM UTC

**Setup**:
- Created branch: cursor/gratitude-wellbeing-features-8907
- Analyzed codebase structure
- Located Supabase integration pattern
- Created gauntlet tracking files
- Installed dependencies (npm install)

**Lanterns Implementation**:
- ✅ Created `src/empyrean/lanterns.ts` system
  - Floating spheres with point lights
  - Drift upward with lateral motion
  - Fade out at high altitude
  - Click interaction to read messages
- ✅ Created `src/components/EmpyreanGratitudeLantern.tsx` UI
  - Input modal for typing gratitude
  - Reading modal for viewing lantern messages
  - Button to trigger release
- ✅ Created `src/empyrean/lanternStorage.ts` for persistence
  - Local storage save/load
  - 7-day expiration
  - Auto-save every 30 seconds
- ✅ Integrated into world.ts
  - Added to systems list
  - Exposed on EmpyreanWorld interface
- ✅ Integrated into Empyrean.tsx
  - Import and mount UI component
  - Restore lanterns on startup
  - Handle release callback
- ✅ Typecheck passed
- ✅ Build passed
- ✅ Committed to branch

**Tests Needed**:
- [ ] Screenshot: Input UI
- [ ] Screenshot: Lantern drifting
- [ ] Screenshot: Multiple lanterns in sky
- [ ] Screenshot: Reading a lantern
- [ ] Mobile/touch functionality
- [ ] Critic pass

