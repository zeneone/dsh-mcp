/**
 * Tool bridge unit tests: naming contract and content projection.
 */
import { describe, expect, it } from 'vitest'
import { extractText, publicToolName } from '../src/engine/bridge.ts'

describe('publicToolName', () => {
  it('keeps clean names verbatim', () => {
    expect(publicToolName('filesystem', 'read_file')).toBe('mcp__filesystem__read_file')
    expect(publicToolName('server', 'list')).toBe('mcp__server__list')
  })

  it('normalizes invalid characters with a stable hash', () => {
    const name = publicToolName('fs', 'my tool.name!')
    expect(name).toMatch(/^mcp__fs__my_tool_name_+[0-9a-f]{12}$/)
    expect(name).toBe(publicToolName('fs', 'my tool.name!')) // deterministic
    // distinct identities never collapse
    expect(publicToolName('fs', 'my tool.name!')).not.toBe(publicToolName('fs2', 'my tool.name!'))
  })

  it('truncates overlong names to the 64-char contract', () => {
    const name = publicToolName('server', 'x'.repeat(80))
    expect(name.length).toBeLessThanOrEqual(64)
    expect(name).toMatch(/^[A-Za-z0-9_-]+$/)
  })
})

describe('extractText', () => {
  it('joins text blocks with newlines', () => {
    expect(extractText([{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }], 't')).toBe('a\nb')
  })

  it('placeholders unsupported blocks', () => {
    const out = extractText([{ type: 'image', mimeType: 'image/png', data: 'x' }], 't')
    expect(out).toContain('image unavailable')
  })

  it('handles non-array content', () => {
    expect(extractText(undefined, 't')).toBe('(t returned no model-visible content)')
  })
})
