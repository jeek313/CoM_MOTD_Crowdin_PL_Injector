'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const playback = require('../CoM_MOTD_Crowdin_PL_Injector/src/playback.js');

class FakeContext {
  constructor() {
    this.currentTime = 0;
    this.state = 'suspended';
    this.destination = {};
    this.sources = [];
    this.resumed = 0;
  }
  resume() { this.resumed++; this.state = 'running'; return Promise.resolve(); }
  createBuffer(channels, length, sampleRate) {
    return { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, copied: [], copyToChannel(data, ch) { this.copied[ch] = data; } };
  }
  createBufferSource() {
    const src = { buffer: null, onended: null, starts: [], stops: 0, connect() {}, start(when, offset) { this.starts.push(offset); }, stop() { this.stops++; } };
    this.sources.push(src);
    return src;
  }
}

function setup(seconds = 3) {
  const ctx = new FakeContext();
  let created = 0;
  const engine = playback.createPlaybackEngine(() => { created++; return ctx; });
  const sampleRate = 1000;
  engine.load({ sampleRate, channels: [new Float32Array(seconds * sampleRate)], length: seconds * sampleRate });
  return { ctx, engine, created: () => created };
}

const lastSource = ctx => ctx.sources[ctx.sources.length - 1];

test('load sets duration without creating an audio context', () => {
  const { engine, created } = setup(3);
  assert.equal(engine.duration, 3);
  assert.equal(engine.position, 0);
  assert.equal(engine.playing, false);
  assert.equal(created(), 0);
});

test('play from 0, position follows the clock, pause freezes it', () => {
  const { ctx, engine } = setup(3);
  engine.play();
  assert.equal(engine.playing, true);
  assert.equal(ctx.resumed, 1);
  assert.deepEqual(lastSource(ctx).starts, [0]);
  ctx.currentTime += 1.5;
  assert.equal(engine.position, 1.5);
  engine.pause();
  ctx.currentTime += 5;
  assert.equal(engine.position, 1.5);
  assert.equal(engine.playing, false);
});

test('resume starts the source at the paused offset', () => {
  const { ctx, engine } = setup(3);
  engine.play();
  ctx.currentTime += 1.5;
  engine.pause();
  engine.toggle();
  assert.deepEqual(lastSource(ctx).starts, [1.5]);
  assert.equal(engine.playing, true);
});

test('seek clamps to [0, duration] and restarts the source while playing', () => {
  const { ctx, engine } = setup(3);
  engine.play();
  const first = lastSource(ctx);
  engine.seek(10);
  assert.equal(engine.position, 3);
  assert.equal(first.stops, 1);
  engine.seek(-1);
  assert.equal(engine.position, 0);
  assert.deepEqual(lastSource(ctx).starts, [0]);
  assert.equal(engine.playing, true);
});

test('seek while paused moves the position and stays paused', () => {
  const { ctx, engine } = setup(3);
  engine.seek(2);
  assert.equal(engine.position, 2);
  assert.equal(engine.playing, false);
  assert.equal(ctx.sources.length, 0);
});

test('natural end resets to 0 and stops playing', () => {
  const { ctx, engine } = setup(3);
  let changes = 0;
  engine.onChange(() => changes++);
  engine.play();
  ctx.currentTime += 3;
  lastSource(ctx).onended();
  assert.equal(engine.playing, false);
  assert.equal(engine.position, 0);
  assert.ok(changes >= 2);
});

test('load() while playing stops the old source; its late onended has no effect', () => {
  const { ctx, engine } = setup(3);
  engine.play();
  const old = lastSource(ctx);
  const oldOnEnded = old.onended;
  engine.load({ sampleRate: 1000, channels: [new Float32Array(5000)], length: 5000 });
  assert.equal(old.stops, 1);
  assert.equal(engine.playing, false);
  engine.play();
  ctx.currentTime += 1;
  if (oldOnEnded) oldOnEnded();
  if (old.onended) old.onended();
  assert.equal(engine.playing, true);
  assert.equal(engine.duration, 5);
  assert.equal(engine.position, 1);
});

test('unload clears the line', () => {
  const { engine } = setup(3);
  engine.unload();
  assert.equal(engine.duration, 0);
  assert.equal(engine.position, 0);
  engine.play();
  assert.equal(engine.playing, false);
});
