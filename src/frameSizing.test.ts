import assert from 'node:assert/strict'
import { FRAME_TITLE_H, MIN_FRAME_H, frameHeightForContent } from './frameSizing.ts'

assert.equal(frameHeightForContent(100), MIN_FRAME_H)
assert.equal(frameHeightForContent(MIN_FRAME_H - FRAME_TITLE_H), MIN_FRAME_H)
assert.equal(frameHeightForContent(500), FRAME_TITLE_H + 500)