# Royal Cash | Home poker tournament design brief

## Read this first — plan, present, then wait for my approval

**I want you to use this brief as a starting point for designing the new tournament page. Your first assignment is to plan the experience and show me how you would build it. Stop after presenting the proposal and wait for my explicit approval before you start implementation.**

You have room to make design decisions. Review the current Royal Cash app, especially the group list, group detail page, cash table setup, live game view and navigation. Use your own judgment about what belongs on the new page, what deserves a separate screen and what can be left out. You do not need to follow every suggestion here. Explain where you would take a different approach and why it would work better for our players.

### What I want to see before you build anything

1. Show me where the tournament entry point belongs next to cash games. Include your recommendation on whether the home screen should change and how existing users will still find their cash tables.
2. Walk me through the proposed experience from creating a tournament to announcing the winner. Explain what the host controls and what players see.
3. Show me a visual proposal using annotated wireframes or static mockups. Include the entry point, setup flow, live tournament page in portrait, automatic TV mode when the phone rotates to landscape, and the shared TV view. Show how the layout handles a blind change, a break and a paused clock. Use the existing Hebrew right-to-left interface as the primary design context.
4. Explain how you would build it in the current project. Identify reusable components, proposed changes to data and permissions, how phones and the TV stay synchronized, and how you would test that behavior.
5. Recommend a first release, give me the proposed order of work, and flag trade-offs or decisions that need my input.

**End your first response by asking me to review the proposal.** Until I explicitly approve implementation, keep the work at the planning and presentation stage. Do not write implementation code, edit the app, create migrations, change the database or deploy anything. If I request design revisions, show me the revised proposal and wait again. A request for changes or feedback on a mockup is not approval to build.

---

## Product intent

A host should be able to start a poker tournament in an existing Royal Cash group as easily as opening a cash table. Everyone following the tournament on their phone should see the same countdown, current blinds and next change. A shared TV should show the same live information across the room. The tournament should continue when the host locks their phone or takes a call.

These outcomes matter most. The screens, defaults, technical approaches and release boundaries below are suggestions for discussion. Propose alternatives where they improve the experience.

## A typical poker night

The host chooses a group, selects players, opens a lobby and connects a TV. Once everyone is seated, the host starts the clock. During play, the group records entries and eliminations without logging every hand. At the end, the host confirms the finishing order, prizes and settlement.

A possible first release would support a single physical table of 2–10 active players playing no-limit Texas Hold’em. A tournament and a cash game could run in the same group. Consider leaving multi-table balancing, bounties, add-ons, negotiated prize deals and leagues for a later release.

## Home, group and navigation

- **My groups.** Consider a live game card above the group list showing the group name, game type and a quick return action. For tournaments, include the level, blinds and countdown. If several games are live, prioritize the one the user last viewed and offer access to the others. With no live games, start with the group list. Preserve group creation, joining by invitation and the existing empty state.
- **Group detail.** One option is to replace “New game” with two equal-sized actions. In Hebrew, put “שולחן קאש” on the right in solid gold and “טורניר חדש” on the left with a trophy and gold outline. Keep player and invitation actions nearby. If fewer than two players are available, explain how to add players. Preserve history, unfinalized results and records. Distinguish cash and tournament entries.
- **Elsewhere in the app.** Consider extending the existing floating return shortcut to show the level and time remaining while users visit odds, preflop or profile screens. Avoid duplicating the shortcut on screens already showing the live event. Check whether the four existing navigation tabs can stay unchanged.
- **Visual language.** Start from the existing dark background (#0f0f0f), surface (#1a1a1a), raised surface (#242424) and gold accent (#c9a84c). Pair connection and pause colors with text. Consider 12–16 px card corners, 48 px touch targets and bottom sheets for editing or confirmation. Support Hebrew and English. Use tabular digits and left-to-right formatting for countdowns, blinds and money inside RTL layouts.

## Tournament setup and lobby

Aim for a setup flow a returning host can complete in under a minute. A short form with expandable advanced options is one possible solution.

- Suggest a name based on the day, a buy-in in the group currency and a starting stack in chips. Reuse the group’s default buy-in as a suggestion without changing the cash game settings. Show starting depth in big blinds. For example, 10,000 chips at 50 / 100 gives each player 100 BB. Chips have no cash conversion rate.
- Offer editable quick, standard and deep presets with 10, 15 and 20 minutes per level. Let the host edit duration, small blind, big blind and ante. Show breaks as separate rows. Consider duplicating and reordering levels, displaying elapsed schedule time and checking values against available chip denominations. Avoid promising a fixed finish time.
- Consider optional late registration, a re-entry limit per player, separate closing levels, big blind ante (BBA), alerts and payouts. A simple default could turn off late registration, re-entry and antes. When BBA is enabled, suggest one big blind from level 3 and show it explicitly in the schedule.
- Select existing group players or add a player through the familiar cash flow. Consider optional random seating and an initial dealer draw.
- Opening the lobby should let the host invite people, edit settings, connect the display and assign a deputy. Starting the tournament should confirm attendance, record one entry per starter and start the clock together.
- Consider limiting changes to the host and appointed deputy, with a recovery path for the group owner. Players can follow the clock, structure, standings and prizes. Opening a spectator link should never register a player.

### Example standard structure

| Level | Small blind / Big blind | Duration |
|---|---|---|
| 1 | 50 / 100 | 15 min |
| 2 | 75 / 150 | 15 min |
| 3 | 100 / 200 | 15 min |
| 4 | 150 / 300 | 15 min |
| Break | Optional removal of 25-value chips | 10 min |
| 5 | 200 / 400 | 15 min |
| 6 | 300 / 600 | 15 min |
| 7 | 400 / 800 | 15 min |
| 8 | 500 / 1,000 | 15 min |
| 9 | 600 / 1,200 | 15 min |
| 10 | 800 / 1,600 | 15 min |
| 11 | 1,000 / 2,000 | 15 min |
| 12 | 1,500 / 3,000 | 15 min |

If play outlasts the schedule, consider keeping the final blinds in effect and allowing the host to add levels. The clock alone should never declare a winner.

## Live tournament page

**Player view.** Make the countdown and current blinds readable at a glance. Show the level, remaining-time bar, ante when enabled, next change and time to the next break. Secondary information could include players remaining out of unique participants, average stack and prize pool. Offer access to the schedule, players and payouts. Avoid showing individual stacks or a chip leader unless someone records actual counts.

**Host view.** Keep the clock visible while giving quick access to pause, resume and player management. Less frequent controls could include time corrections, a confirmed level skip, future schedule edits, TV pairing and the event log. Pause should preserve the exact remaining time. Scheduled breaks have their own countdown and end automatically unless paused. Warn before a manual change would close registration or skip a break. A time correction should not silently reopen registration.

**Level changes.** Consider a one-minute warning. At zero, advance the clock and make clear that the new blinds apply to the next hand. A hand already in progress continues at its original limits under [Poker TDA Rule 25](https://www.pokertda.com/view-poker-tda-rules/). During a break, show the return blinds and remind players to finish the current hand. Prefer one designated audio device with an explicit sound check. Use visible cues as well. Do not rely on locked phones playing alerts.

**Entries and eliminations.** Check seat availability and registration deadlines. Confirm the player’s name before recording an elimination. When eligible, offer a fresh stack at the original price or a final exit. Count every paid entry toward the pool and each player once in the final standings. Keep rankings provisional while entry remains open. For simultaneous eliminations, ask for the relevant starting stack order and support the group’s tie rules. Record corrections and recalculate affected totals.

For an example cutoff at the end of level 4, warn before the break and close entry when the break starts. Consider a documented host exception for a hand that began before the cutoff.

## Required behavior when rotating a phone

When a host or player turns their phone sideways on the live tournament page, automatically switch to TV mode on that phone. Opening the live page in landscape should show the same view immediately. No pairing, casting or external TV is required.

Use the available screen for a large countdown, current blinds, ante when enabled and the next level or break. Hide navigation and management controls while keeping pause, break and connection warnings visible. Keep the same live clock running or paused throughout the transition.

Returning to portrait restores the previous tab, scroll position and any unfinished input. Rotation must never submit an action, change the tournament state or affect another screen. Include a manual TV mode toggle for users with rotation locked and an exit control so hosts can reach management tools without turning the phone.

In the proposal, show both orientations and explain how you would test rotation during a level change, a pause and a scheduled break.

## TV and shared display

One pairing option is a short display address opened in the TV browser or on a computer connected by HDMI. The display shows a QR code and a single-use six-digit code. The host scans or enters the code on their phone and confirms the tournament. Consider a two-minute expiry, limited attempts and a temporary read-only link as a fallback. The display should stay connected independently of the host’s phone.

For a 16:9 screen, allow around 5% safe margins. Prioritize an oversized timer, current blinds, ante, next level, upcoming break and remaining players. Let the host choose whether to reveal prizes. Hide account details, player names, debts and management controls. Provide a deliberate action for fullscreen and sound where supported. Show opening blinds and attendance in the lobby, a clear end state after play, and a way for the host to revoke the display session.

## Results and settlement

When one player remains, consider pausing for confirmation of the winner or correction of the last elimination. Close registration on confirmation. Show a podium, full finishing order, entry counts, gross prizes and net results. Prize percentages should total 100%, with a winner-takes-all option. Do not award more places than there are participants. Keep payouts provisional until registration and re-entry close. Calculate in minor currency units and define a rounding rule.

For example, eight players plus two re-entries at ₪100 each produce a ₪1,000 pool. At 10,000 chips per entry, five remaining players average 20,000 chips each. A 50/30/20 split pays ₪500, ₪300 and ₪200. A winner who entered twice nets ₪300. All net results should sum to zero.

If the host already collected all entry money, show only prizes still owed. If nobody paid upfront, calculate net transfers. Partial payments need explicit records before suggesting transfers. Save a draft until confirmation. Keep tournament statistics separate from cash records. Cancellation during play should account for any money already collected.

## Technical questions for the proposal

These are possible approaches to evaluate during planning. Choose the approach that best fits the existing project and explain the trade-offs.

- **Data and reuse.** Consider separate tournament records while reusing groups, players, translations, interface components and settlement calculations. Account for managers, schedule versions, breaks, players, entries, eliminations, prizes, event history and display sessions. Preserve the approved entry and payout terms.
- **Clock ownership.** Consider a server-authoritative timeline with the schedule, last start time, accumulated play time and a version. Derive the current level from server time even when no clients are connected. Distinguish a scheduled break from a manual pause. Enforce registration deadlines on the server.
- **Live updates.** Review `hooks/use-game-realtime.ts`. A possible design combines server-time snapshots with a local monotonic countdown and Supabase Realtime events for changes. Avoid per-second database writes. Refresh on connection, app resume and level change. Evaluate periodic reconciliation and faster fallback polling when disconnected. The current eight-second fallback may be too slow for TV pause updates.
- **Loss of connection.** Consider marking estimates immediately, displaying an explicit unsynchronized state after ten seconds without verification, suppressing unverified announcements and blocking management actions until resynchronized.
- **Permissions and conflicts.** Evaluate a restricted display feed, server and database authorization, unique command IDs and version checks. A double tap or two hosts acting at once should never duplicate an entry or skip two levels.

## Suggested validation and release sequence

1. Test the proposed navigation with an existing cash host. Check whether they can still find cash setup and discover tournaments without help. Check TV readability from across a room.
2. After implementation approval, validate the clock on two phones and a TV browser under accelerated level changes, manual pauses, screen locking, incorrect device time, host disconnection and reconnection after several unattended levels. Suggested targets on a healthy network are a display difference of at most one second and management updates within two seconds, each in 95% of samples.
3. Run a single-table tournament from setup through results with no re-entry. Verify that the TV cannot manage play and that revoking access disconnects it.
4. Test late entry, re-entry, simultaneous eliminations, corrections, prize rounding, zero-sum net results, duplicate submissions and money already collected.
5. Pilot with one group, compare results with manual records and check Hebrew, English, small screens, a real TV browser and a concurrent cash game.

**The immediate deliverable is the proposal for my review. Wait for my explicit approval before beginning any implementation.**
