import assert from 'node:assert/strict'
import test from 'node:test'

// Tests for @tag mention functionality in the chat system.
// These verify the data flow logic that connects the frontend mention
// selector to the backend chat API.

// ---- Type definitions (mirror of the Vue component types) ----
type MentionItem = {
  id: string
  name: string
  type: 'kb' | 'file' | 'tag'
  kbType?: 'document' | 'faq'
  kbId?: string
  color?: string
  kbName?: string
}

// ---- Core logic extracted for testing ----

/**
 * Merges @mentioned items into KB/file ID sets (mirrors chat/index.vue logic).
 * Returns { kbIds, knowledgeIds } where:
 *   - kbIds includes tag parent KBs
 *   - knowledgeIds includes file IDs
 */
function mergeMentionedItemsIntoIds(
  sidebarKbIds: string[],
  sidebarFileIds: string[],
  mentionedItems: MentionItem[],
): { kbIds: string[]; knowledgeIds: string[] } {
  const kbIdSet = new Set(sidebarKbIds)
  const fileIdSet = new Set(sidebarFileIds)
  for (const item of mentionedItems || []) {
    if (!item?.id) continue
    if (item.type === 'kb' && !kbIdSet.has(item.id)) {
      kbIdSet.add(item.id)
    } else if (item.type === 'file' && !fileIdSet.has(item.id)) {
      fileIdSet.add(item.id)
    } else if (item.type === 'tag' && item.kbId && !kbIdSet.has(item.kbId)) {
      kbIdSet.add(item.kbId)
    }
  }
  return { kbIds: [...kbIdSet], knowledgeIds: [...fileIdSet] }
}

/**
 * Builds the mentioned_items payload for the API request.
 * Tag items include kb_id; others don't.
 */
function buildMentionedItemsPayload(
  selectedItems: MentionItem[],
): Array<{ id: string; name: string; type: string; kb_type?: string; kb_id?: string }> {
  return selectedItems.map(item => ({
    id: item.id,
    name: item.name,
    type: item.type,
    kb_type: item.type === 'kb' ? (item.kbType || 'document') : undefined,
    kb_id: item.type === 'tag' ? item.kbId : undefined,
  }))
}

/**
 * Filters tag items from a mixed list of mention items by query string.
 */
function filterTagsByQuery(
  tags: MentionItem[],
  query: string,
): MentionItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return tags
  return tags.filter(t => t.name.toLowerCase().includes(q))
}

// ---- Tests ----

test('mergeMentionedItemsIntoIds: tag adds parent KB to kbIds', () => {
  const result = mergeMentionedItemsIntoIds(
    [],
    [],
    [{ id: 'tag-1', name: '合规', type: 'tag', kbId: 'kb-1' }],
  )
  assert.deepEqual(result.kbIds, ['kb-1'])
  assert.deepEqual(result.knowledgeIds, [])
})

test('mergeMentionedItemsIntoIds: tag KB deduplicated with sidebar selection', () => {
  const result = mergeMentionedItemsIntoIds(
    ['kb-1'], // already selected in sidebar
    [],
    [{ id: 'tag-1', name: '合规', type: 'tag', kbId: 'kb-1' }],
  )
  assert.deepEqual(result.kbIds, ['kb-1']) // not duplicated
})

test('mergeMentionedItemsIntoIds: multiple tags from different KBs', () => {
  const result = mergeMentionedItemsIntoIds(
    [],
    [],
    [
      { id: 'tag-1', name: '合规', type: 'tag', kbId: 'kb-1' },
      { id: 'tag-2', name: '财务', type: 'tag', kbId: 'kb-2' },
    ],
  )
  assert.equal(result.kbIds.length, 2)
  assert.ok(result.kbIds.includes('kb-1'))
  assert.ok(result.kbIds.includes('kb-2'))
})

test('mergeMentionedItemsIntoIds: mixed KB, tag, and file mentions', () => {
  const result = mergeMentionedItemsIntoIds(
    ['kb-1'],
    ['file-1'],
    [
      { id: 'kb-2', name: 'KB2', type: 'kb' },
      { id: 'tag-1', name: '合规', type: 'tag', kbId: 'kb-1' }, // kb-1 already present
      { id: 'tag-2', name: '财务', type: 'tag', kbId: 'kb-3' }, // new KB
      { id: 'file-2', name: 'F2', type: 'file' },
    ],
  )
  assert.equal(result.kbIds.length, 3) // kb-1, kb-2, kb-3
  assert.ok(result.kbIds.includes('kb-1'))
  assert.ok(result.kbIds.includes('kb-2'))
  assert.ok(result.kbIds.includes('kb-3'))
  assert.equal(result.knowledgeIds.length, 2) // file-1, file-2
  assert.ok(result.knowledgeIds.includes('file-1'))
  assert.ok(result.knowledgeIds.includes('file-2'))
})

test('mergeMentionedItemsIntoIds: tag without kbId is ignored', () => {
  const result = mergeMentionedItemsIntoIds(
    [],
    [],
    [{ id: 'tag-1', name: '合规', type: 'tag' } as MentionItem],
  )
  assert.deepEqual(result.kbIds, [])
})

test('buildMentionedItemsPayload: tag items include kb_id', () => {
  const items: MentionItem[] = [
    { id: 'kb-1', name: 'KB1', type: 'kb', kbType: 'document' },
    { id: 'tag-1', name: '合规', type: 'tag', kbId: 'kb-1', color: '#ff0000' },
    { id: 'file-1', name: 'F1', type: 'file' },
  ]
  const payload = buildMentionedItemsPayload(items)
  assert.equal(payload.length, 3)

  // KB item
  assert.equal(payload[0].type, 'kb')
  assert.equal(payload[0].kb_type, 'document')
  assert.equal(payload[0].kb_id, undefined)

  // Tag item
  assert.equal(payload[1].type, 'tag')
  assert.equal(payload[1].kb_id, 'kb-1')
  assert.equal(payload[1].kb_type, undefined)

  // File item
  assert.equal(payload[2].type, 'file')
  assert.equal(payload[2].kb_id, undefined)
})

test('filterTagsByQuery: filters by name substring', () => {
  const tags: MentionItem[] = [
    { id: 'tag-1', name: '合规文档', type: 'tag', kbId: 'kb-1' },
    { id: 'tag-2', name: '财务报表', type: 'tag', kbId: 'kb-1' },
    { id: 'tag-3', name: '技术规范', type: 'tag', kbId: 'kb-2' },
  ]
  const result = filterTagsByQuery(tags, '合规')
  assert.equal(result.length, 1)
  assert.equal(result[0].id, 'tag-1')
})

test('filterTagsByQuery: empty query returns all', () => {
  const tags: MentionItem[] = [
    { id: 'tag-1', name: '合规', type: 'tag' },
    { id: 'tag-2', name: '财务', type: 'tag' },
  ]
  const result = filterTagsByQuery(tags, '')
  assert.equal(result.length, 2)
})

test('filterTagsByQuery: case-insensitive match', () => {
  const tags: MentionItem[] = [
    { id: 'tag-1', name: 'Compliance', type: 'tag' },
    { id: 'tag-2', name: 'Finance', type: 'tag' },
  ]
  const result = filterTagsByQuery(tags, 'compliance')
  assert.equal(result.length, 1)
  assert.equal(result[0].id, 'tag-1')
})

// ---- Backend data flow simulation ----

/**
 * Simulates the Go mergeKnowledgeTargets function behavior.
 */
function simulateBackendMerge(
  requestKBIDs: string[],
  requestKnowledgeIDs: string[],
  mentionedItems: Array<{ id: string; type: string; kb_id?: string }>,
): { kbIDs: string[]; knowledgeIDs: string[]; tagIDs: string[] } {
  const kbIDSet = new Set(requestKBIDs.filter(Boolean))
  const knowledgeIDSet = new Set(requestKnowledgeIDs.filter(Boolean))
  const tagIDSet = new Set<string>()
  const tagIDs: string[] = []

  for (const item of mentionedItems) {
    if (!item.id) continue
    switch (item.type) {
      case 'kb':
        kbIDSet.add(item.id)
        break
      case 'file':
        knowledgeIDSet.add(item.id)
        break
      case 'tag':
        if (!tagIDSet.has(item.id)) {
          tagIDs.push(item.id)
          tagIDSet.add(item.id)
        }
        if (item.kb_id) {
          kbIDSet.add(item.kb_id)
        }
        break
    }
  }
  return { kbIDs: [...kbIDSet], knowledgeIDs: [...knowledgeIDSet], tagIDs }
}

test('backend merge: tag mention produces correct kbIDs and tagIDs', () => {
  const payload = buildMentionedItemsPayload([
    { id: 'tag-1', name: '合规', type: 'tag', kbId: 'kb-1' },
  ])
  const result = simulateBackendMerge([], [], payload)
  assert.deepEqual(result.kbIDs, ['kb-1'])
  assert.deepEqual(result.tagIDs, ['tag-1'])
  assert.deepEqual(result.knowledgeIDs, [])
})

test('backend merge: end-to-end flow from frontend selection to backend result', () => {
  // Step 1: User selects a tag in the UI
  const selectedItems: MentionItem[] = [
    { id: 'tag-1', name: '合规', type: 'tag', kbId: 'kb-1', color: '#07c05f' },
    { id: 'kb-2', name: '技术文档', type: 'kb', kbType: 'document' },
  ]

  // Step 2: Frontend merges into kb/file ID sets
  const frontendMerge = mergeMentionedItemsIntoIds([], [], selectedItems)
  assert.ok(frontendMerge.kbIds.includes('kb-1')) // tag's parent KB
  assert.ok(frontendMerge.kbIds.includes('kb-2')) // explicit KB

  // Step 3: Frontend builds API payload
  const payload = buildMentionedItemsPayload(selectedItems)
  assert.equal(payload.length, 2)
  const tagPayload = payload.find(p => p.type === 'tag')
  assert.ok(tagPayload)
  assert.equal(tagPayload!.kb_id, 'kb-1')

  // Step 4: Backend processes the payload
  const backendResult = simulateBackendMerge(
    frontendMerge.kbIds,
    frontendMerge.knowledgeIds,
    payload,
  )
  assert.ok(backendResult.kbIDs.includes('kb-1'))
  assert.ok(backendResult.kbIDs.includes('kb-2'))
  assert.deepEqual(backendResult.tagIDs, ['tag-1'])
})
