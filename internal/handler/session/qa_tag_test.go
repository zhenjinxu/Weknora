package session

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestMergeKnowledgeTargets_NoMentions(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		[]string{"kb-1", "kb-2"},
		[]string{"file-1"},
		nil,
	)
	assert.Equal(t, []string{"kb-1", "kb-2"}, kbIDs)
	assert.Equal(t, []string{"file-1"}, knowledgeIDs)
	assert.Empty(t, tagIDs)
}

func TestMergeKnowledgeTargets_KbAndFileMentions(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		[]string{"kb-1"},
		nil,
		[]MentionedItemRequest{
			{ID: "kb-2", Name: "KB2", Type: "kb", KBType: "document"},
			{ID: "file-1", Name: "F1", Type: "file"},
		},
	)
	assert.ElementsMatch(t, []string{"kb-1", "kb-2"}, kbIDs)
	assert.ElementsMatch(t, []string{"file-1"}, knowledgeIDs)
	assert.Empty(t, tagIDs)
}

func TestMergeKnowledgeTargets_TagMentionAddsKbAndTag(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		nil,
		nil,
		[]MentionedItemRequest{
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"},
		},
	)
	// Tag mention should add parent KB to kbIDs and tag ID to tagIDs
	assert.Equal(t, []string{"kb-1"}, kbIDs)
	assert.Empty(t, knowledgeIDs)
	assert.Equal(t, []string{"tag-1"}, tagIDs)
}

func TestMergeKnowledgeTargets_MultipleTagsFromSameKb(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		nil,
		nil,
		[]MentionedItemRequest{
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"},
			{ID: "tag-2", Name: "财务", Type: "tag", KBID: "kb-1"},
		},
	)
	// KB should appear only once (deduplicated)
	assert.Equal(t, []string{"kb-1"}, kbIDs)
	assert.Empty(t, knowledgeIDs)
	assert.ElementsMatch(t, []string{"tag-1", "tag-2"}, tagIDs)
}

func TestMergeKnowledgeTargets_TagsFromDifferentKbs(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		nil,
		nil,
		[]MentionedItemRequest{
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"},
			{ID: "tag-2", Name: "财务", Type: "tag", KBID: "kb-2"},
		},
	)
	assert.ElementsMatch(t, []string{"kb-1", "kb-2"}, kbIDs)
	assert.Empty(t, knowledgeIDs)
	assert.ElementsMatch(t, []string{"tag-1", "tag-2"}, tagIDs)
}

func TestMergeKnowledgeTargets_MixedKbTagFileMentions(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		[]string{"kb-1"},
		[]string{"file-1"},
		[]MentionedItemRequest{
			{ID: "kb-2", Name: "KB2", Type: "kb", KBType: "document"},
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"}, // kb-1 already in request
			{ID: "file-2", Name: "F2", Type: "file"},
			{ID: "tag-2", Name: "财务", Type: "tag", KBID: "kb-3"}, // new KB
		},
	)
	assert.ElementsMatch(t, []string{"kb-1", "kb-2", "kb-3"}, kbIDs)
	assert.ElementsMatch(t, []string{"file-1", "file-2"}, knowledgeIDs)
	assert.ElementsMatch(t, []string{"tag-1", "tag-2"}, tagIDs)
}

func TestMergeKnowledgeTargets_DuplicateTagIgnored(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		nil,
		nil,
		[]MentionedItemRequest{
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"},
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"}, // duplicate
		},
	)
	assert.Equal(t, []string{"kb-1"}, kbIDs)
	assert.Empty(t, knowledgeIDs)
	assert.Equal(t, []string{"tag-1"}, tagIDs) // only one
}

func TestMergeKnowledgeTargets_EmptyIDs(t *testing.T) {
	kbIDs, knowledgeIDs, tagIDs := mergeKnowledgeTargets(
		[]string{"", "kb-1"},
		[]string{""},
		[]MentionedItemRequest{
			{ID: "", Name: "", Type: "kb"}, // empty ID should be skipped
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: ""}, // empty KBID
		},
	)
	assert.Equal(t, []string{"kb-1"}, kbIDs)
	assert.Empty(t, knowledgeIDs)
	assert.Equal(t, []string{"tag-1"}, tagIDs)
}

func TestMergeKnowledgeTargets_TagWithExistingKbDoesNotDuplicate(t *testing.T) {
	// When the tag's parent KB is already explicitly selected, no duplicate
	kbIDs, _, tagIDs := mergeKnowledgeTargets(
		[]string{"kb-1"},
		nil,
		[]MentionedItemRequest{
			{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"},
		},
	)
	assert.Equal(t, []string{"kb-1"}, kbIDs) // not duplicated
	assert.Equal(t, []string{"tag-1"}, tagIDs)
}

func TestConvertMentionedItems_PassesKBID(t *testing.T) {
	items := convertMentionedItems([]MentionedItemRequest{
		{ID: "tag-1", Name: "合规", Type: "tag", KBID: "kb-1"},
		{ID: "kb-1", Name: "KB1", Type: "kb", KBType: "document"},
	})
	assert.Len(t, items, 2)
	assert.Equal(t, "tag-1", items[0].ID)
	assert.Equal(t, "tag", items[0].Type)
	assert.Equal(t, "kb-1", items[0].KBID)
	assert.Equal(t, "kb-1", items[1].ID)
	assert.Equal(t, "kb", items[1].Type)
	assert.Empty(t, items[1].KBID)
}

func TestConvertMentionedItems_EmptyReturnsNil(t *testing.T) {
	assert.Nil(t, convertMentionedItems(nil))
	assert.Nil(t, convertMentionedItems([]MentionedItemRequest{}))
}
