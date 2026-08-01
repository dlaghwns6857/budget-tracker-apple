import assert from 'node:assert/strict'
import {
  isHidden,
  parentOf,
  subCategoriesFor,
  toggleHidden,
  unassignedCustom,
  visible,
} from './categoryVisibility.js'

describe('hiding', () => {
  it('drops hidden names from a picker list', () => {
    assert.deepEqual(visible(['외식', '배달', '카페·간식'], ['배달']), ['외식', '카페·간식'])
  })

  it('toggles both ways', () => {
    assert.deepEqual(toggleHidden('배달', []), ['배달'])
    assert.deepEqual(toggleHidden('배달', ['배달']), [])
  })

  it('leaves the list alone when nothing is hidden', () => {
    const names = ['외식', '배달']
    assert.deepEqual(visible(names, []), names)
    assert.equal(isHidden('외식', []), false)
  })
})

describe('parentOf', () => {
  it('returns an assigned main category', () => {
    assert.equal(parentOf('헬스보충제', { 헬스보충제: '건강·의료' }), '건강·의료')
  })

  it('ignores an assignment to something that is not a main category', () => {
    // A renamed or removed main category must not strand the child.
    assert.equal(parentOf('헬스보충제', { 헬스보충제: '없는분류' }), null)
  })

  it('returns null when unassigned', () => {
    assert.equal(parentOf('헬스보충제', {}), null)
  })
})

describe('subCategoriesFor', () => {
  const custom = ['헬스보충제', '반려견 미용']

  it('lists a main category\'s own sub-categories', () => {
    const subs = subCategoriesFor('건강·의료')
    assert.ok(subs.includes('병원·약국'))
    assert.ok(subs.includes('운동·헬스'))
  })

  it('includes custom categories assigned to it', () => {
    const subs = subCategoriesFor('건강·의료', {
      customCategories: custom,
      settings: { customCategoryParents: { 헬스보충제: '건강·의료' } },
    })
    assert.ok(subs.includes('헬스보충제'))
    assert.ok(!subs.includes('반려견 미용'))
  })

  it('omits hidden ones', () => {
    const subs = subCategoriesFor('건강·의료', {
      settings: { hiddenCategories: ['심리·상담'] },
    })
    assert.ok(!subs.includes('심리·상담'))
    assert.ok(subs.includes('병원·약국'))
  })

  it('hides a custom category too', () => {
    const subs = subCategoriesFor('건강·의료', {
      customCategories: custom,
      settings: {
        customCategoryParents: { 헬스보충제: '건강·의료' },
        hiddenCategories: ['헬스보충제'],
      },
    })
    assert.ok(!subs.includes('헬스보충제'))
  })
})

describe('unassignedCustom', () => {
  it('returns only the ones with no home', () => {
    const result = unassignedCustom(['헬스보충제', '반려견 미용'], { 헬스보충제: '건강·의료' })
    assert.deepEqual(result, ['반려견 미용'])
  })
})
