import { describe, expect, it } from 'vitest'
import { buttonClass } from '../web/lib/buttons.ts'

// v59: the shared Button's classes, which base.css styles by name
describe('buttonClass', () => {
  it('leaves a plain button without a class, so it gets the plain look (`button:not([class])`)', () => {
    expect(buttonClass({})).toBeUndefined()
    expect(buttonClass({ variant: 'plain' })).toBeUndefined()
    expect(buttonClass({ className: '  ' })).toBeUndefined()
  })
  it('puts the variant, then the size, then the caller\'s classes', () => {
    expect(buttonClass({ variant: 'merge' })).toBe('merge')
    expect(buttonClass({ variant: 'ghost', size: 'small', className: 'group-action' })).toBe('ghost small group-action')
    expect(buttonClass({ size: 'small', className: 'rerun-jobs' })).toBe('small rerun-jobs')
  })
  it('says each class once', () => {
    expect(buttonClass({ variant: 'ghost', className: 'icon-button ghost' })).toBe('ghost icon-button')
  })
})
