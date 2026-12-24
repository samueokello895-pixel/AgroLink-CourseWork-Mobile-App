// app/comments/[id].tsx — Comments for a video feed post
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ListRenderItem,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/store';

/* =========================================================
   API
========================================================= */
const API_BASE = 'https://communitybuzzspace.com/agrovideo.php';

const BRAND_GREEN = '#0B7A43';
const BRAND_DARK  = '#083A24';

/* Fixed height of the header below the status bar. Used for KAV offset. */
const HEADER_BASE_HEIGHT = 58;

/* =========================================================
   TYPES
========================================================= */
type Comment = {
  id: string;
  body: string;
  createdAt: string;
  author: {
    id: string;
    firstName: string;
    lastName: string | null;
    profilePhoto: string | null;
    role: string;
    farmName: string | null;
    businessName: string | null;
  };
};

/* =========================================================
   HELPERS
========================================================= */
function cleanServerBody(raw: string, maxLen = 300): string {
  if (!raw) return 'empty response';
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function formatServerError(json: any, fallback: string): string {
  const base = json?.message ?? fallback;
  if (json?.debug) {
    try {
      return `${base}\n\nDEBUG:\n${JSON.stringify(json.debug, null, 2)}`;
    } catch {
      return base;
    }
  }
  return base;
}

function initials(first?: string | null, last?: string | null): string {
  const a = (first ?? '').trim().charAt(0);
  const b = (last ?? '').trim().charAt(0);
  return (a + b).toUpperCase() || 'AG';
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';

  const diff = Date.now() - then;
  const sec  = Math.floor(diff / 1000);
  const min  = Math.floor(sec / 60);
  const hr   = Math.floor(min / 60);
  const day  = Math.floor(hr / 24);
  const wk   = Math.floor(day / 7);

  if (sec < 60) return 'now';
  if (min < 60) return `${min}m`;
  if (hr  < 24) return `${hr}h`;
  if (day < 7)  return `${day}d`;
  if (wk  < 52) return `${wk}w`;
  return new Date(iso).toLocaleDateString();
}

/* =========================================================
   SCREEN
========================================================= */
export default function CommentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadError, setLoadError] = useState('');

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const inputRef = useRef<TextInput>(null);
  const listRef = useRef<FlatList<Comment>>(null);

  /* ---------------------------------------------------------
     FETCH COMMENTS
  --------------------------------------------------------- */
  const fetchComments = useCallback(
    async (nextPage: number, replace = false) => {
      if (!id) return;
      try {
        const params = new URLSearchParams({
          action: 'comments',
          postfeed_id: String(id),
          page: String(nextPage),
          limit: '20',
        });

        const res = await fetch(`${API_BASE}?${params.toString()}`, {
          headers: { Accept: 'application/json' },
        });
        const text = await res.text();

        let json: any;
        try {
          json = JSON.parse(text);
        } catch {
          console.error('[comments] Non-JSON feed response:', text);
          throw new Error(
            `Server error (${res.status}): ${cleanServerBody(text, 200)}`,
          );
        }

        if (!json?.success) {
          throw new Error(formatServerError(json, 'Load failed'));
        }

        setComments((prev) =>
          replace ? json.comments : [...prev, ...json.comments],
        );
        setHasMore(Boolean(json.has_more));
        setTotal(Number(json.total ?? 0));
        setPage(nextPage);
        setLoadError('');
      } catch (e: any) {
        console.warn('[comments] fetchComments failed:', e);
        setLoadError(e?.message ?? 'Could not load comments.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [id],
  );

  useEffect(() => {
    fetchComments(1, true);
  }, [fetchComments]);

  const onEndReached = () => {
    if (!hasMore || loadingMore || loading) return;
    setLoadingMore(true);
    fetchComments(page + 1);
  };

  const onRetry = () => {
    setLoading(true);
    fetchComments(1, true);
  };

  /* ---------------------------------------------------------
     SEND COMMENT  (optimistic insert, with rollback)
  --------------------------------------------------------- */
  const sendComment = async () => {
    if (!user || !id) return;

    const body = draft.trim();
    if (body.length === 0) return;
    if (body.length > 1000) {
      setSendError('Comment is too long (max 1000 characters).');
      return;
    }

    setSendError('');
    setSending(true);

    /* Optimistic row */
    const optimisticId = `tmp_${Date.now()}`;
    const optimistic: Comment = {
      id: optimisticId,
      body,
      createdAt: new Date().toISOString(),
      author: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName ?? null,
        profilePhoto: user.profilePhoto ?? null,
        role: user.role,
        farmName: user.farmName ?? null,
        businessName: user.businessName ?? null,
      },
    };

    setComments((prev) => [optimistic, ...prev]);
    setDraft('');
    setTotal((t) => t + 1);

    /* Keep the newest comment in view */
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    });

    try {
      const res = await fetch(`${API_BASE}?action=comment_create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postfeed_id: String(id),
          user_id: user.id,
          body,
        }),
      });

      const text = await res.text();

      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        console.error('[comments] Non-JSON send response:', text);
        throw new Error(
          `Server error (${res.status}): ${cleanServerBody(text, 200)}`,
        );
      }

      if (!json?.success || !json.comment) {
        throw new Error(formatServerError(json, 'Could not post comment.'));
      }

      /* Swap optimistic row for the real one */
      setComments((prev) =>
        prev.map((c) => (c.id === optimisticId ? json.comment : c)),
      );
    } catch (e: any) {
      console.warn('[comments] sendComment failed:', e);

      /* Roll back */
      setComments((prev) => prev.filter((c) => c.id !== optimisticId));
      setTotal((t) => Math.max(0, t - 1));
      setDraft(body);

      Alert.alert(
        'Comment not posted',
        e?.message ?? 'Please try again.',
        [{ text: 'OK' }],
      );
    } finally {
      setSending(false);
    }
  };

  /* ---------------------------------------------------------
     RENDER
  --------------------------------------------------------- */
  const renderItem: ListRenderItem<Comment> = ({ item }) => (
    <CommentRow comment={item} />
  );

  /* The KAV must know how far the top of its container sits
     below the top of the screen — that's the header height. */
  const kavOffset = Platform.OS === 'ios' ? insets.top + HEADER_BASE_HEIGHT : 0;

  /* Bottom safe padding for the composer when the keyboard is down. */
  const composerBottomInset = Math.max(insets.bottom, 10);

  return (
    <View style={styles.root}>
      {/* ============ GREEN HEADER ============ */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top + 8,
            height: insets.top + HEADER_BASE_HEIGHT,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => router.back()}
          activeOpacity={0.85}
        >
          <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <View style={styles.headerLogo}>
            <Ionicons name="chatbubbles" size={16} color={BRAND_GREEN} />
          </View>
          <Text style={styles.headerTitle}>
            {total > 0
              ? `${total} comment${total === 1 ? '' : 's'}`
              : 'Comments'}
          </Text>
        </View>

        <View style={styles.headerBtn} />
      </View>

      {/* ============ LOAD ERROR BANNER ============ */}
      {loadError ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={16} color="#B23A3A" />
          <Text style={styles.errorBannerText} numberOfLines={4}>
            {loadError}
          </Text>
          <TouchableOpacity onPress={onRetry} style={styles.errorBannerBtn}>
            <Text style={styles.errorBannerBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.kav}
        /* iOS pushes the whole layout up; Android with adjustResize
           shrinks the container, so 'height' is the correct behavior. */
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={kavOffset}
        enabled
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={BRAND_GREEN} size="large" />
            <Text style={styles.loadingText}>Loading comments…</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={comments}
            keyExtractor={(c) => c.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onEndReached={onEndReached}
            onEndReachedThreshold={0.5}
            ListEmptyComponent={
              <View style={styles.empty}>
                <View style={styles.emptyIcon}>
                  <Ionicons
                    name="chatbubble-ellipses-outline"
                    size={38}
                    color={BRAND_GREEN}
                  />
                </View>
                <Text style={styles.emptyTitle}>No comments yet</Text>
                <Text style={styles.emptyText}>
                  Be the first to say something about this clip.
                </Text>
              </View>
            }
            ListFooterComponent={
              loadingMore ? (
                <View style={{ paddingVertical: 16 }}>
                  <ActivityIndicator color={BRAND_GREEN} />
                </View>
              ) : null
            }
          />
        )}

        {/* Send error banner (inline, above composer) */}
        {sendError ? (
          <View style={styles.sendErrorBar}>
            <Ionicons name="alert-circle-outline" size={15} color="#D45454" />
            <Text style={styles.sendErrorText}>{sendError}</Text>
          </View>
        ) : null}

        {/* ============ COMPOSER ============ */}
        {user ? (
          <View
            style={[
              styles.composer,
              { paddingBottom: composerBottomInset },
            ]}
          >
            {user.profilePhoto ? (
              <Image
                source={{ uri: user.profilePhoto }}
                style={styles.composerAvatar}
              />
            ) : (
              <View style={[styles.composerAvatar, styles.avatarFallback]}>
                <Text style={styles.avatarInitials}>
                  {initials(user.firstName, user.lastName)}
                </Text>
              </View>
            )}

            <TextInput
              ref={inputRef}
              style={styles.input}
              placeholder="Write a comment…"
              placeholderTextColor="#9AA9A0"
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={1000}
              editable={!sending}
              blurOnSubmit={false}
            />

            <TouchableOpacity
              style={[
                styles.sendBtn,
                (!draft.trim() || sending) && styles.sendBtnDisabled,
              ]}
              onPress={sendComment}
              disabled={!draft.trim() || sending}
              activeOpacity={0.8}
            >
              {sending ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            style={[
              styles.loginPrompt,
              { paddingBottom: composerBottomInset + 10 },
            ]}
            onPress={() => router.push('/login')}
            activeOpacity={0.8}
          >
            <Ionicons name="log-in-outline" size={18} color={BRAND_GREEN} />
            <Text style={styles.loginPromptText}>
              Sign in to join the conversation
            </Text>
          </TouchableOpacity>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

/* =========================================================
   COMMENT ROW
========================================================= */
function CommentRow({ comment }: { comment: Comment }) {
  const name =
    comment.author.farmName ||
    comment.author.businessName ||
    `${comment.author.firstName} ${comment.author.lastName ?? ''}`.trim();

  const isOptimistic = comment.id.startsWith('tmp_');

  return (
    <View style={[styles.row, isOptimistic && styles.rowPending]}>
      {comment.author.profilePhoto ? (
        <Image
          source={{ uri: comment.author.profilePhoto }}
          style={styles.rowAvatar}
        />
      ) : (
        <View style={[styles.rowAvatar, styles.avatarFallback]}>
          <Text style={styles.avatarInitials}>
            {initials(comment.author.firstName, comment.author.lastName)}
          </Text>
        </View>
      )}

      <View style={styles.rowBody}>
        <View style={styles.rowHeader}>
          <View style={styles.rowNameWrap}>
            <Text style={styles.rowName} numberOfLines={1}>
              {name}
            </Text>
            {comment.author.role === 'farmer' ? (
              <View style={styles.roleChip}>
                <Ionicons name="leaf" size={9} color={BRAND_GREEN} />
                <Text style={styles.roleChipText}>Farmer</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.rowTime}>
            {isOptimistic ? 'sending…' : relativeTime(comment.createdAt)}
          </Text>
        </View>
        <Text style={styles.rowText}>{comment.body}</Text>
      </View>
    </View>
  );
}

/* =========================================================
   STYLES
========================================================= */
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FBF9' },
  kav: { flex: 1 },

  /* ============ GREEN HEADER ============ */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: BRAND_GREEN,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerLogo: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },

  /* ============ ERROR BANNER ============ */
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FBEDED',
    borderBottomWidth: 1,
    borderBottomColor: '#F4D4D4',
  },
  errorBannerText: {
    flex: 1,
    color: '#B23A3A',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  errorBannerBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  errorBannerBtnText: {
    color: '#B23A3A',
    fontSize: 11,
    fontWeight: '800',
  },

  /* ============ CENTER ============ */
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 8,
  },
  loadingText: { color: '#7A8A81', fontSize: 13, marginTop: 10 },

  /* ============ LIST ============ */
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    flexGrow: 1,
  },

  /* comment row */
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  rowPending: { opacity: 0.55 },
  rowAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EAF6EE',
  },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  rowBody: { flex: 1 },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  rowNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 8,
  },
  rowName: {
    color: '#102A1C',
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  roleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EAF6EE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  roleChipText: {
    color: BRAND_GREEN,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  rowTime: {
    color: '#9AA9A0',
    fontSize: 12,
  },
  rowText: {
    color: '#263D31',
    fontSize: 14,
    lineHeight: 20,
  },

  /* ============ EMPTY ============ */
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyIcon: {
    width: 78,
    height: 78,
    borderRadius: 24,
    backgroundColor: '#EAF6EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyTitle: {
    color: '#102A1C',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 6,
  },
  emptyText: {
    color: '#728077',
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 19,
  },

  /* ============ SEND ERROR ============ */
  sendErrorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#FDEEEE',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#F4D4D4',
  },
  sendErrorText: {
    color: '#D45454',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },

  /* ============ COMPOSER ============ */
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    /* paddingBottom is set inline, from the safe-area inset, so it
       adapts to iPhone home indicator and Android nav bar. */
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2EAE5',
  },
  composerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EAF6EE',
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: 20,
    backgroundColor: '#F1F5F2',
    color: '#163225',
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },

  /* ============ SIGN-IN PROMPT ============ */
  loginPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 18,
    backgroundColor: '#FFFFFF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2EAE5',
  },
  loginPromptText: {
    color: BRAND_GREEN,
    fontSize: 14,
    fontWeight: '700',
  },
});