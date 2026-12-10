// Known-answer tests for the fuzz RNG, ported from rand 0.10.3 rngs/std.rs
// (test_chacha_true_values_1..3) and rand_core's test_seed_from_u64.

const assert = require('assert');
const { internals } = require('../../../js/scheduler.js');

function u128s(rng) {
    const out = [];
    for (let i = 0; i < 8; i++) {
        let v = 0n;
        for (let w = 0; w < 4; w++) v |= BigInt(rng.nextU32()) << BigInt(32 * w);
        out.push(v);
    }
    return out;
}

const ZERO_KEY = new Array(8).fill(0);

module.exports = async function () {
    assert.deepStrictEqual(u128s(internals.chacha12Rng(ZERO_KEY)), [
        0xd583265f12ce1f8153f955076a9af49bn,
        0x5f15ae2ea589007e1474e049bbc32904n,
        0x798cfaac3428e82cc0e37ad279f86405n,
        0xbe2613412fe80b611969dea02c9f623an,
        0x3d17e08c3371fc86fe743e204188d50bn,
        0xb489c04c21851515cccbbd19b7eb28c6n,
        0x43c88c1b97b802c611f14ca1cd8d2542n,
        0x1693e617b0a64427c0515190ca461ee9n,
    ], 'ChaCha12 test vector 1');

    assert.deepStrictEqual(u128s(internals.chacha12Rng([1, 0, 0, 0, 0, 0, 0, 0])), [
        0x9a225cdf090f0eef6b0565d596e0512n,
        0x10dd4d0bff1802930f5d5290278c2449n,
        0xfefdfe067d7a109ee254a4d9392200a6n,
        0xc029dc60c972179bf2f944a0eb0f21f0n,
        0x2a37692ab05e660e2404c6cbc566730cn,
        0xc8a72980b8c4c72a0978bb6fb279f97an,
        0xaf15ba8e302e43907dfcbb17c23b5154n,
        0xa9177125baafe601560d10ef48eb5ac6n,
    ], 'ChaCha12 test vector 2');

    assert.deepStrictEqual(u128s(internals.chacha12Rng(ZERO_KEY, [1, 0])), [
        0x3de08d69eff7ba6d4b8c827bf8bdb864n,
        0x6929e19be5ad36988f411457633fb3f8n,
        0xa5995d1de898cb9efccf8ef3a053c946n,
        0xf1d8f021fb3f31ee4b9450a9a8ffcedn,
        0x28886a59a2b923fe42c422f2a7b49d55n,
        0x23c72a9150a17ca76e8963134fee2251n,
        0x67b7d07029cb2037e802f6a024bf0bfn,
        0x6fa2523bbd836d3a01c8137c82b91afcn,
    ], 'ChaCha12 test vector 3');

    // rand_core test_seed_from_u64: the first two PCG32 words of seed 0.
    const state = { v: 0n };
    const lo = BigInt(internals.pcg32(state));
    const hi = BigInt(internals.pcg32(state));
    assert.strictEqual((hi << 32n) | lo, 5029875928683246316n, 'seed_from_u64(0) bytes');
};
