import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterConversations,
  searchMessagesInConversation,
  toggleMessageReaction,
  voteInPoll,
  getStarredMessages,
  getSharedMedia,
  getTotalUnreadCount,
  formatDuration,
  formatConversationTimestamp,
  generateContextualReply,
  getTranslatableText,
  shouldAutoTranslateMessage,
  applyMessageTranslation,
  applyMessageTranslations,
  toggleMessageTranslationView,
  editMessageInList,
  isMessageExpired,
  filterActiveMessages,
  extractMentions,
  buildUserQrPayload,
  buildWebInviteUrl,
  parseUserQrPayload,
  parseDeviceLinkQrPayload,
  parseQrPayload,
  getMessagePreviewText,
  type Conversation,
  type Message,
} from './chatLogic';

const baseMsg = (overrides: Partial<Message>): Message => ({
  id: 'm1',
  conversationId: 'c1',
  senderId: 'c1',
  senderName: 'Camille',
  kind: 'text',
  text: 'Bonjour',
  timestamp: 1_700_000_000_000,
  status: 'read',
  reactions: [],
  ...overrides,
});

const baseConv = (overrides: Partial<Conversation>): Conversation => ({
  id: 'c1',
  isGroup: false,
  name: 'Camille Laurent',
  initials: 'CL',
  accentColor: '#008069',
  about: 'UX Designer',
  participants: [],
  messages: [baseMsg({})],
  unreadCount: 0,
  pinned: false,
  muted: false,
  favorite: false,
  archived: false,
  ...overrides,
});

test('filterConversations pins first, sorts by latest message, and applies filters', () => {
  const c1 = baseConv({
    id: 'c1',
    name: 'Camille Laurent',
    pinned: false,
    unreadCount: 2,
    messages: [baseMsg({ timestamp: 2000 })],
  });
  const c2 = baseConv({
    id: 'c2',
    name: 'Équipe Lyon',
    isGroup: true,
    pinned: true,
    favorite: true,
    messages: [baseMsg({ id: 'm2', conversationId: 'c2', timestamp: 1000, text: 'Sprint review' })],
  });
  const c3 = baseConv({
    id: 'c3',
    name: 'Archive Test',
    archived: true,
    messages: [baseMsg({ id: 'm3', conversationId: 'c3', timestamp: 5000 })],
  });

  const active = filterConversations([c1, c2, c3], {
    query: '',
    filter: 'all',
    showArchived: false,
  });
  assert.deepEqual(
    active.map((c) => c.id),
    ['c2', 'c1']
  );

  const unreadOnly = filterConversations([c1, c2, c3], {
    query: '',
    filter: 'unread',
    showArchived: false,
  });
  assert.deepEqual(
    unreadOnly.map((c) => c.id),
    ['c1']
  );

  const groupsOnly = filterConversations([c1, c2, c3], {
    query: '',
    filter: 'groups',
    showArchived: false,
  });
  assert.deepEqual(
    groupsOnly.map((c) => c.id),
    ['c2']
  );

  const byMessageQuery = filterConversations([c1, c2, c3], {
    query: 'sprint',
    filter: 'all',
    showArchived: false,
  });
  assert.deepEqual(
    byMessageQuery.map((c) => c.id),
    ['c2']
  );

  const archivedOnly = filterConversations([c1, c2, c3], {
    query: '',
    filter: 'all',
    showArchived: true,
  });
  assert.deepEqual(
    archivedOnly.map((c) => c.id),
    ['c3']
  );
});

test('toggleMessageReaction adds, replaces, and toggles off user reactions', () => {
  const messages = [baseMsg({ id: 'm1', reactions: [] })];

  const afterAdd = toggleMessageReaction(messages, 'm1', '❤️', 'me');
  assert.deepEqual(afterAdd[0].reactions, [{ emoji: '❤️', userIds: ['me'] }]);

  const afterReplace = toggleMessageReaction(afterAdd, 'm1', '👍', 'me');
  assert.deepEqual(afterReplace[0].reactions, [{ emoji: '👍', userIds: ['me'] }]);

  const afterToggleOff = toggleMessageReaction(afterReplace, 'm1', '👍', 'me');
  assert.deepEqual(afterToggleOff[0].reactions, []);
});

test('voteInPoll handles single-choice switching and toggling off', () => {
  const pollMsg = baseMsg({
    id: 'm-poll',
    kind: 'poll',
    poll: {
      question: 'Créneau ?',
      allowMultiple: false,
      options: [
        { id: 'o1', label: '10h', voterIds: [] },
        { id: 'o2', label: '14h', voterIds: [] },
      ],
    },
  });

  const vote1 = voteInPoll([pollMsg], 'm-poll', 'o1', 'me');
  assert.deepEqual(vote1[0].poll?.options[0].voterIds, ['me']);
  assert.deepEqual(vote1[0].poll?.options[1].voterIds, []);

  const switchVote = voteInPoll(vote1, 'm-poll', 'o2', 'me');
  assert.deepEqual(switchVote[0].poll?.options[0].voterIds, []);
  assert.deepEqual(switchVote[0].poll?.options[1].voterIds, ['me']);

  const removeVote = voteInPoll(switchVote, 'm-poll', 'o2', 'me');
  assert.deepEqual(removeVote[0].poll?.options[1].voterIds, []);
});

test('searchMessagesInConversation excludes deleted messages and matches text or attachments', () => {
  const msgs = [
    baseMsg({ id: 'm1', text: 'Contrat validé', timestamp: 100 }),
    baseMsg({ id: 'm2', text: 'Contrat supprimé', deleted: true, timestamp: 200 }),
    baseMsg({
      id: 'm3',
      kind: 'document',
      text: '',
      timestamp: 300,
      attachment: { fileName: 'Contrat_2026.pdf', fileSize: '1.2 Mo' },
    }),
  ];

  const hits = searchMessagesInConversation(msgs, 'contrat');
  assert.deepEqual(
    hits.map((m) => m.id),
    ['m3', 'm1']
  );
});

test('getStarredMessages, getSharedMedia, and getTotalUnreadCount aggregate accurately', () => {
  const c1 = baseConv({
    id: 'c1',
    unreadCount: 3,
    messages: [
      baseMsg({ id: 'm1', starred: true, timestamp: 10 }),
      baseMsg({
        id: 'm2',
        kind: 'image',
        timestamp: 20,
        attachment: { url: '/img.jpg', caption: 'Bureau' },
      }),
    ],
  });
  const c2 = baseConv({
    id: 'c2',
    archived: true,
    unreadCount: 5,
    messages: [baseMsg({ id: 'm3', starred: true, deleted: true, timestamp: 30 })],
  });

  assert.equal(getTotalUnreadCount([c1, c2]), 3);
  assert.equal(getStarredMessages([c1, c2]).length, 1);
  assert.equal(getSharedMedia(c1).length, 1);
});

test('formatDuration, formatConversationTimestamp, and generateContextualReply work deterministically', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(75), '1:15');

  const now = new Date(2026, 10, 24, 15, 30).getTime();
  const earlierToday = new Date(2026, 10, 24, 9, 5).getTime();
  const yesterday = new Date(2026, 10, 23, 18, 0).getTime();

  assert.equal(formatConversationTimestamp(earlierToday, now), '09:05');
  assert.equal(formatConversationTimestamp(yesterday, now), 'Hier');

  const reply = generateContextualReply(baseConv({}), 'Bonjour Camille !');
  assert.equal(reply.senderName, 'Camille Laurent');
  assert.ok(reply.text.includes('Bonjour'));
});

test('translation helpers determine eligibility, apply, and toggle original view', () => {
  const incoming = baseMsg({ id: 'm1', senderId: 'elena', text: 'Hello team!' });
  const outgoing = baseMsg({ id: 'm2', senderId: 'me', text: 'Bonjour !' });
  const voice = baseMsg({ id: 'm3', senderId: 'elena', kind: 'voice', text: '' });
  const deleted = baseMsg({ id: 'm4', senderId: 'elena', deleted: true, text: 'Secret' });

  assert.equal(getTranslatableText(incoming), 'Hello team!');
  assert.equal(shouldAutoTranslateMessage(incoming, 'fr'), true);
  assert.equal(shouldAutoTranslateMessage(outgoing, 'fr'), false);
  assert.equal(shouldAutoTranslateMessage(voice, 'fr'), false);
  assert.equal(shouldAutoTranslateMessage(deleted, 'fr'), false);

  const translated = applyMessageTranslation([incoming], 'm1', {
    targetLanguage: 'fr',
    detectedLanguage: 'anglais',
    translatedText: 'Bonjour l’équipe !',
  });
  assert.equal(translated[0].translation?.translatedText, 'Bonjour l’équipe !');
  assert.equal(translated[0].translation?.showingOriginal, false);
  assert.equal(shouldAutoTranslateMessage(translated[0], 'fr'), false);
  assert.equal(shouldAutoTranslateMessage(translated[0], 'es'), true);

  const toggled = toggleMessageTranslationView(translated, 'm1');
  assert.equal(toggled[0].translation?.showingOriginal, true);
});

test('applyMessageTranslations applies multiple message translations atomically', () => {
  const m1 = baseMsg({ id: 'm1', senderId: 'elena', text: 'Hello' });
  const m2 = baseMsg({ id: 'm2', senderId: 'elena', text: 'How are you?' });
  const m3 = baseMsg({ id: 'm3', senderId: 'me', text: 'Salut' });

  const updated = applyMessageTranslations([m1, m2, m3], {
    m1: { targetLanguage: 'fr', detectedLanguage: 'anglais', translatedText: 'Bonjour' },
    m2: { targetLanguage: 'fr', detectedLanguage: 'anglais', translatedText: 'Comment ça va ?' },
  });

  assert.equal(updated[0].translation?.translatedText, 'Bonjour');
  assert.equal(updated[0].translation?.showingOriginal, false);
  assert.equal(updated[1].translation?.translatedText, 'Comment ça va ?');
  assert.equal(updated[2].translation, undefined);
});

test('editMessageInList updates non-deleted text, editedAt, and mentions', () => {
  const m1 = baseMsg({ id: 'm1', text: 'Rendez-vous demain' });
  const m2 = baseMsg({ id: 'm2', text: 'Supprimé', deleted: true });

  const edited = editMessageInList([m1, m2], 'm1', 'Rendez-vous avec @camille_l et @marc_b', 12345);
  assert.equal(edited[0].text, 'Rendez-vous avec @camille_l et @marc_b');
  assert.equal(edited[0].editedAt, 12345);
  assert.deepEqual(edited[0].mentions, ['camille_l', 'marc_b']);

  const skipDeleted = editMessageInList(edited, 'm2', 'Tentative', 99999);
  assert.equal(skipDeleted[1].text, 'Supprimé');
});

test('ephemeral expiry helpers filter expired messages accurately', () => {
  const now = 1_700_000_000_000;
  const active = baseMsg({ id: 'a1', expiresAt: now + 60_000 });
  const expired = baseMsg({ id: 'e1', expiresAt: now - 1 });
  const permanent = baseMsg({ id: 'p1' });

  assert.equal(isMessageExpired(active, now), false);
  assert.equal(isMessageExpired(expired, now), true);
  assert.equal(isMessageExpired(permanent, now), false);
  assert.deepEqual(
    filterActiveMessages([active, expired, permanent], now).map((m) => m.id),
    ['a1', 'p1']
  );
});

test('extractMentions, QR payload helpers, and video/sticker previews work as expected', () => {
  assert.deepEqual(extractMentions('Salut @Koffi_Pro et @Alice_99 et @koffi_pro'), [
    'koffi_pro',
    'alice_99',
  ]);

  const payload = buildUserQrPayload('@masolo_kin', 'tok-123');
  assert.equal(payload, 'masolo://contact/masolo_kin?k=tok-123');
  assert.deepEqual(parseUserQrPayload(payload), {
    usernameOrId: 'masolo_kin',
    qrToken: 'tok-123',
  });
  assert.deepEqual(parseUserQrPayload('@elena_b'), { usernameOrId: 'elena_b' });

  const webUrl = buildWebInviteUrl('https://masoloapp.example/', 'masolo_kin', 'tok-9');
  assert.equal(webUrl, 'https://masoloapp.example/?invite=%40masolo_kin&k=tok-9');
  assert.deepEqual(parseUserQrPayload(webUrl), {
    usernameOrId: 'masolo_kin',
    qrToken: 'tok-9',
  });
  assert.deepEqual(parseUserQrPayload('/?invite=@nadia_k'), {
    usernameOrId: 'nadia_k',
    qrToken: undefined,
  });
  assert.equal(parseUserQrPayload('https://masoloapp.example/'), null);
  assert.equal(parseUserQrPayload('javascript:alert(1)'), null);

  const videoMsg = baseMsg({
    kind: 'video',
    text: '',
    attachment: { url: '/v.mp4', caption: 'Démo MasoloApp' },
  });
  const stickerMsg = baseMsg({
    kind: 'sticker',
    text: '',
    attachment: { stickerEmoji: '🥳' },
  });
  assert.equal(getMessagePreviewText(videoMsg), 'Vidéo · Démo MasoloApp');
  assert.equal(getMessagePreviewText(stickerMsg), 'Sticker 🥳');
});

test('parseDeviceLinkQrPayload and parseQrPayload distinguish device links from contacts and block unsafe schemes', () => {
  assert.deepEqual(
    parseDeviceLinkQrPayload('masolo://link/lnk-abc123?s=sec-999'),
    { linkId: 'lnk-abc123', secret: 'sec-999' }
  );
  assert.deepEqual(
    parseDeviceLinkQrPayload('https://masoloapp.example/?link=lnk-web1&s=sec-web2'),
    { linkId: 'lnk-web1', secret: 'sec-web2' }
  );
  assert.equal(parseDeviceLinkQrPayload('masolo://link/lnk-abc123'), null);
  assert.equal(parseDeviceLinkQrPayload('javascript:alert(1)'), null);

  assert.deepEqual(parseQrPayload('masolo://link/lnk-55?s=tok-77'), {
    kind: 'device_link',
    linkId: 'lnk-55',
    secret: 'tok-77',
  });
  assert.deepEqual(parseQrPayload('masolo://contact/nadia_k?k=ct-1'), {
    kind: 'contact',
    usernameOrId: 'nadia_k',
    qrToken: 'ct-1',
  });
  assert.equal(parseQrPayload('javascript:alert(1)'), null);
});


