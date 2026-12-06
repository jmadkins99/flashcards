// The Scheduler: a pure port of stock Anki's v3 SM-2 scheduler (FSRS off,
// default deck options), from the Rust in rslib/src/scheduler/ at Anki commit
// 85cbebeeb. No DOM, storage or network. A plain script in the browser
// (window.Scheduler) and a CommonJS module in Node's test seam.
//
// Anki does its interval maths in f32, so every operation here goes through
// Math.fround to land on the same numbers. `as u32` casts saturate, `round()`
// rounds halves away from zero.
//
// Card (Anki's card fields):
//   { id, type, queue, due, interval, easeFactor, reps, lapses, remainingSteps }
//   type: CardType; queue: CardQueue; due: new position, epoch seconds
//   (Learn queue) or Study day number (Review and DayLearn queues);
//   interval: days; easeFactor: permille (2500 = 2.5); id: an integer (number,
//   bigint or digit string) that seeds fuzz together with reps.
// Times passed in are epoch milliseconds (Date.now()).

(function (root) {
    'use strict';

    const f32 = Math.fround;
    const U32_MAX = 4294967295;
    const DAY = 86400;

    const CardType = { New: 0, Learn: 1, Review: 2, Relearn: 3 };
    const CardQueue = { New: 0, Learn: 1, Review: 2, DayLearn: 3, Suspended: -1, SchedBuried: -2, UserBuried: -3 };
    const Grade = { Again: 1, Hard: 2, Good: 3, Easy: 4 };

    // Anki's default deck options (DeckConfig::default, with the review and
    // interval constants of DEFAULT_DECK_CONFIG_INNER).
    const DEFAULT_OPTIONS = Object.freeze({
        learnSteps: Object.freeze([1, 10]),
        relearnSteps: Object.freeze([10]),
        graduatingIntervalGood: 1,
        graduatingIntervalEasy: 4,
        initialEase: 2.5,
        easyMultiplier: 1.3,
        hardMultiplier: 1.2,
        lapseMultiplier: 0,
        intervalMultiplier: 1,
        maximumReviewInterval: 36500,
        minimumLapseInterval: 1,
        learnAheadSecs: 1200,
        rolloverHour: 4,
    });

    // ---- Rust numeric semantics ------------------------------------------------

    function toU32(x) {
        if (!(x > 0)) return 0;
        if (x >= U32_MAX) return U32_MAX;
        return Math.trunc(x);
    }
    function round(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }
    function satAdd(a, b) { return Math.min(a + b, U32_MAX); }
    function satMul(a, b) { return Math.min(a * b, U32_MAX); }
    function satSub(a, b) { return Math.max(a - b, 0); }
    function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }

    // ---- RNG: rand 0.10.3 StdRng (ChaCha12) and seed_from_u64 -------------------
    // rand_core 0.10.1 seed_from_u64 (PCG32 words as the key), chacha20 0.10.2
    // ChaCha12Rng (64-bit counter, 64-bit stream), rand 0.10.3 random_range.

    const MASK64 = (1n << 64n) - 1n;

    function pcg32(state) {
        state.v = (state.v * 0x5851F42D4C957F2Dn + 0xA17654E46FBE17F3n) & MASK64;
        const s = state.v;
        const xorshifted = Number((((s >> 18n) ^ s) >> 27n) & 0xFFFFFFFFn);
        const rot = Number(s >> 59n);
        return ((xorshifted >>> rot) | (xorshifted << ((32 - rot) & 31))) >>> 0;
    }

    function rotl(x, n) { return ((x << n) | (x >>> (32 - n))) >>> 0; }

    function quarterRound(s, a, b, c, d) {
        s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 16);
        s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 12);
        s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl(s[d] ^ s[a], 8);
        s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl(s[b] ^ s[c], 7);
    }

    // keyWords: 8 u32 (the key as little-endian words); stream: [lo, hi] u32.
    function chacha12Rng(keyWords, stream) {
        const state = new Uint32Array(16);
        state.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574], 0);
        state.set(keyWords, 4);
        if (stream) { state[14] = stream[0]; state[15] = stream[1]; }
        let buf = null;
        let index = 16;
        function refill() {
            const work = Uint32Array.from(state);
            for (let i = 0; i < 6; i++) {
                quarterRound(work, 0, 4, 8, 12); quarterRound(work, 1, 5, 9, 13);
                quarterRound(work, 2, 6, 10, 14); quarterRound(work, 3, 7, 11, 15);
                quarterRound(work, 0, 5, 10, 15); quarterRound(work, 1, 6, 11, 12);
                quarterRound(work, 2, 7, 8, 13); quarterRound(work, 3, 4, 9, 14);
            }
            for (let i = 0; i < 16; i++) work[i] = (work[i] + state[i]) >>> 0;
            buf = work;
            state[12] = (state[12] + 1) >>> 0;
            if (state[12] === 0) state[13] = (state[13] + 1) >>> 0;
            index = 0;
        }
        return {
            nextU32() {
                if (index >= 16) refill();
                return buf[index++];
            },
        };
    }

    function seededRng(seed) {
        const state = { v: BigInt.asUintN(64, BigInt(seed)) };
        const key = [];
        for (let i = 0; i < 8; i++) key.push(pcg32(state));
        return chacha12Rng(key);
    }

    // StdRng::seed_from_u64(seed).random_range(0.0..1.0) for f32.
    function randomUnitF32(seed) {
        return (seededRng(seed).nextU32() >>> 9) / 8388608;
    }

    // StdRng::seed_from_u64(seed).random_range(low..high) for u32, low < high.
    function randomRangeU32(seed, low, high) {
        const rng = seededRng(seed);
        const range = high - 1 - low + 1;
        const wide = BigInt(rng.nextU32()) * BigInt(range);
        let result = Number(wide >> 32n);
        const loOrder = Number(wide & 0xFFFFFFFFn);
        if (loOrder > ((2 ** 32 - range) >>> 0)) {
            const newHi = Number((BigInt(rng.nextU32()) * BigInt(range)) >> 32n);
            if (loOrder + newHi > U32_MAX) result += 1;
        }
        return low + result;
    }

    // ---- Fuzz ---------------------------------------------------------------------

    const F32_MAX = 3.4028234663852886e38;
    const FUZZ_RANGES = [
        { start: f32(2.5), end: f32(7), factor: f32(0.15) },
        { start: f32(7), end: f32(20), factor: f32(0.1) },
        { start: f32(20), end: F32_MAX, factor: f32(0.05) },
    ];

    function fuzzDelta(interval) {
        if (interval < 2.5) return 0;
        return FUZZ_RANGES.reduce((delta, range) => {
            const days = Math.max(f32(Math.min(interval, range.end) - range.start), 0);
            return f32(delta + f32(range.factor * days));
        }, 1);
    }

    function fuzzBounds(interval) {
        const delta = fuzzDelta(interval);
        return [toU32(round(f32(interval - delta))), toU32(round(f32(interval + delta)))];
    }

    function constrainedFuzzBounds(interval, minimum, maximum) {
        minimum = Math.min(minimum, maximum);
        interval = clamp(interval, f32(minimum), f32(maximum));
        let [lower, upper] = fuzzBounds(interval);
        lower = clamp(lower, minimum, maximum);
        upper = clamp(upper, minimum, maximum);
        if (upper === lower && upper > 2 && upper < maximum) upper = lower + 1;
        return [lower, upper];
    }

    function withReviewFuzz(fuzzFactor, interval, minimum, maximum) {
        if (fuzzFactor !== null) {
            const [lower, upper] = constrainedFuzzBounds(interval, minimum, maximum);
            return toU32(Math.floor(f32(f32(lower) + f32(fuzzFactor * f32(1 + upper - lower)))));
        }
        return clamp(toU32(round(interval)), minimum, maximum);
    }

    // Anki's get_fuzz_seed_for_id_and_reps: card.id + reps, wrapping u64.
    function fuzzSeed(card) {
        return BigInt.asUintN(64, BigInt(card.id) + BigInt(card.reps));
    }

    // Add up to 25% to seconds, but no more than 5 minutes.
    function learningIvlWithFuzz(seed, secs) {
        if (seed === null) return secs;
        const upperExclusive = secs + toU32(Math.floor(Math.min(f32(f32(secs) * 0.25), 300)));
        if (secs >= upperExclusive) return secs;
        return randomRangeU32(seed, secs, upperExclusive);
    }

    // ---- Learning steps -------------------------------------------------------------

    function toSecs(minutes) { return toU32(f32(minutes * 60)); }

    function maybeRoundInDays(secs) {
        if (secs > DAY) return satMul(toU32(round(f32(f32(secs) / DAY))), DAY);
        return secs;
    }

    // `steps` in minutes (f32).
    function learningSteps(steps) {
        const f32Steps = steps.map(f32);
        const secsAt = (i) => (i < f32Steps.length ? toSecs(f32Steps[i]) : null);
        const index = (remaining) => {
            const total = f32Steps.length;
            return Math.min(satSub(total, remaining % 1000), satSub(total, 1));
        };
        const hardForFirstStep = (againSecs) => {
            const next = secsAt(1);
            if (next !== null) return maybeRoundInDays(Math.floor(satAdd(againSecs, next) / 2));
            return maybeRoundInDays(Math.min(Math.floor(satMul(againSecs, 3) / 2), satAdd(againSecs, DAY)));
        };
        return {
            againDelaySecsLearn: () => secsAt(0),
            hardDelaySecs(remaining) {
                const idx = index(remaining);
                const current = secsAt(idx) ?? (f32Steps.length ? toSecs(f32Steps[0]) : null);
                if (current === null) return null;
                return idx === 0 ? hardForFirstStep(current) : current;
            },
            goodDelaySecs: (remaining) => secsAt(index(remaining) + 1),
            currentDelaySecs: (remaining) => secsAt(index(remaining)) ?? 0,
            remainingForGood: (remaining) => satSub(f32Steps.length, index(remaining) + 1),
            remainingForFailed: () => f32Steps.length,
            isEmpty: () => f32Steps.length === 0,
        };
    }

    // ---- State context ----------------------------------------------------------------

    // Anki's StateContext, built from deck options (defaults) and a fuzz factor.
    function stateContext(fuzzFactor, options) {
        const o = Object.assign({}, DEFAULT_OPTIONS, options);
        return {
            fuzzFactor,
            steps: learningSteps(o.learnSteps),
            graduatingIntervalGood: o.graduatingIntervalGood,
            graduatingIntervalEasy: o.graduatingIntervalEasy,
            initialEaseFactor: f32(o.initialEase),
            hardMultiplier: f32(o.hardMultiplier),
            easyMultiplier: f32(o.easyMultiplier),
            intervalMultiplier: f32(o.intervalMultiplier),
            maximumReviewInterval: o.maximumReviewInterval,
            relearnSteps: learningSteps(o.relearnSteps),
            lapseMultiplier: f32(o.lapseMultiplier),
            minimumLapseInterval: o.minimumLapseInterval,
        };
    }

    function minAndMaxReviewIntervals(ctx, minimum) {
        const maximum = Math.max(ctx.maximumReviewInterval, 1);
        return [clamp(minimum, 1, maximum), maximum];
    }

    function ctxWithReviewFuzz(ctx, interval, minimum, maximum) {
        return withReviewFuzz(ctx.fuzzFactor, interval, minimum, maximum);
    }

    // ---- States -------------------------------------------------------------------------
    // { kind: 'new', position }
    // { kind: 'learning', remainingSteps, scheduledSecs }
    // { kind: 'review', scheduledDays, elapsedDays, easeFactor, lapses }
    // { kind: 'relearning', learning: { remainingSteps, scheduledSecs }, review }
    // Leeches and FSRS memory state are left out, as are filtered-deck states.

    const INITIAL_EASE_FACTOR = f32(2.5);
    const MINIMUM_EASE_FACTOR = f32(1.3);
    const EASE_FACTOR_AGAIN_DELTA = f32(-0.2);
    const EASE_FACTOR_HARD_DELTA = f32(-0.15);
    const EASE_FACTOR_EASY_DELTA = f32(0.15);

    function reviewState(fields) {
        return Object.assign({ kind: 'review', scheduledDays: 0, elapsedDays: 0, easeFactor: INITIAL_EASE_FACTOR, lapses: 0 }, fields);
    }

    // -- learning

    function graduate(ctx, intervalF32, easeFactor) {
        const [minimum, maximum] = minAndMaxReviewIntervals(ctx, 1);
        return reviewState({
            scheduledDays: ctxWithReviewFuzz(ctx, Math.max(round(intervalF32), 1), minimum, maximum),
            easeFactor,
        });
    }

    function learningNextStates(state, ctx) {
        const graduating = () => graduate(ctx, f32(ctx.graduatingIntervalGood), ctx.initialEaseFactor);
        const again = ctx.steps.againDelaySecsLearn();
        const hard = ctx.steps.hardDelaySecs(state.remainingSteps);
        const good = ctx.steps.goodDelaySecs(state.remainingSteps);
        const [minimum, maximum] = minAndMaxReviewIntervals(ctx, 1);
        return {
            current: state,
            again: again !== null
                ? { kind: 'learning', remainingSteps: ctx.steps.remainingForFailed(), scheduledSecs: again }
                : graduating(),
            hard: hard !== null ? Object.assign({}, state, { scheduledSecs: hard }) : graduating(),
            good: good !== null
                ? { kind: 'learning', remainingSteps: ctx.steps.remainingForGood(state.remainingSteps), scheduledSecs: good }
                : graduating(),
            easy: reviewState({
                scheduledDays: ctxWithReviewFuzz(ctx, f32(ctx.graduatingIntervalEasy), minimum, maximum),
                easeFactor: ctx.initialEaseFactor,
            }),
        };
    }

    // -- review

    function constrainPassingInterval(ctx, interval, minimum) {
        interval = f32(interval * ctx.intervalMultiplier);
        const [min, max] = minAndMaxReviewIntervals(ctx, minimum);
        return ctxWithReviewFuzz(ctx, interval, min, max);
    }

    function passingReviewIntervals(state, ctx) {
        const currentInterval = Math.max(f32(state.scheduledDays), 1);
        const daysLate = f32(Math.max(state.elapsedDays - state.scheduledDays, 0));

        const hardFactor = ctx.hardMultiplier;
        const hardMinimum = hardFactor <= 1 ? 0 : state.scheduledDays + 1;
        const hard = constrainPassingInterval(ctx, f32(currentInterval * hardFactor), hardMinimum);

        const goodMinimum = hardFactor <= 1 ? state.scheduledDays + 1 : hard + 1;
        const good = constrainPassingInterval(
            ctx, f32(f32(currentInterval + f32(daysLate / 2)) * state.easeFactor), goodMinimum);

        const easy = constrainPassingInterval(
            ctx, f32(f32(f32(currentInterval + daysLate) * state.easeFactor) * ctx.easyMultiplier), good + 1);

        return [hard, good, easy];
    }

    function failingReviewInterval(state, ctx) {
        const [minimum, maximum] = minAndMaxReviewIntervals(ctx, ctx.minimumLapseInterval);
        return f32(ctxWithReviewFuzz(
            ctx, f32(Math.max(f32(state.scheduledDays), 1) * ctx.lapseMultiplier), minimum, maximum));
    }

    function reviewNextStates(state, ctx) {
        const [hardInterval, goodInterval, easyInterval] = passingReviewIntervals(state, ctx);

        const lapses = state.lapses + 1;
        const againReview = reviewState({
            scheduledDays: toU32(Math.max(round(failingReviewInterval(state, ctx)), 1)),
            elapsedDays: 0,
            easeFactor: Math.max(f32(state.easeFactor + EASE_FACTOR_AGAIN_DELTA), MINIMUM_EASE_FACTOR),
            lapses,
        });
        const againDelay = ctx.relearnSteps.againDelaySecsLearn();

        return {
            current: state,
            again: againDelay !== null
                ? {
                    kind: 'relearning',
                    learning: { remainingSteps: ctx.relearnSteps.remainingForFailed(), scheduledSecs: againDelay },
                    review: againReview,
                }
                : againReview,
            hard: Object.assign({}, state, {
                scheduledDays: hardInterval,
                elapsedDays: 0,
                easeFactor: Math.max(f32(state.easeFactor + EASE_FACTOR_HARD_DELTA), MINIMUM_EASE_FACTOR),
            }),
            good: Object.assign({}, state, { scheduledDays: goodInterval, elapsedDays: 0 }),
            easy: Object.assign({}, state, {
                scheduledDays: easyInterval,
                elapsedDays: 0,
                easeFactor: f32(state.easeFactor + EASE_FACTOR_EASY_DELTA),
            }),
        };
    }

    // -- relearning

    function relearningNextStates(state, ctx) {
        const relearn = (learning, review) => ({ kind: 'relearning', learning, review });
        const stepsLeft = state.learning.remainingSteps;
        const againDelay = ctx.relearnSteps.againDelaySecsLearn();
        const hardDelay = ctx.relearnSteps.hardDelaySecs(stepsLeft);
        const goodDelay = ctx.relearnSteps.goodDelaySecs(stepsLeft);

        let again = state.review;
        if (againDelay !== null) {
            const scheduledDays = failingReviewInterval(state.review, ctx);
            again = relearn(
                { remainingSteps: ctx.relearnSteps.remainingForFailed(), scheduledSecs: againDelay },
                Object.assign({}, state.review, {
                    scheduledDays: toU32(Math.max(round(scheduledDays), 1)),
                    elapsedDays: 0,
                }));
        }
        return {
            current: state,
            again,
            hard: hardDelay !== null
                ? relearn(Object.assign({}, state.learning, { scheduledSecs: hardDelay }),
                    Object.assign({}, state.review, { elapsedDays: 0 }))
                : state.review,
            good: goodDelay !== null
                ? relearn(
                    { remainingSteps: ctx.relearnSteps.remainingForGood(stepsLeft), scheduledSecs: goodDelay },
                    Object.assign({}, state.review, { elapsedDays: 0 }))
                : state.review,
            easy: Object.assign({}, state.review, { scheduledDays: state.review.scheduledDays + 1, elapsedDays: 0 }),
        };
    }

    // -- dispatch

    function nextStates(state, ctx) {
        switch (state.kind) {
            case 'new': {
                // A new card acts like a failed learning card, but its current state stays New.
                const next = learningNextStates(
                    { kind: 'learning', remainingSteps: ctx.steps.remainingForFailed(), scheduledSecs: 0 }, ctx);
                return Object.assign(next, { current: state });
            }
            case 'learning': return learningNextStates(state, ctx);
            case 'review': return reviewNextStates(state, ctx);
            case 'relearning': return relearningNextStates(state, ctx);
            default: throw new Error('unknown card state ' + state.kind);
        }
    }

    // A state's interval as Anki's IntervalKind: { secs } or { days }.
    function intervalKind(state) {
        switch (state.kind) {
            case 'new': return { secs: 0 };
            case 'learning': return { secs: state.scheduledSecs };
            case 'review': return { days: state.scheduledDays };
            case 'relearning': return { secs: state.learning.scheduledSecs };
            default: throw new Error('unknown card state ' + state.kind);
        }
    }

    // Seconds-based intervals that pass the day barrier become days.
    function maybeAsDays(kind, secsUntilRollover) {
        if (kind.secs !== undefined && kind.secs >= secsUntilRollover) {
            return { days: Math.floor((kind.secs - secsUntilRollover) / DAY) + 1 };
        }
        return kind;
    }

    // ---- Timing -------------------------------------------------------------------------

    function localMinutesWest(nowMs) { return new Date(nowMs).getTimezoneOffset(); }

    // The Study day for a time: calendar days since 1970-01-01 in local time,
    // where the day changes at the rollover hour, and the time of the next change.
    function timing(nowMs, minutesWest, rolloverHour) {
        if (minutesWest === undefined) minutesWest = localMinutesWest(nowMs);
        if (rolloverHour === undefined) rolloverHour = DEFAULT_OPTIONS.rolloverHour;
        const nowSecs = Math.floor(nowMs / 1000);
        const offset = -minutesWest * 60;
        const localSecs = nowSecs + offset;
        const localDay = Math.floor(localSecs / DAY);
        const rolloverPassed = localSecs - localDay * DAY >= rolloverHour * 3600;
        return {
            nowSecs,
            daysElapsed: Math.max(rolloverPassed ? localDay : localDay - 1, 0),
            nextDayAt: localDay * DAY + rolloverHour * 3600 - offset + (rolloverPassed ? DAY : 0),
        };
    }

    // ---- Cards --------------------------------------------------------------------------

    function newCard(id, position) {
        return { id, type: CardType.New, queue: CardQueue.New, due: position, interval: 0, easeFactor: 0, reps: 0, lapses: 0, remainingSteps: 0 };
    }

    // fuzz: false switches fuzz off, as Anki does under cfg!(test).
    function contextFor(card, fuzz) {
        return stateContext(fuzz === false ? null : randomUnitF32(fuzzSeed(card)));
    }

    // Anki's current_card_state for a card in a normal deck.
    function currentState(card, daysElapsed, ctx) {
        const due = card.type === CardType.Review ? Math.min(card.due, daysElapsed) : card.due;
        const ease = f32(card.easeFactor / 1000);
        const remaining = card.remainingSteps % 1000;
        switch (card.type) {
            case CardType.New: return { kind: 'new', position: Math.max(due, 0) };
            case CardType.Learn:
                return { kind: 'learning', remainingSteps: remaining, scheduledSecs: ctx.steps.currentDelaySecs(remaining) };
            case CardType.Review:
                return reviewState({
                    scheduledDays: card.interval,
                    elapsedDays: Math.max(card.interval - (due - daysElapsed), 0),
                    easeFactor: ease,
                    lapses: card.lapses,
                });
            case CardType.Relearn:
                return {
                    kind: 'relearning',
                    learning: { remainingSteps: remaining, scheduledSecs: ctx.relearnSteps.currentDelaySecs(remaining) },
                    review: reviewState({ scheduledDays: card.interval, elapsedDays: card.interval, easeFactor: ease, lapses: card.lapses }),
                };
            default: throw new Error('unknown card type ' + card.type);
        }
    }

    function nextStatesFor(card, nowMs, opts) {
        const minutesWest = opts && opts.minutesWest;
        const t = timing(nowMs, minutesWest);
        const ctx = contextFor(card, opts && opts.fuzz);
        const current = currentState(card, t.daysElapsed, ctx);
        return { t, ctx, states: nextStates(current, ctx) };
    }

    function easePermille(ease) { return toU32(round(f32(ease * 1000))); }

    // Apply the chosen next state to a copy of the card (Anki's apply_*_state).
    function applyState(card, state, t, ctx, fuzz) {
        const out = Object.assign({}, card);
        const seed = fuzz === false ? null : fuzzSeed(card);
        const secsUntilRollover = t.nextDayAt - t.nowSecs;
        const place = (scheduledSecs) => {
            const kind = maybeAsDays({ secs: scheduledSecs }, secsUntilRollover);
            if (kind.secs !== undefined) {
                out.queue = CardQueue.Learn;
                out.due = t.nowSecs + learningIvlWithFuzz(seed, kind.secs);
            } else {
                out.queue = CardQueue.DayLearn;
                out.due = t.daysElapsed + kind.days;
            }
        };
        out.reps = card.reps + 1;
        switch (state.kind) {
            case 'learning':
                out.remainingSteps = state.remainingSteps;
                out.type = CardType.Learn;
                place(state.scheduledSecs);
                break;
            case 'review':
                out.queue = CardQueue.Review;
                out.type = CardType.Review;
                out.interval = state.scheduledDays;
                out.due = t.daysElapsed + state.scheduledDays;
                out.easeFactor = easePermille(state.easeFactor);
                out.lapses = state.lapses;
                out.remainingSteps = 0;
                break;
            case 'relearning':
                out.interval = state.review.scheduledDays;
                out.remainingSteps = state.learning.remainingSteps;
                out.type = CardType.Relearn;
                out.lapses = state.review.lapses;
                out.easeFactor = easePermille(state.review.easeFactor);
                place(state.learning.scheduledSecs);
                break;
            default: throw new Error('cannot apply state ' + state.kind);
        }
        return out;
    }

    const GRADE_KEYS = { [Grade.Again]: 'again', [Grade.Hard]: 'hard', [Grade.Good]: 'good', [Grade.Easy]: 'easy' };

    // The card after answering with a Grade at time `now`. opts: { minutesWest, fuzz }.
    function answerCard(card, grade, nowMs, opts) {
        const key = GRADE_KEYS[grade];
        if (!key) throw new Error('unknown grade ' + grade);
        const { t, ctx, states } = nextStatesFor(card, nowMs, opts);
        return applyState(card, states[key], t, ctx, opts && opts.fuzz);
    }

    // ---- Answer-button labels (rslib/src/scheduler/timespan.rs) ---------------------------

    const MINUTE = 60;
    const HOUR = 3600;
    const MONTH = f32(f32(365 * DAY) / 12);
    const YEAR = 365 * DAY;

    function formatAmount(x) { return String(Math.round(f32(x) * 1000) / 1000); }

    function answerButtonTime(seconds) {
        const secs = Math.abs(seconds);
        let unit, divisor, suffix;
        if (secs < MINUTE) { unit = 'seconds'; divisor = 1; suffix = 's'; }
        else if (secs < HOUR) { unit = 'minutes'; divisor = MINUTE; suffix = 'm'; }
        else if (secs < DAY) { unit = 'hours'; divisor = HOUR; suffix = 'h'; }
        else if (secs < MONTH) { unit = 'days'; divisor = DAY; suffix = 'd'; }
        else if (secs < YEAR) { unit = 'months'; divisor = MONTH; suffix = 'mo'; }
        else { unit = 'years'; divisor = YEAR; suffix = 'y'; }
        const amount = f32(f32(seconds) / divisor);
        const rounded = (unit === 'seconds' || unit === 'minutes' || unit === 'days')
            ? round(amount)
            : f32(round(f32(amount * 10)) / 10);
        return formatAmount(rounded) + suffix;
    }

    // Times within the collapse time read like '<10m'; zero reads '(end)'.
    function answerButtonTimeCollapsible(seconds, collapseSecs) {
        const text = answerButtonTime(seconds);
        if (seconds === 0) return '(end)';
        if (seconds < collapseSecs) return '<' + text;
        return text;
    }

    // The four answer buttons for a card: { again, hard, good, easy }, each
    // { seconds, label }. opts: { minutesWest, fuzz }.
    function nextIntervals(card, nowMs, opts) {
        const { t, states } = nextStatesFor(card, nowMs, opts);
        const secsUntilRollover = Math.max(t.nextDayAt - t.nowSecs, 0);
        const out = {};
        for (const key of ['again', 'hard', 'good', 'easy']) {
            const kind = maybeAsDays(intervalKind(states[key]), secsUntilRollover);
            const seconds = kind.secs !== undefined ? kind.secs : satMul(kind.days, DAY);
            out[key] = { seconds, label: answerButtonTimeCollapsible(seconds, DEFAULT_OPTIONS.learnAheadSecs) };
        }
        return out;
    }

    // ---- Exports ----------------------------------------------------------------------------

    const Scheduler = {
        CardType, CardQueue, Grade, DEFAULT_OPTIONS,
        newCard, answerCard, nextIntervals, timing,
        // For the Node test seam: Anki's internals under test.
        internals: {
            stateContext, learningSteps, maybeRoundInDays, nextStates, passingReviewIntervals, withReviewFuzz,
            constrainedFuzzBounds, answerButtonTime, answerButtonTimeCollapsible,
            pcg32, chacha12Rng, seededRng, randomUnitF32, randomRangeU32, fuzzSeed, learningIvlWithFuzz,
        },
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = Scheduler;
    else root.Scheduler = Scheduler;
}(typeof self !== 'undefined' ? self : this));
