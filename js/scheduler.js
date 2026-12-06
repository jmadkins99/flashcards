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
        // Queue building: stock Anki's limits and mixes; the one change from
        // stock is that new and review siblings are buried.
        newPerDay: 20,
        reviewsPerDay: 200,
        buryNew: true,
        buryReviews: true,
        buryInterdayLearning: false,
        newMix: 0,
        interdayLearningMix: 0,
    });
    // Anki's ReviewMix.
    const ReviewMix = { MixWithReviews: 0, AfterReviews: 1, BeforeReviews: 2 };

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
    function stateContext(fuzzFactor, options, loadBalancer) {
        const o = Object.assign({}, DEFAULT_OPTIONS, options);
        return {
            fuzzFactor,
            loadBalancer: loadBalancer || null,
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

    // Anki's StateContext::with_review_fuzz: the load balancer first, plain fuzz
    // when it has no answer.
    function ctxWithReviewFuzz(ctx, interval, minimum, maximum) {
        if (ctx.loadBalancer) {
            const balanced = ctx.loadBalancer.findInterval(interval, minimum, maximum);
            if (balanced !== null) return balanced;
        }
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
    // balancer: a LoadBalancer built from the Deck's Cards, or absent.
    function contextFor(card, fuzz, balancer) {
        if (fuzz === false) return stateContext(null);
        const seed = fuzzSeed(card);
        const noteId = DEFAULT_OPTIONS.buryReviews ? card.wordId : undefined;
        const context = balancer && {
            findInterval: (interval, minimum, maximum) => balancer.findInterval(interval, minimum, maximum, seed, noteId),
        };
        return stateContext(randomUnitF32(seed), undefined, context);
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
        const ctx = contextFor(card, opts && opts.fuzz, opts && opts.balancer);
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

    // The card after answering with a Grade at time `now`.
    // opts: { minutesWest, fuzz, balancer } (balancer: see buildBalancer).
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
    // { seconds, label }. opts: as for answerCard.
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

    // ---- Load balancer (rslib/src/scheduler/states/load_balancer.rs) -----------------------
    // Anki balances per preset; here a Deck is the preset, so a balancer is built from one
    // Deck's Cards. Easy days stay at Anki's defaults (all Normal, load modifier 1.0), so the
    // weekday and Reduced/Minimum branches have nothing to do and are left out.

    const MAX_LOAD_BALANCE_INTERVAL = 90;
    const LOAD_BALANCE_DAYS = 99; // (90 * 1.1f32) as usize
    const SIBLING_MODIFIER_STEPS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
    const SIBLING_MODIFIER_RANGE = [1.0, 0.8, 0.6, 0.4, 0.2, 0.000001, 0.2, 0.4, 0.6, 0.8, 1.0].map(f32);

    const f32Bits = new Float32Array(1);
    const u32Bits = new Uint32Array(f32Bits.buffer);
    function nextDownF32(x) { f32Bits[0] = x; u32Bits[0] -= 1; return f32Bits[0]; }

    // StdRng::seed_from_u64(seed) + WeightedIndex::<f32>::new(weights).sample(): the weights'
    // running totals, one uniform draw in 0..total (rand's UniformFloat), then the first total
    // above the draw. Null when WeightedIndex::new refuses the weights.
    function sampleWeightedIndex(weights, seed) {
        let total = weights[0];
        if (!(total >= 0)) return null;
        const cumulative = [];
        for (let i = 1; i < weights.length; i++) {
            if (!(weights[i] >= 0)) return null;
            cumulative.push(total);
            total = f32(total + weights[i]);
        }
        if (total === 0) return null;
        const maxRand = f32(1 - 2 ** -23);
        let scale = total;
        while (f32(scale * maxRand) >= total) scale = nextDownF32(scale);
        const chosen = f32((seededRng(seed).nextU32() >>> 9) / 8388608 * scale);
        let index = 0;
        while (index < cumulative.length && cumulative[index] <= chosen) index++;
        return index;
    }

    // days: LOAD_BALANCE_DAYS entries { count, notes } for the days from today, or null.
    function loadBalancer(days) {
        // Anki's find_interval: the day in the fuzz range to schedule a card on, weighted
        // towards quiet days and away from days holding a Sibling; null when it has no say.
        function findInterval(interval, minimum, maximum, seed, noteId) {
            if (Math.trunc(interval) > MAX_LOAD_BALANCE_INTERVAL || minimum > MAX_LOAD_BALANCE_INTERVAL) return null;
            const [before, after] = constrainedFuzzBounds(interval, minimum, maximum);
            if (days === null) return null;

            const modifiers = new Array(after - before + 1).fill(1);
            if (noteId !== undefined) {
                days.forEach((day, siblingDay) => {
                    if (!day.notes.has(noteId)) return;
                    SIBLING_MODIFIER_STEPS.forEach((step, i) => {
                        const target = siblingDay + step - before;
                        if (target >= 0 && target < modifiers.length) modifiers[target] = f32(modifiers[target] * SIBLING_MODIFIER_RANGE[i]);
                    });
                });
            }

            const weights = modifiers.map((siblingModifier, i) => {
                const count = days[before + i].count;
                if (count === 0) return 1;
                const countWeight = f32(Math.pow(f32(1 / count), f32(2.15)));
                const inverse = f32(1 / (before + i));
                const intervalWeight = f32(f32(inverse * inverse) * inverse);
                return f32(f32(countWeight * intervalWeight) * siblingModifier);
            });
            if (seed === null) return null;
            const picked = sampleWeightedIndex(weights, seed);
            return picked === null ? null : before + picked;
        }
        return { findInterval };
    }

    // The Deck's balancer, from its Cards as they stand: every Card due in the coming 99
    // Study days counts toward that day, whatever its queue, as Anki's query does.
    // Cards: { id, wordId, due }. opts: { minutesWest }.
    function buildBalancer(cards, nowMs, opts) {
        const today = timing(nowMs, opts && opts.minutesWest).daysElapsed;
        let days = null;
        for (const card of cards) {
            if (card.due < today || card.due >= today + LOAD_BALANCE_DAYS) continue;
            if (days === null) days = Array.from({ length: LOAD_BALANCE_DAYS }, () => ({ count: 0, notes: new Set() }));
            const day = days[card.due - today];
            day.count++;
            day.notes.add(card.wordId);
        }
        return loadBalancer(days);
    }

    // ---- Study day and queue (rslib/src/scheduler/queue, decks/limits.rs) ---------------------
    // A queue Card is a Card plus: wordId (Cards of one Word are Siblings), ord (0 Word
    // card, 1 Definition card; Anki's template index) and mod (modified time, epoch
    // seconds; it only breaks ties between same-day reviews, as in Anki).
    // The Study day's history, per Deck: { day, newStudied, reviewStudied }. Anki's
    // last_day_studied, new_studied, review_studied; a history of another day counts as empty.
    // Burying is Anki's: a buried Sibling has queue SchedBuried, and Cards buried on an
    // earlier Study day than the history's come back (Anki's unbury_on_day_rollover).

    function studyDay(nowMs, minutesWest) { return timing(nowMs, minutesWest).daysElapsed; }

    const FNV_OFFSET = 0xcbf29ce484222325n;
    const FNV_PRIME = 0x100000001b3n;

    // Anki's fnvhash(a, b): FNV-1a over the native-endian bytes of each i64, as a signed i64.
    function fnvHash(...values) {
        let hash = FNV_OFFSET;
        for (const value of values) {
            let v = BigInt.asUintN(64, BigInt(value));
            for (let i = 0; i < 8; i++) {
                hash = BigInt.asUintN(64, (hash ^ (v & 0xFFn)) * FNV_PRIME);
                v >>= 8n;
            }
        }
        return BigInt.asIntN(64, hash);
    }

    // Anki's restore_queue_from_type, for Cards buried on an earlier day.
    function unburied(card) {
        if (card.queue !== CardQueue.SchedBuried && card.queue !== CardQueue.UserBuried) return card;
        let queue;
        if (card.type === CardType.Learn || card.type === CardType.Relearn) queue = card.due > 1000000000 ? CardQueue.Learn : CardQueue.DayLearn;
        else queue = card.type === CardType.New ? CardQueue.New : CardQueue.Review;
        return Object.assign({}, card, { queue });
    }

    // Anki's Intersperser: evenly mixes two lists, the longer one first.
    function intersperse(one, two) {
        const out = [];
        const ratio = f32(f32(one.length + 1) / f32(two.length + 1));
        let i = 0;
        let j = 0;
        while (i < one.length || j < two.length) {
            if (i < one.length && j < two.length) {
                if (f32(f32(j + 1) * ratio) < i + 1) out.push(two[j++]); else out.push(one[i++]);
            } else if (i < one.length) out.push(one[i++]);
            else out.push(two[j++]);
        }
        return out;
    }

    // Anki's merge_day_learning and merge_new: `mix` says where `second` goes.
    function mixWith(first, second, mix) {
        if (mix === ReviewMix.AfterReviews) return first.concat(second);
        if (mix === ReviewMix.BeforeReviews) return second.concat(first);
        return intersperse(first, second);
    }

    // The Study day's queue for a Deck, in the order Anki presents it: intraday learning
    // that is due, then reviews, interday learning and new Cards mixed, then intraday
    // learning inside the learn-ahead limit. cards: queue Cards; history: as above.
    // opts: { minutesWest, config } (config overrides DEFAULT_OPTIONS' queue fields).
    // Returns { counts: { new, learning, due }, entries: [{ id, kind }] }, kind being
    // 'new', 'learning' or 'review'.
    function buildQueue(cards, history, nowMs, opts) {
        const o = Object.assign({}, DEFAULT_OPTIONS, opts && opts.config);
        const t = timing(nowMs, opts && opts.minutesWest);
        const sameDay = Boolean(history) && history.day === t.daysElapsed;
        const newStudied = sameDay ? history.newStudied : 0;
        const reviewStudied = sameDay ? history.reviewStudied : 0;
        if (!sameDay) cards = cards.map(unburied);

        // RemainingLimits::new_for_normal_deck_v3, new cards counting against the review limit.
        let reviewLimit = o.reviewsPerDay - reviewStudied - newStudied;
        let newLimit = Math.min(o.newPerDay - newStudied, reviewLimit);
        reviewLimit = Math.max(reviewLimit, 0);
        newLimit = Math.max(newLimit, 0);

        // get_and_update_bury_mode_for_note: a Card is buried when a Sibling was gathered first.
        const seen = new Set();
        const siblingSeen = (card) => {
            const key = card.wordId === undefined ? 'card:' + card.id : 'word:' + card.wordId;
            const had = seen.has(key);
            seen.add(key);
            return had;
        };

        const intraday = [];
        for (const card of cards) {
            if ((card.queue === CardQueue.Learn || card.queue === 4) && card.due <= t.nextDayAt) {
                siblingSeen(card);
                intraday.push(card);
            }
        }

        const gatherDue = (queue, buries) => {
            const due = cards.filter((c) => c.queue === queue && c.due <= t.daysElapsed)
                .map((c) => ({ card: c, hash: fnvHash(c.id, c.mod || 0) }))
                .sort((a, b) => (a.card.due - b.card.due) || (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
            const gathered = [];
            for (const { card } of due) {
                if (reviewLimit === 0) break;
                if (siblingSeen(card) && buries) continue;
                gathered.push(card);
                reviewLimit = Math.max(reviewLimit - 1, 0);
                newLimit = Math.min(newLimit, reviewLimit);
            }
            return gathered;
        };
        const dayLearning = reviewLimit === 0 ? [] : gatherDue(CardQueue.DayLearn, o.buryInterdayLearning);
        const reviews = reviewLimit === 0 ? [] : gatherDue(CardQueue.Review, o.buryReviews);

        // NewCardGatherPriority::Deck on one Deck: by position, then template.
        const newCards = [];
        const byPosition = cards.filter((c) => c.queue === CardQueue.New)
            .sort((a, b) => (a.due - b.due) || ((a.ord || 0) - (b.ord || 0)));
        for (const card of byPosition) {
            if (newLimit === 0) break;
            if (siblingSeen(card) && o.buryNew) continue;
            newCards.push(card);
            newLimit--;
        }
        // NewCardSortOrder::Template: stable, so gathered order breaks ties.
        newCards.sort((a, b) => (a.ord || 0) - (b.ord || 0));

        const learnCutoff = t.nowSecs + o.learnAheadSecs;
        const learning = intraday.slice().sort((a, b) => ((a.reps === 0) - (b.reps === 0)) || (a.due - b.due));
        const entry = (kind) => (card) => ({ id: card.id, kind });
        const main = mixWith(
            mixWith(reviews.map(entry('review')), dayLearning.map(entry('learning')), o.interdayLearningMix),
            newCards.map(entry('new')), o.newMix);

        return presentQueue({
            day: t.daysElapsed,
            cutoff: t.nowSecs,
            nextDayAt: t.nextDayAt,
            learnAheadSecs: o.learnAheadSecs,
            counts: {
                new: newCards.length,
                learning: learning.filter((c) => c.due <= learnCutoff).length + dayLearning.length,
                due: reviews.length,
            },
            main,
            intraday: learning.map((c) => ({ id: c.id, due: c.due, reps: c.reps })),
        });
    }

    // The queue as Anki presents it: intraday learning due by the cutoff, the main queue,
    // then intraday learning inside the learn-ahead limit (CardQueues::iter).
    function presentQueue(queue) {
        const entry = (e) => ({ id: e.id, kind: 'learning' });
        return Object.assign({}, queue, {
            entries: [].concat(
                queue.intraday.filter((e) => e.due <= queue.cutoff).map(entry),
                queue.main,
                queue.intraday.filter((e) => e.due > queue.cutoff && e.due <= queue.cutoff + queue.learnAheadSecs).map(entry)),
        });
    }

    // Anki's update_learning_cutoff_and_count: the cutoff moves to now, and learning Cards
    // that now fall inside the learn-ahead limit join the count.
    function moveCutoff(queue, nowSecs) {
        const lastAhead = queue.cutoff + queue.learnAheadSecs;
        const newAhead = nowSecs + queue.learnAheadSecs;
        const joined = queue.intraday.filter((e) => e.due > lastAhead && e.due <= newAhead).length;
        return Object.assign({}, queue, {
            cutoff: nowSecs,
            counts: Object.assign({}, queue.counts, { learning: queue.counts.learning + joined }),
        });
    }

    // Anki's CardQueues::counts: with nothing counted, the cutoff catches up with the clock.
    function refreshQueue(queue, nowMs) {
        const { new: n, learning, due } = queue.counts;
        return n + learning + due === 0 ? presentQueue(moveCutoff(queue, Math.floor(nowMs / 1000))) : queue;
    }

    // Anki's update_queues_after_answering_card: the queue is consumed, not rebuilt. The
    // answered Card (as answerCard returned it) leaves the queue; one still learning today
    // goes back into the intraday queue, behind the next learning Card when it would
    // otherwise come straight back and the main queue is empty (requeue_learning_entry).
    // Returns the new queue, or null when the Card is not in it.
    function answerQueue(queue, answered, nowMs) {
        const nowSecs = Math.floor(nowMs / 1000);
        let counts = Object.assign({}, queue.counts);
        let main = queue.main;
        let intraday = queue.intraday.slice();
        const at = intraday.findIndex((e) => e.id === answered.id);
        if (at >= 0) {
            intraday.splice(at, 1);
            counts.learning = Math.max(counts.learning - 1, 0);
        } else if (main.length && main[0].id === answered.id) {
            const kind = main[0].kind;
            counts[kind === 'new' ? 'new' : kind === 'review' ? 'due' : 'learning'] = Math.max(
                counts[kind === 'new' ? 'new' : kind === 'review' ? 'due' : 'learning'] - 1, 0);
            main = main.slice(1);
        } else return null;

        if (answered.queue === CardQueue.Learn && answered.due < queue.nextDayAt) {
            const entry = { id: answered.id, due: answered.due, reps: answered.reps };
            const ahead = queue.cutoff + queue.learnAheadSecs;
            if (entry.due <= ahead && main.length === 0 && intraday.length) {
                const next = intraday[0];
                if (next.due >= entry.due && next.due + 1 < ahead) entry.due = next.due + 1;
            }
            if (entry.due <= ahead) counts.learning++;
            const key = (e) => [e.reps === 0 ? 1 : 0, e.due];
            const after = (e) => { const a = key(e); const b = key(entry); return a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]); };
            let index = 0;
            while (index < intraday.length && after(intraday[index])) index++;
            intraday.splice(index, 0, entry);
        }
        return presentQueue(moveCutoff(Object.assign({}, queue, { counts, main, intraday }), nowSecs));
    }

    // Grade a Card in a Deck: Anki's answer_card_inner without the review log. Answers
    // the Card, adds it to the Study day's history (a new Card to newStudied, a review or
    // interday learning Card to reviewStudied) and buries its new and review Siblings.
    // cards: all the Deck's queue Cards; opts: as for answerCard (balancer included).
    // Returns { cards, history, undo }: cards are the Cards that changed (the answered one
    // first, then buried Siblings, and Cards unburied by a new Study day), history the
    // new history; undo { cards, history } is what Undo writes back to restore it exactly.
    function gradeCard(cards, history, cardId, grade, nowMs, opts) {
        const o = DEFAULT_OPTIONS;
        const today = timing(nowMs, opts && opts.minutesWest).daysElapsed;
        const sameDay = Boolean(history) && history.day === today;
        const view = sameDay ? cards : cards.map(unburied);
        const original = view.find((c) => String(c.id) === String(cardId));
        if (!original) throw new Error('unknown card ' + cardId);

        const changed = new Map();
        view.forEach((c, i) => { if (c !== cards[i]) changed.set(String(c.id), c); });
        const answered = answerCard(original, grade, nowMs, opts);
        changed.delete(String(original.id));

        const order = { [CardQueue.Learn]: 0, 4: 0, [CardQueue.DayLearn]: 1, [CardQueue.Review]: 2, [CardQueue.New]: 3 }[original.queue];
        const buryNew = o.buryNew;
        const buryReviews = o.buryReviews && order <= 2;
        const buryDayLearning = o.buryInterdayLearning && order <= 1;
        for (const c of view) {
            if (c === original || original.wordId === undefined || c.wordId !== original.wordId) continue;
            if ((buryNew && c.queue === CardQueue.New) || (buryReviews && c.queue === CardQueue.Review)
                || (buryDayLearning && c.queue === CardQueue.DayLearn)) {
                changed.set(String(c.id), Object.assign({}, c, { queue: CardQueue.SchedBuried }));
            }
        }

        const before = sameDay ? history : { day: today, newStudied: 0, reviewStudied: 0 };
        const after = {
            day: today,
            newStudied: before.newStudied + (original.queue === CardQueue.New ? 1 : 0),
            reviewStudied: before.reviewStudied + (original.queue === CardQueue.Review || original.queue === CardQueue.DayLearn ? 1 : 0),
        };
        const out = [answered].concat(Array.from(changed.values()));
        const stored = new Map(cards.map((c) => [String(c.id), c]));
        return { cards: out, history: after, undo: { cards: out.map((c) => stored.get(String(c.id))), history: history || null } };
    }

    // ---- Exports ----------------------------------------------------------------------------

    const Scheduler = {
        CardType, CardQueue, Grade, ReviewMix, DEFAULT_OPTIONS,
        newCard, answerCard, nextIntervals, timing,
        studyDay, buildQueue, answerQueue, refreshQueue, gradeCard, buildBalancer,
        // For the Node test seam: Anki's internals under test.
        internals: {
            stateContext, learningSteps, maybeRoundInDays, nextStates, passingReviewIntervals, withReviewFuzz,
            constrainedFuzzBounds, answerButtonTime, answerButtonTimeCollapsible,
            fnvHash, intersperse, sampleWeightedIndex, pcg32, chacha12Rng, seededRng, randomUnitF32, randomRangeU32, fuzzSeed, learningIvlWithFuzz,
        },
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = Scheduler;
    else root.Scheduler = Scheduler;
}(typeof self !== 'undefined' ? self : this));
